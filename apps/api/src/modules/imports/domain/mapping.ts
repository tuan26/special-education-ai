import type { ColumnMapping, ImportField } from "./fields.ts";

/**
 * Column-mapping suggestion (T130, FR-057, US7-1): header text → field, tolerant of missing diacritics, case,
 * punctuation and the usual abbreviations (NS, SĐT, CS, PH, QH…). Each field is suggested for at most one column
 * (first column wins). Diagnosis-like columns are never mappable (US7-5): they are reported as `forbidden`.
 */
export function headerKey(header: string): string {
  return header
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const GUARDIAN_WORD = /\b(phu huynh|ph|me|bo|ba|cha|giam ho|nguoi lien he|lien he)\b/;
const PHONE_WORD = /\b(sdt|so dien thoai|dien thoai|so dt|dt|phone|mobile)\b/;

/** Ordered rules: the first matching rule decides. */
const RULES: { field: ImportField | "forbidden"; test: (k: string) => boolean }[] = [
  {
    field: "forbidden",
    test: (k) =>
      /\b(chan doan|chuan doan|diagnos\w*|benh|ho so kham|ket qua kham|icd|benh ly|tien su benh)\b/.test(k),
  },
  {
    field: "guardian.nameAndPhone",
    test: (k) => /\b(ten|ho ten)\b/.test(k) && GUARDIAN_WORD.test(k) && PHONE_WORD.test(k),
  },
  { field: "guardian.phone", test: (k) => PHONE_WORD.test(k) },
  { field: "guardian.email", test: (k) => /\b(email|e mail|thu dien tu)\b/.test(k) },
  { field: "guardian.relation", test: (k) => /^(quan he|qh|la|moi quan he|quan he voi tre)$/.test(k) },
  {
    field: "guardian.fullName",
    test: (k) =>
      /^(nguoi lien he|phu huynh|ten ph|nguoi giam ho|giam ho)$/.test(k) ||
      (/\b(ten|ho ten|ho va ten)\b/.test(k) && GUARDIAN_WORD.test(k)),
  },
  {
    field: "student.dateOfBirth",
    test: (k) => /^(ngay sinh|ns|sinh ngay|ngay thang nam sinh|dob|ngay sinh cua tre|nam sinh)\b/.test(k),
  },
  {
    field: "enrollment.startsOn",
    test: (k) => /\b(ngay bat dau|ngay vao|nhap hoc|ngay nhap hoc|bat dau hoc|ngay vao hoc)\b/.test(k),
  },
  { field: "enrollment.branch", test: (k) => /^(chi nhanh|cn|co so|cs|branch|chi nhanh hoc)\b/.test(k) },
  { field: "student.gender", test: (k) => /^(gioi tinh|gt|nam nu|phai)$/.test(k) },
  { field: "student.preferredName", test: (k) => /\b(ten goi|biet danh|ten o nha|ten than mat)\b/.test(k) },
  { field: "student.homeLanguage", test: (k) => /\bngon ngu\b/.test(k) },
  { field: "profile.interest", test: (k) => /\b(so thich|tre thich|thich)\b/.test(k) },
  { field: "profile.strength", test: (k) => /\b(diem manh|lam tot|the manh)\b/.test(k) },
  { field: "profile.supportNeed", test: (k) => /\b(nhu cau ho tro|can ho tro|ho tro)\b/.test(k) },
  { field: "student.lastName", test: (k) => /^(ho|ho dem|ho va ten dem)$/.test(k) },
  { field: "student.givenName", test: (k) => /^ten$/.test(k) },
  {
    field: "student.fullName",
    test: (k) => /\b(ho va ten|ho ten|ten hoc sinh|ten tre|ten be|hoc sinh|ten)\b/.test(k),
  },
];

export interface MappingSuggestion {
  columns: (ColumnMapping & { forbidden: boolean })[];
}

export function suggestField(header: string): ImportField | "forbidden" | null {
  const k = headerKey(header);
  if (!k) return null;
  return RULES.find((r) => r.test(k))?.field ?? null;
}

export function suggestMapping(headers: readonly string[]): MappingSuggestion {
  const used = new Set<ImportField>();
  return {
    columns: headers.map((header, index) => {
      const s = suggestField(header);
      if (s === "forbidden") return { index, header, field: null, forbidden: true };
      if (!s || used.has(s)) return { index, header, field: null, forbidden: false };
      used.add(s);
      return { index, header, field: s, forbidden: false };
    }),
  };
}

/** Mapping rule errors (FR-057). Returns Vietnamese messages; empty when the mapping can be applied. */
export function checkMapping(columns: readonly ColumnMapping[], headers: readonly string[]): string[] {
  const errors: string[] = [];
  const fields = columns.map((c) => c.field).filter((f): f is ImportField => f !== null);
  const dup = fields.filter((f, i) => fields.indexOf(f) !== i);
  if (dup.length) errors.push("Mỗi trường chỉ được ánh xạ từ một cột");
  const has = (f: ImportField) => fields.includes(f);
  if (!has("student.fullName") && !(has("student.lastName") && has("student.givenName")))
    errors.push("Cần cột Họ tên trẻ (hoặc cả hai cột Họ và Tên)");
  if (has("student.fullName") && (has("student.lastName") || has("student.givenName")))
    errors.push("Không dùng cùng lúc cột Họ tên với cột Họ/Tên riêng");
  if (has("student.lastName") !== has("student.givenName")) errors.push("Cần ánh xạ cả cột Họ và cột Tên");
  for (const f of ["student.dateOfBirth", "enrollment.branch", "enrollment.startsOn"] as const)
    if (!has(f)) errors.push(`Cần ánh xạ cột cho trường bắt buộc: ${REQUIRED_LABEL[f]}`);
  if (has("guardian.nameAndPhone") && (has("guardian.fullName") || has("guardian.phone")))
    errors.push("Không dùng cùng lúc cột Họ tên – SĐT với cột Họ tên/SĐT người giám hộ riêng");
  for (const c of columns) {
    if (c.index < 0 || c.index >= headers.length) errors.push("Cột không tồn tại trong tệp");
    else if (c.field && suggestField(headers[c.index]!) === "forbidden")
      errors.push("Cột chẩn đoán/hồ sơ khám không thể nhập; cột này sẽ bị bỏ qua");
  }
  return [...new Set(errors)];
}

const REQUIRED_LABEL = {
  "student.dateOfBirth": "Ngày sinh",
  "enrollment.branch": "Chi nhánh",
  "enrollment.startsOn": "Ngày bắt đầu học",
} as const;
