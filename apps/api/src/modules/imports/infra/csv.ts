/**
 * Self-contained CSV reading (T129, FR-056, research R2-11 — no CSV library): BOM detection, strict UTF-8 with a
 * windows-1258 fallback (the person can choose again), delimiter guess among `,` `;` tab from the first line, and a
 * minimal RFC 4180 parser (quoted cells, doubled quotes, line breaks inside quotes). Output is NFC.
 */
export type CsvEncoding = "utf-8" | "windows-1258";
export type CsvDelimiter = "," | ";" | "\t";
export const CSV_DELIMITERS: readonly CsvDelimiter[] = [",", ";", "\t"];

export class CsvError extends Error {
  constructor(readonly code: "unreadable" | "too_many_rows") {
    super(code);
  }
}

const hasBom = (b: Buffer) => b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf;

/** Decodes the bytes. Without an explicit choice: UTF-8 (BOM or strictly valid), else windows-1258. */
export function decodeCsv(buf: Buffer, encoding?: CsvEncoding): { text: string; encoding: CsvEncoding } {
  const body = hasBom(buf) ? buf.subarray(3) : buf;
  const utf8 = (fatal: boolean) => new TextDecoder("utf-8", { fatal }).decode(body);
  if (encoding === "windows-1258")
    return { text: new TextDecoder("windows-1258").decode(body).normalize("NFC"), encoding };
  if (encoding === "utf-8") return { text: utf8(false).normalize("NFC"), encoding };
  try {
    return { text: utf8(true).normalize("NFC"), encoding: "utf-8" };
  } catch {
    return { text: new TextDecoder("windows-1258").decode(body).normalize("NFC"), encoding: "windows-1258" };
  }
}

/** Looks like text (no NUL bytes, few control characters) — CSV is recognised by content, not by name. */
export function looksLikeText(buf: Buffer): boolean {
  const sample = buf.subarray(0, Math.min(buf.length, 8192));
  if (sample.length === 0) return false;
  let control = 0;
  for (const b of sample) {
    if (b === 0) return false;
    if (b < 0x09 || (b > 0x0d && b < 0x20)) control++;
  }
  return control / sample.length < 0.01;
}

/** Most frequent delimiter outside quotes on the first line; `,` when none appears. */
export function detectDelimiter(text: string): CsvDelimiter {
  let inQuotes = false;
  const counts = new Map<CsvDelimiter, number>(CSV_DELIMITERS.map((d) => [d, 0]));
  for (const ch of text) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && (ch === "\n" || ch === "\r")) break;
    else if (!inQuotes && counts.has(ch as CsvDelimiter))
      counts.set(ch as CsvDelimiter, counts.get(ch as CsvDelimiter)! + 1);
  }
  let best: CsvDelimiter = ",";
  for (const d of CSV_DELIMITERS) if (counts.get(d)! > counts.get(best)!) best = d;
  return best;
}

/** RFC 4180 parse. Empty trailing lines are dropped; `maxRows` counts every record (header included). */
export function parseCsv(text: string, delimiter: CsvDelimiter, maxRows = Infinity): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  let i = 0;
  const endRow = () => {
    row.push(cell);
    cell = "";
    if (!(row.length === 1 && row[0] === "")) {
      if (rows.length >= maxRows) throw new CsvError("too_many_rows");
      rows.push(row);
    }
    row = [];
  };
  while (i < text.length) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
      } else cell += ch;
      i++;
      continue;
    }
    if (ch === '"' && cell === "") inQuotes = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") i++;
      endRow();
    } else if (ch === "\n") endRow();
    else cell += ch;
    i++;
  }
  if (inQuotes) throw new CsvError("unreadable");
  if (cell !== "" || row.length > 0) endRow();
  return rows;
}
