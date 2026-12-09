import { Readable } from "node:stream";
import ExcelJS from "exceljs";
import {
  type CsvDelimiter,
  type CsvEncoding,
  CsvError,
  decodeCsv,
  detectDelimiter,
  looksLikeText,
  parseCsv,
} from "./csv.ts";
import {
  countInflatedBytes,
  inspectZip,
  listWorkbookSheets,
  ZIP_LIMITS,
  ZipRejectedError,
} from "./zip-inspect.ts";

/**
 * SpreadsheetReader (T129, contracts/internal-interfaces.md §4, research R2-11): one interface over XLSX
 * (exceljs streaming reader, stored values only) and CSV (csv.ts), so exceljs can be replaced (SheetJS CE) without
 * touching the import domain. Inputs are buffers (≤ 10 MB, already scanned clean and ZIP-pre-checked).
 *
 * XLSX: only the chosen sheet is converted; a formula cell yields its CACHED result (`result`), never evaluated, and
 * marks the row `hasFormula` (→ "Cảnh báo"); hyperlinks and external links are ignored; dates become `yyyy-mm-dd`.
 * Row numbers are the sheet's own row numbers (the header is row 1 in a usual file), so a reported "dòng 17" is the
 * row the person sees in Excel.
 */
export const MAX_DATA_ROWS = 5_000;
export type ImportFormat = "xlsx" | "csv";

export interface RawRow {
  rowNumber: number;
  cells: string[];
  hasFormula: boolean;
}
export interface SheetData {
  header: string[];
  headerRowNumber: number;
  rows: RawRow[];
}

export type ReadFailure =
  | "file_rejected_macro"
  | "file_rejected_format"
  | "zip_limits"
  | "unreadable"
  | "too_many_rows"
  | "sheet_not_found"
  | "no_header";

export class ReadError extends Error {
  constructor(readonly code: ReadFailure) {
    super(code);
  }
}

export interface ReadOptions {
  sheetName?: string | null;
  csvEncoding?: CsvEncoding | null;
  csvDelimiter?: CsvDelimiter | null;
  maxRows?: number;
}

export interface SpreadsheetReader {
  listSheets(buf: Buffer, format: ImportFormat): Promise<string[]>;
  readSheet(
    buf: Buffer,
    format: ImportFormat,
    opts: ReadOptions,
  ): Promise<SheetData & { encoding?: CsvEncoding; delimiter?: CsvDelimiter }>;
}

const OLE_MAGIC = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const isZip = (b: Buffer) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;

/**
 * Format by CONTENT (FR-056a): OLE (`.xls`, encrypted workbooks) → refused; ZIP → XLSX after the central-directory
 * pre-check (macro, `.xlsb`, limits); plain text → CSV; anything else → unsupported. Never trusts the file name.
 */
export async function detectFormat(
  buf: Buffer,
): Promise<{ format: ImportFormat; hasExternalLinks: boolean }> {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(OLE_MAGIC)) throw new ReadError("file_rejected_format");
  if (isZip(buf)) {
    try {
      const z = await inspectZip(buf);
      return { format: "xlsx", hasExternalLinks: z.hasExternalLinks };
    } catch (e) {
      throw e instanceof ZipRejectedError ? new ReadError(e.code) : new ReadError("unreadable");
    }
  }
  if (looksLikeText(buf)) return { format: "csv", hasExternalLinks: false };
  throw new ReadError("file_rejected_format");
}

const pad = (n: number) => String(n).padStart(2, "0");
const isoUtc = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

/** Stored value of one exceljs cell as text; `formula` reports whether it was a formula cell. */
export function cellText(v: unknown): { text: string; formula: boolean } {
  if (v === null || v === undefined) return { text: "", formula: false };
  if (v instanceof Date) return { text: Number.isNaN(v.getTime()) ? "" : isoUtc(v), formula: false };
  if (typeof v === "string") return { text: v, formula: false };
  if (typeof v === "number" || typeof v === "boolean") return { text: String(v), formula: false };
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("formula" in o || "sharedFormula" in o) return { text: cellText(o.result).text, formula: true };
    if (Array.isArray(o.richText))
      return { text: (o.richText as { text?: string }[]).map((r) => r.text ?? "").join(""), formula: false };
    if (typeof o.text === "string") return { text: o.text, formula: false }; // hyperlink: text only
    if ("error" in o) return { text: "", formula: false };
  }
  return { text: "", formula: false };
}

