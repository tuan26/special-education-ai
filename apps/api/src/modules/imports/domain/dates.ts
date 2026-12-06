import type { DateFormat } from "./fields.ts";

/**
 * Date cells (FR-057): `dd/mm/yyyy` (default in Vietnam), `yyyy-mm-dd` (always accepted, unambiguous), Excel serial
 * numbers, and real date cells (already `yyyy-mm-dd` from the reader). With `auto`, `03/04/2020` is AMBIGUOUS
 * (both parts ≤ 12) and the person must choose the column format; impossible dates (31/02) are invalid.
 */
export type DateParse = { ok: true; date: string } | { ok: false; code: "invalid_date" | "ambiguous_date" };

const pad = (n: number) => String(n).padStart(2, "0");

function build(y: number, m: number, d: number): DateParse {
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return { ok: false, code: "invalid_date" };
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d)
    return { ok: false, code: "invalid_date" };
  return { ok: true, date: `${y}-${pad(m)}-${pad(d)}` };
}

/** Excel serial (1900 system, with the 1900-02-29 bug: serial 60 does not exist, epoch 1899-12-30). */
export function fromExcelSerial(serial: number): DateParse {
  if (!Number.isFinite(serial) || serial < 1 || serial > 110_000 || serial === 60)
    return { ok: false, code: "invalid_date" };
  const ms = Date.UTC(1899, 11, 30) + Math.floor(serial) * 86_400_000;
  const d = new Date(ms);
  return build(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function parseDate(input: string, format: DateFormat = "dmy"): DateParse {
  const v = input.trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(v);
  if (m) return build(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(v);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = Number(m[3]);
    if (format === "dmy") return build(y, b, a);
    if (format === "mdy") return build(y, a, b);
    if (format === "ymd") return { ok: false, code: "invalid_date" };
    if (a > 12) return build(y, b, a);
    if (b > 12) return build(y, a, b);
    if (a === b) return build(y, a, b);
    return { ok: false, code: "ambiguous_date" };
  }
  if (/^\d{1,6}(\.\d+)?$/.test(v)) return fromExcelSerial(Number(v));
  return { ok: false, code: "invalid_date" };
}
