/**
 * Synthetic import fixtures for Feature 002 (T006, FR-056 → FR-063a, FR-070, research R2-11).
 *
 * Everything here is GENERATED AT RUNTIME and SYNTHETIC: every child/guardian name carries "(GIẢ LẬP)", phone numbers
 * use the reserved-looking range +84 900 0xx xxx, and malicious samples (EICAR, macro workbook, ZIP over the limits,
 * workbook with formulas and an external link) are built in memory so no real malware or real data is stored in git.
 *
 * Spreadsheet styles (different headers and date formats, as found at the 7 pilot branches):
 *   - A: .xlsx, Vietnamese headers with accents, dates as text "dd/MM/yyyy"
 *   - B: .xlsx, short/unaccented headers, dates as real Excel date cells
 *   - C: .csv (UTF-8 + BOM, ";" separator), mixed headers, dates "yyyy-MM-dd"
 *
 * Row set (same for every style): 150 data rows =
 *   128 valid new children + 10 rows with one error each + 6 rows matching EXISTING_PROFILES (already in the database)
 *   + 6 rows forming 3 duplicate pairs inside the file (rows 2k and 2k+1 describe the same child).
 */
import { Readable } from "node:stream";
import { ZipArchive } from "archiver";
import ExcelJS from "exceljs";
import yauzl from "yauzl";

export const SYNTHETIC_TAG = "(GIẢ LẬP)";

export type Style = "A" | "B" | "C";

/** Logical fields of one row (values as the person typed them; dates as ISO yyyy-mm-dd before formatting). */
export interface FixtureRow {
  fullName: string;
  dateOfBirth: string;
  gender: "female" | "male" | "";
  branch: string;
  startDate: string;
  guardianName: string;
  guardianPhone: string;
  relation: string;
  interests: string;
  strengths: string;
}

export type RowKind = "valid" | "error" | "existing_duplicate" | "in_file_duplicate";

export interface ManifestRow {
  /** 1-based data row number (header excluded). */
  rowNumber: number;
  kind: RowKind;
  /** For `error`: which logical field is wrong and why. */
  error?: { field: keyof FixtureRow; code: string };
  /** For `in_file_duplicate`: the row number of the other half of the pair. */
  pairOf?: number;
  /** For `existing_duplicate`: index into EXISTING_PROFILES. */
  existingIndex?: number;
}

export interface FixtureManifest {
  total: number;
  counts: Record<RowKind, number>;
  rows: ManifestRow[];
}

/** Six children that a test inserts BEFORE importing, so the file contains 6 duplicates of existing records. */
export const EXISTING_PROFILES: readonly Pick<FixtureRow, "fullName" | "dateOfBirth" | "guardianPhone">[] =
  Array.from({ length: 6 }, (_, i) => ({
    fullName: `Hồ Sơ Có Sẵn Số ${i + 1} ${SYNTHETIC_TAG}`,
    dateOfBirth: `2019-0${(i % 9) + 1}-1${i}`,
    guardianPhone: `+8490099${String(i).padStart(4, "0")}`,
  }));

// Deterministic PRNG (mulberry32) so fixtures are identical between runs.
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SURNAMES = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Vũ", "Đặng", "Bùi", "Đỗ", "Ngô"];
const MIDDLE = ["Minh", "Gia", "Bảo", "Thị", "Văn", "Ngọc", "Đức", "Khánh", "Thu", "Anh"];
const GIVEN = [
  "An",
  "Bình",
  "Châu",
  "Dũng",
  "Giang",
  "Hà",
  "Khôi",
  "Linh",
  "My",
  "Nam",
  "Phúc",
  "Quân",
  "Vy",
];
const INTERESTS = ["xếp khối", "nghe nhạc", "tô màu", "chơi cát", "xem tranh động vật", ""];
const STRENGTHS = ["ghi nhớ hình ảnh tốt", "thích giúp bạn", "tập trung khi chơi xếp hình", ""];
const RELATIONS = ["Mẹ", "Bố", "Ông/Bà", "Người giám hộ"];
export const BRANCHES = ["Chi nhánh 1", "Chi nhánh 2"] as const;