async function readXlsx(buf: Buffer, opts: ReadOptions): Promise<SheetData> {
  const maxRows = opts.maxRows ?? MAX_DATA_ROWS;
  try {
    await countInflatedBytes(buf, ZIP_LIMITS);
  } catch (e) {
    throw e instanceof ZipRejectedError ? new ReadError(e.code) : new ReadError("unreadable");
  }
  const names = await listWorkbookSheets(buf).catch(() => {
    throw new ReadError("unreadable");
  });
  const wanted = opts.sheetName ?? names[0];
  const index = names.indexOf(wanted ?? "");
  if (index < 0) throw new ReadError("sheet_not_found");

  const reader = new ExcelJS.stream.xlsx.WorkbookReader(Readable.from([buf]), {
    worksheets: "emit",
    sharedStrings: "cache",
    hyperlinks: "ignore",
    styles: "cache",
    entries: "ignore",
  });
  let header: string[] | null = null;
  let headerRowNumber = 0;
  const rows: RawRow[] = [];
  let sheetPos = 0;
  try {
    for await (const ws of reader) {
      const mine = sheetPos++ === index;
      for await (const row of ws) {
        if (!mine) continue;
        const r = row as ExcelJS.Row;
        const values = (Array.isArray(r.values) ? r.values : []) as unknown[];
        let formula = false;
        const cells: string[] = [];
        for (let c = 1; c < values.length; c++) {
          const t = cellText(values[c]);
          formula ||= t.formula;
          cells.push(t.text.normalize("NFC"));
        }
        if (cells.every((c) => c.trim() === "")) continue;
        if (!header) {
          header = cells.map((c) => c.trim());
          headerRowNumber = r.number;
          continue;
        }
        if (rows.length >= maxRows) throw new ReadError("too_many_rows");
        rows.push({ rowNumber: r.number, cells, hasFormula: formula });
      }
    }
  } catch (e) {
    if (e instanceof ReadError) throw e;
    throw new ReadError("unreadable");
  }
  if (!header) throw new ReadError("no_header");
  return { header, headerRowNumber, rows };
}

function readCsv(
  buf: Buffer,
  opts: ReadOptions,
): SheetData & { encoding: CsvEncoding; delimiter: CsvDelimiter } {
  const maxRows = opts.maxRows ?? MAX_DATA_ROWS;
  const { text, encoding } = decodeCsv(buf, opts.csvEncoding ?? undefined);
  const delimiter = opts.csvDelimiter ?? detectDelimiter(text);
  let records: string[][];
  try {
    records = parseCsv(text, delimiter, maxRows + 1);
  } catch (e) {
    throw new ReadError(e instanceof CsvError ? e.code : "unreadable");
  }
  // Physical line numbers are not tracked for quoted multi-line cells; records are numbered like spreadsheet rows.
  const nonEmpty = records
    .map((cells, i) => ({ cells, rowNumber: i + 1 }))
    .filter((r) => r.cells.some((c) => c.trim() !== ""));
  const first = nonEmpty.shift();
  if (!first) throw new ReadError("no_header");
  return {
    header: first.cells.map((c) => c.trim()),
    headerRowNumber: first.rowNumber,
    rows: nonEmpty.map((r) => ({ rowNumber: r.rowNumber, cells: r.cells, hasFormula: false })),
    encoding,
    delimiter,
  };
}

export const spreadsheetReader: SpreadsheetReader = {
  async listSheets(buf: Buffer, format: ImportFormat): Promise<string[]> {
    if (format === "csv") return ["CSV"];
    return listWorkbookSheets(buf).catch(() => {
      throw new ReadError("unreadable");
    });
  },
  async readSheet(
    buf: Buffer,
    format: ImportFormat,
    opts: ReadOptions,
  ): Promise<SheetData & { encoding?: CsvEncoding; delimiter?: CsvDelimiter }> {
    return format === "csv" ? readCsv(buf, opts) : readXlsx(buf, opts);
  },
};
