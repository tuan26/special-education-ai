import ExcelJS from "exceljs";

/** CSV/XLSX writers with formula-injection protection (FR-039, TC-52, R-15). */
export interface Sheet {
  name: string;
  columns: { key: string; header: string }[];
  rows: Record<string, unknown>[];
}

const FORMULA_START = /^[=+\-@\t\r]/;
export function neutralize(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
  return FORMULA_START.test(s) ? `'${s}` : s;
}

const csvCell = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** One CSV per export: sheets are written one after another separated by a title line. UTF-8 with BOM for Excel. */
export function toCsv(sheets: Sheet[]): Buffer {
  const parts: string[] = [];
  for (const sh of sheets) {
    if (sheets.length > 1) parts.push(csvCell(neutralize(`# ${sh.name}`)));
    parts.push(sh.columns.map((c) => csvCell(c.header)).join(","));
    for (const r of sh.rows) parts.push(sh.columns.map((c) => csvCell(neutralize(r[c.key]))).join(","));
    parts.push("");
  }
  return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(parts.join("\r\n"), "utf8")]);
}

export async function toXlsx(sheets: Sheet[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Giao duc Dac biet";
  for (const sh of sheets) {
    const ws = wb.addWorksheet(sh.name.slice(0, 31));
    ws.columns = sh.columns.map((c) => ({
      header: c.header,
      key: c.key,
      width: Math.max(12, c.header.length + 4),
    }));
    for (const r of sh.rows)
      ws.addRow(Object.fromEntries(sh.columns.map((c) => [c.key, neutralize(r[c.key])])));
    ws.getRow(1).font = { bold: true };
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