/** Builds the 150 logical rows and the manifest describing them. */
export function buildRows(seed = 2002): { rows: FixtureRow[]; manifest: FixtureManifest } {
  const r = rng(seed);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
  const iso = (y: number, m: number, d: number) =>
    `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  let n = 0;
  const newChild = (): FixtureRow => {
    n++;
    const surname = pick(SURNAMES);
    return {
      fullName: `${surname} ${pick(MIDDLE)} ${pick(GIVEN)} ${n} ${SYNTHETIC_TAG}`,
      dateOfBirth: iso(2014 + Math.floor(r() * 10), 1 + Math.floor(r() * 12), 1 + Math.floor(r() * 28)),
      gender: pick(["female", "male", ""] as const),
      branch: pick(BRANCHES),
      startDate: iso(2025, 1 + Math.floor(r() * 12), 1 + Math.floor(r() * 28)),
      guardianName: `${surname} ${pick(MIDDLE)} Phụ Huynh ${n} ${SYNTHETIC_TAG}`,
      guardianPhone: `+849000${String(n).padStart(5, "0")}`,
      relation: pick(RELATIONS),
      interests: pick(INTERESTS),
      strengths: pick(STRENGTHS),
    };
  };

  const rows: FixtureRow[] = [];
  const manifest: ManifestRow[] = [];
  const push = (row: FixtureRow, m: Omit<ManifestRow, "rowNumber">) => {
    rows.push(row);
    manifest.push({ rowNumber: rows.length, ...m });
  };

  const errors: { field: keyof FixtureRow; code: string; apply: (x: FixtureRow) => void }[] = [
    { field: "fullName", code: "required", apply: (x) => (x.fullName = "") },
    {
      field: "fullName",
      code: "too_long",
      apply: (x) => (x.fullName = `${"Tên rất dài ".repeat(11)}${SYNTHETIC_TAG}`),
    },
    { field: "dateOfBirth", code: "future_date", apply: (x) => (x.dateOfBirth = "2099-01-01") },
    { field: "dateOfBirth", code: "invalid_date", apply: (x) => (x.dateOfBirth = "2019-02-30") },
    { field: "dateOfBirth", code: "required", apply: (x) => (x.dateOfBirth = "") },
    { field: "branch", code: "unknown_branch", apply: (x) => (x.branch = "Chi nhánh không tồn tại") },
    { field: "guardianPhone", code: "invalid_phone", apply: (x) => (x.guardianPhone = "12345") },
    { field: "guardianPhone", code: "invalid_phone", apply: (x) => (x.guardianPhone = "+1 202 555 0100") },
    { field: "relation", code: "unknown_relation", apply: (x) => (x.relation = "Hàng xóm") },
    { field: "startDate", code: "invalid_date", apply: (x) => (x.startDate = "không rõ") },
  ];

  // Interleave the special rows deterministically through the file.
  let errorIdx = 0;
  let existingIdx = 0;
  let pairIdx = 0;
  for (let i = 0; rows.length < 150; i++) {
    if (i % 15 === 7 && errorIdx < errors.length) {
      const row = newChild();
      const e = errors[errorIdx++]!;
      e.apply(row);
      push(row, { kind: "error", error: { field: e.field, code: e.code } });
    } else if (i % 25 === 3 && existingIdx < EXISTING_PROFILES.length) {
      const ex = EXISTING_PROFILES[existingIdx]!;
      push({ ...newChild(), ...ex }, { kind: "existing_duplicate", existingIndex: existingIdx++ });
    } else if (i % 40 === 11 && pairIdx < 3) {
      const row = newChild();
      push(row, { kind: "in_file_duplicate", pairOf: rows.length + 2 });
      // Same child typed again with different spacing/case — normalisation must still match (R2-12).
      push(
        { ...row, fullName: `  ${row.fullName.toUpperCase()} `, startDate: row.startDate },
        { kind: "in_file_duplicate", pairOf: rows.length },
      );
      pairIdx++;
    } else {
      push(newChild(), { kind: "valid" });
    }
  }
  if (errorIdx !== 10 || existingIdx !== 6 || pairIdx !== 3) throw new Error("fixture layout drifted");
  const counts: Record<RowKind, number> = { valid: 0, error: 0, existing_duplicate: 0, in_file_duplicate: 0 };
  for (const m of manifest) counts[m.kind]++;
  return { rows, manifest: { total: rows.length, counts, rows: manifest } };
}

const HEADERS: Record<Style, Record<keyof FixtureRow, string>> = {
  A: {
    fullName: "Họ và tên trẻ",
    dateOfBirth: "Ngày sinh",
    gender: "Giới tính",
    branch: "Chi nhánh",
    startDate: "Ngày bắt đầu học",
    guardianName: "Họ tên phụ huynh",
    guardianPhone: "Số điện thoại",
    relation: "Quan hệ",
    interests: "Sở thích",
    strengths: "Điểm mạnh",
  },
  B: {
    fullName: "Ho ten",
    dateOfBirth: "NS",
    gender: "GT",
    branch: "CS",
    startDate: "Ngay vao",
    guardianName: "Ten PH",
    guardianPhone: "SDT PH",
    relation: "QH",
    interests: "So thich",
    strengths: "Diem manh",
  },
  C: {
    fullName: "Tên học sinh",
    dateOfBirth: "Sinh ngày",
    gender: "Nam/Nữ",
    branch: "Cơ sở",
    startDate: "Nhập học",
    guardianName: "Người liên hệ",
    guardianPhone: "Điện thoại liên hệ",
    relation: "Là",
    interests: "Trẻ thích",
    strengths: "Trẻ làm tốt",
  },
};

const GENDER_TEXT: Record<FixtureRow["gender"], string> = { female: "Nữ", male: "Nam", "": "" };
const FIELDS = Object.keys(HEADERS.A) as (keyof FixtureRow)[];

function formatDate(style: Style, isoDate: string): string | Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return isoDate; // erroneous value kept verbatim
  if (style === "A") return `${m[3]}/${m[2]}/${m[1]}`;
  if (style === "B") {
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    // An impossible date such as 2019-02-30 must stay text, not roll over silently.
    return d.getUTCDate() === Number(m[3]) ? d : isoDate;
  }
  return isoDate;
}

function cellValue(style: Style, field: keyof FixtureRow, row: FixtureRow): string | Date {
  if (field === "dateOfBirth" || field === "startDate") return formatDate(style, row[field]);
  if (field === "gender") return GENDER_TEXT[row.gender];
  return row[field];
}

/** Builds one fixture file in the given style. */
export async function buildSpreadsheet(
  style: Style,
  seed = 2002,
): Promise<{ fileName: string; buffer: Buffer; manifest: FixtureManifest }> {
  const { rows, manifest } = buildRows(seed);
  if (style === "C") {
    const esc = (s: string) => (/[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const lines = [FIELDS.map((f) => esc(HEADERS.C[f])).join(";")];
    for (const row of rows) lines.push(FIELDS.map((f) => esc(String(cellValue("C", f, row)))).join(";"));
    const body = Buffer.from(lines.join("\r\n") + "\r\n", "utf8");
    return {
      fileName: `nhap-tre-kieu-C-GIA-LAP.csv`,
      buffer: Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), body]),
      manifest,
    };
  }
  const wb = new ExcelJS.Workbook();
  wb.creator = "GIA LAP";
  const ws = wb.addWorksheet(style === "A" ? "Danh sách trẻ" : "DS");
  ws.addRow(FIELDS.map((f) => HEADERS[style][f]));
  for (const row of rows) ws.addRow(FIELDS.map((f) => cellValue(style, f, row)));
  if (style === "B") ws.getColumn(2).numFmt = "dd/mm/yyyy";
  return {
    fileName: `nhap-tre-kieu-${style}-GIA-LAP.xlsx`,
    buffer: Buffer.from(await wb.xlsx.writeBuffer()),
    manifest,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Malicious / hostile samples (built at runtime; never committed as files).

/** The EICAR anti-virus test string, assembled at runtime so the repository itself never contains it. */
export function eicar(): Buffer {
  const parts = ["X5O!P%@AP[4\\PZX54(P^)7CC)7}$", "EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"];
  return Buffer.from(parts.join(""), "ascii");
}

async function zipEntries(
  entries: { name: string; data: Buffer; store?: boolean }[],
  level = 9,
): Promise<Buffer> {
  const archive = new ZipArchive({ zlib: { level } });
  const chunks: Buffer[] = [];
  archive.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<void>((resolve, reject) => {
    archive.on("end", () => resolve());
    archive.on("error", reject);
  });
  for (const e of entries) archive.append(e.data, { name: e.name, store: e.store ?? false });
  await archive.finalize();
  await done;
  return Buffer.concat(chunks);
}

/** Reads every entry of a ZIP buffer (fixture post-processing only; production pre-checks never inflate this way). */
export function readZipEntries(buffer: Buffer): Promise<{ name: string; data: Buffer }[]> {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(buffer, { lazyEntries: true }, (err, zip) => {
      if (err || !zip) return reject(err ?? new Error("zip"));
      const out: { name: string; data: Buffer }[] = [];
      zip.on("entry", (entry: yauzl.Entry) => {
        zip.openReadStream(entry, (e2, stream) => {
          if (e2 || !stream) return reject(e2 ?? new Error("zip entry"));
          const chunks: Buffer[] = [];
          stream.on("data", (c: Buffer) => chunks.push(c));
          stream.on("end", () => {
            out.push({ name: entry.fileName, data: Buffer.concat(chunks) });
            zip.readEntry();
          });
          stream.on("error", reject);
        });
      });
      zip.on("end", () => resolve(out));
      zip.on("error", reject);
      zip.readEntry();
    });
  });
}

/** Re-packs a workbook, optionally replacing/adding entries. */
async function repack(
  xlsx: Buffer,
  edit: (entries: { name: string; data: Buffer }[]) => { name: string; data: Buffer }[],
): Promise<Buffer> {
  return zipEntries(edit(await readZipEntries(xlsx)));
}

/** `.xlsm`-style workbook: contains xl/vbaProject.bin and a macroEnabled content type (must be rejected). */
export async function macroWorkbook(): Promise<{ fileName: string; buffer: Buffer }> {
  const base = (await buildSpreadsheet("A")).buffer;
  const buffer = await repack(base, (entries) => [
    ...entries.map((e) =>
      e.name === "[Content_Types].xml"
        ? {
            name: e.name,
            data: Buffer.from(
              e.data
                .toString("utf8")
                .replace(
                  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml",
                  "application/vnd.ms-excel.sheet.macroEnabled.main+xml",
                ),
              "utf8",
            ),
          }
        : e,
    ),
    // Not a real VBA project: an inert marker blob. Detection is by entry name/content type, never by executing it.
    { name: "xl/vbaProject.bin", data: Buffer.from("GIA LAP - inert vbaProject marker", "utf8") },
  ]);
  return { fileName: "nhap-tre-macro-GIA-LAP.xlsx", buffer };
}

/** Workbook with formula cells (cached results) and an external link part (formulas → warning; link ignored). */
export async function formulaAndExternalLinkWorkbook(): Promise<{ fileName: string; buffer: Buffer }> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Danh sách trẻ");
  ws.addRow(["Họ và tên trẻ", "Ngày sinh", "Chi nhánh", "Ngày bắt đầu học", "Ghi chú"]);
  ws.addRow([`Công Thức Một ${SYNTHETIC_TAG}`, "01/02/2020", BRANCHES[0], "01/09/2025", "bình thường"]);
  ws.addRow([
    { formula: 'CONCATENATE("Công Thức Hai ","(GIẢ LẬP)")', result: `Công Thức Hai ${SYNTHETIC_TAG}` },
    "03/04/2020",
    BRANCHES[0],
    "01/09/2025",
    { formula: "1+1", result: 2 },
  ]);
  ws.addRow([
    `Liên Kết Ngoài ${SYNTHETIC_TAG}`,
    "05/06/2020",
    BRANCHES[1],
    "01/09/2025",
    { formula: "[1]Sheet1!A1", result: "giá trị lưu sẵn" },
  ]);
  const base = Buffer.from(await wb.xlsx.writeBuffer());
  const buffer = await repack(base, (entries) => [
    ...entries,
    {
      name: "xl/externalLinks/externalLink1.xml",
      data: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<externalLink xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
          '<externalBook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId1"/>' +
          "</externalLink>",
        "utf8",
      ),
    },
    {
      name: "xl/externalLinks/_rels/externalLink1.xml.rels",
      data: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLinkPath" ' +
          'Target="file:///GIA-LAP/khong-ton-tai.xlsx" TargetMode="External"/></Relationships>',
        "utf8",
      ),
    },
  ]);
  return { fileName: "nhap-tre-cong-thuc-GIA-LAP.xlsx", buffer };
}

/**
 * ZIP whose declared uncompressed size exceeds the small limit (default 51 MiB of zeros > 50 MB, ratio ≫ 100).
 * Kept small on disk/in memory when compressed; `uncompressedBytes` can be lowered for fast unit tests.
 */
export async function oversizedZip(
  uncompressedBytes = 51 * 1024 * 1024,
): Promise<{ fileName: string; buffer: Buffer }> {
  const workbookXml = Buffer.from(
    '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"/>',
  );
  const buffer = await zipEntries([
    { name: "[Content_Types].xml", data: Buffer.from('<?xml version="1.0"?><Types/>') },
    { name: "xl/workbook.xml", data: workbookXml },
    { name: "xl/worksheets/sheet1.xml", data: Buffer.alloc(uncompressedBytes) },
  ]);
  return { fileName: "nhap-tre-qua-lon-GIA-LAP.xlsx", buffer };
}

/** Convenience: every hostile sample keyed by name. */
export async function hostileSamples() {
  return {
    eicar: { fileName: "eicar-GIA-LAP.pdf", buffer: eicar() },
    macro: await macroWorkbook(),
    formula: await formulaAndExternalLinkWorkbook(),
    oversizedZip: await oversizedZip(),
  };
}

/** Stream helper for upload tests. */
export const toStream = (b: Buffer) => Readable.from(b);
