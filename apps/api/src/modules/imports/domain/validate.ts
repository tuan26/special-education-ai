import { parseDate } from "./dates.ts";
import { type BatchMapping, FIELD_LABEL_VI, type ImportField, isS2Field, type S2Field } from "./fields.ts";
import { headerKey } from "./mapping.ts";

/**
 * Row normalization and validation (T130, FR-056, FR-058, FR-082; data-model §4). Pure: lookups (branches in the
 * organization and in the importer's scope, today) are injected. Duplicates and the S2 consent decision need the
 * database and are applied by the batch service on top of this result.
 *
 * Messages are Vietnamese, name the column and say how to fix (FR-058). An issue never repeats a cell value.
 */
export type RelationType =
  "mother" | "father" | "grandparent" | "sibling" | "legal_guardian" | "other_caregiver";
export type Gender = "female" | "male" | "other";

export interface RowIssue {
  column: number | null;
  field?: ImportField;
  code: string;
  severity: "error" | "warning";
  messageVi: string;
}

export interface NormalizedRow {
  student: {
    fullName: string;
    dateOfBirth: string;
    gender?: Gender;
    preferredName?: string;
    homeLanguage?: string;
  };
  enrollment: { branchId: string; startsOn: string };
  guardian?: { fullName: string; phone: string; email?: string; relationType: RelationType };
}

export interface S2Value {
  field: S2Field;
  column: number;
  content: string;
}

export interface RowValidation {
  normalized: NormalizedRow | null;
  issues: RowIssue[];
  s2: S2Value[];
}

export interface BranchRef {
  id: string;
  inScope: boolean;
  active: boolean;
}

/**
 * 002 T192 (FR-078a): the branch column accepts the branch CODE or its NAME (normalized with headerKey). A key that
 * would name two different branches (e.g. a branch named like another branch's code) is left out → unknown_branch,
 * never a guess.
 */
export function branchLookup(
  rows: readonly { code: string; name: string; ref: BranchRef }[],
): Map<string, BranchRef> {
  const map = new Map<string, BranchRef>();
  const ambiguous = new Set<string>();
  for (const r of rows)
    for (const key of new Set([headerKey(r.name), headerKey(r.code)])) {
      const seen = map.get(key);
      if (seen && seen.id !== r.ref.id) ambiguous.add(key);
      else map.set(key, r.ref);
    }
  for (const key of ambiguous) map.delete(key);
  return map;
}

export interface ValidationLookups {
  /** Branches of the organization keyed by `headerKey(name)` and `headerKey(code)` (see branchLookup). */
  branches: ReadonlyMap<string, BranchRef>;
  today: string;
  normalizePhone(input: string): string | null;
  normalizeEmail(input: string): string | null;
  normalizeName(input: string): string;
}

const label = (f: ImportField) => FIELD_LABEL_VI[f];

export const MESSAGES: Record<string, (f?: ImportField) => string> = {
  required: (f) => `Thiếu ${label(f!)}. Hãy điền giá trị trong tệp hoặc sửa ô này.`,
  too_long: (f) => `${label(f!)} quá dài (tối đa 120 ký tự). Hãy rút gọn.`,
  invalid_date: (f) => `${label(f!)} không hợp lệ. Dùng dạng ngày/tháng/năm, ví dụ 17/05/2020.`,
  ambiguous_date: (f) =>
    `${label(f!)} có thể hiểu theo hai cách (ngày/tháng hoặc tháng/ngày). Chọn định dạng ngày cho cả cột ở bước ánh xạ.`,
  future_date: () => "Ngày sinh không được ở tương lai. Kiểm tra lại năm sinh.",
  unknown_branch: () =>
    "Không tìm thấy chi nhánh có mã hoặc tên này trong trung tâm. Kiểm tra lại mã hoặc tên chi nhánh.",
  branch_out_of_scope: () => "Bạn không có quyền nhập vào chi nhánh này. Chọn chi nhánh bạn quản lý.",
  branch_inactive: () => "Chi nhánh đã ngừng hoạt động. Chọn chi nhánh đang hoạt động.",
  invalid_phone: () => "Số điện thoại Việt Nam không hợp lệ. Ví dụ đúng: 0912 345 678.",
  invalid_email: () => "Email không hợp lệ. Ví dụ đúng: ten@example.com.",
  unknown_relation: () =>
    "Quan hệ không nằm trong danh sách: Mẹ, Bố, Ông/Bà, Anh/Chị, Người giám hộ, Người chăm sóc khác.",
  guardian_incomplete: () =>
    "Thông tin người giám hộ chưa đủ: cần họ tên, số điện thoại và quan hệ (hoặc để trống cả ba).",
  cannot_split: () =>
    "Không tách được họ tên và số điện thoại. Viết dạng “Họ tên – 0912345678” hoặc tách thành hai cột.",
  unknown_gender: () => "Không hiểu giá trị giới tính (Nam/Nữ/Khác); trường này sẽ để trống.",
  formula: () =>
    "Dòng có ô công thức: hệ thống chỉ đọc giá trị đã lưu, không chạy công thức. Hãy kiểm tra lại giá trị.",
  over_18: () => "Trẻ trên 18 tuổi — kiểm tra lại ngày sinh.",
  s2_too_long: (f) => `${label(f!)} dài quá 500 ký tự nên không được nhập. Hãy rút gọn rồi nhập lại.`,
  consent_missing: (f) =>
    `${label(f!)} chưa được nhập: trẻ chưa có đồng ý lưu hồ sơ giáo dục của gia đình. Ghi nhận đồng ý rồi nhập lại cột này.`,
  consent_withdrawn: (f) =>
    `${label(f!)} chưa được nhập: đồng ý lưu hồ sơ giáo dục không còn hiệu lực lúc nhập. Kiểm tra đồng ý rồi nhập lại cột này.`,
  not_permitted: (f) => `${label(f!)}: vai trò hiện tại không được nhập trường này.`,
  duplicate_existing: () =>
    "Có thể trùng với hồ sơ đã có. Chọn Bỏ qua, Bổ sung trường trống vào hồ sơ đã có, hoặc Tạo hồ sơ mới.",
  duplicate_in_file: () =>
    "Có thể trùng với một dòng khác trong tệp. Chọn Bỏ qua hoặc Tạo hồ sơ mới (xác nhận là trẻ khác).",
  duplicate_out_of_scope: () =>
    "Có thể trùng với hồ sơ ở chi nhánh bạn không quản lý. Liên hệ quản lý chi nhánh đó trước khi tạo mới.",
  guardian_exists_out_of_scope: () =>
    "Số điện thoại người giám hộ đã có ở hồ sơ ngoài phạm vi của bạn; hệ thống sẽ tạo người giám hộ mới.",
  previously_imported: () => "Hồ sơ này do một lô nhập trước tạo ra (tệp đã được nhập).",
  row_failed: () => "Không nhập được dòng này. Kiểm tra lại dữ liệu hoặc thử lại.",
};

export const issue = (
  code: string,
  severity: RowIssue["severity"],
  column: number | null,
  field?: ImportField,
): RowIssue => ({
  column,
  ...(field ? { field } : {}),
  code,
  severity,
  messageVi: (MESSAGES[code] ?? MESSAGES.row_failed!)(field),
});

const RELATIONS: Record<string, RelationType> = {
  me: "mother",
  "me ruot": "mother",
  "me de": "mother",
  bo: "father",
  ba: "father",
  cha: "father",
  "bo ruot": "father",
  ong: "grandparent",
  "ong ba": "grandparent",
  "ba noi": "grandparent",
  "ba ngoai": "grandparent",
  "ong noi": "grandparent",
  "ong ngoai": "grandparent",
  anh: "sibling",
  chi: "sibling",
  "anh chi": "sibling",
  "anh trai": "sibling",
  "chi gai": "sibling",
  "nguoi giam ho": "legal_guardian",
  "giam ho": "legal_guardian",
  "giam ho hop phap": "legal_guardian",
  "nguoi cham soc": "other_caregiver",
  "nguoi cham soc khac": "other_caregiver",
  "nguoi nuoi duong": "other_caregiver",
};
// "Bà" alone is a grandmother; "ba" (no accent) is ambiguous with "Ba" (father) — resolved on the accented form.
const relationOf = (raw: string): RelationType | null => {
  const t = raw.trim().normalize("NFC").toLowerCase();
  if (t === "bà") return "grandparent";
  return RELATIONS[headerKey(raw)] ?? null;
};

const GENDERS: Record<string, Gender> = {
  nu: "female",
  "be gai": "female",
  gai: "female",
  f: "female",
  female: "female",
  nam: "male",
  "be trai": "male",
  trai: "male",
  m: "male",
  male: "male",
  khac: "other",
  other: "other",
};

const display = (v: string) => v.normalize("NFC").replace(/\s+/g, " ").trim();

/** Splits "Họ tên – 0912 345 678" (dash, comma, semicolon, slash or colon between name and number). */
export function splitNameAndPhone(v: string): { name: string; phone: string } | null {
  const m = /^(.*?\S)\s*[-–—,;:/|]\s*(\+?[\d][\d\s.()-]{7,})$/.exec(v.trim());
  if (!m) return null;
  return { name: display(m[1]!), phone: m[2]!.trim() };
}

function yearsBetween(dob: string, today: string): number {
  const [y1, m1, d1] = dob.split("-").map(Number) as [number, number, number];
  const [y2, m2, d2] = today.split("-").map(Number) as [number, number, number];
  return y2 - y1 - (m2 < m1 || (m2 === m1 && d2 < d1) ? 1 : 0);
}

/** Normalizes and validates one row of cell texts (`cells[columnIndex]`). */
export function validateRow(
  cells: Readonly<Record<string, string>>,
  mapping: BatchMapping,
  lookups: ValidationLookups,
  opts: { hasFormula: boolean },
): RowValidation {
  const issues: RowIssue[] = [];
  const colOf = new Map<ImportField, number>();
  for (const c of mapping.columns) if (c.field) colOf.set(c.field, c.index);
  const get = (f: ImportField) => {
    const i = colOf.get(f);
    return i === undefined ? "" : display(cells[String(i)] ?? "");
  };
  const col = (f: ImportField) => colOf.get(f) ?? null;
  const err = (code: string, f?: ImportField) => issues.push(issue(code, "error", f ? col(f) : null, f));
  const warn = (code: string, f?: ImportField) => issues.push(issue(code, "warning", f ? col(f) : null, f));

  // Name: one column, or "Họ" + "Tên" merged (FR-057).
  const nameField: ImportField = colOf.has("student.fullName") ? "student.fullName" : "student.givenName";
  const fullName = colOf.has("student.fullName")
    ? get("student.fullName")
    : display(`${get("student.lastName")} ${get("student.givenName")}`);
  if (!fullName) err("required", nameField);
  else if (fullName.length > 120 || lookups.normalizeName(fullName).length > 160) err("too_long", nameField);

  let dateOfBirth = "";
  const dobRaw = get("student.dateOfBirth");
  if (!dobRaw) err("required", "student.dateOfBirth");
  else {
    const p = parseDate(dobRaw, mapping.dateFormat);
    if (!p.ok) err(p.code, "student.dateOfBirth");
    else if (p.date > lookups.today) err("future_date", "student.dateOfBirth");
    else {
      dateOfBirth = p.date;
      if (yearsBetween(p.date, lookups.today) > 18) warn("over_18", "student.dateOfBirth");
    }
  }

  let startsOn = "";
  const startRaw = get("enrollment.startsOn");
  if (!startRaw) err("required", "enrollment.startsOn");
  else {
    const p = parseDate(startRaw, mapping.dateFormat);
    if (!p.ok) err(p.code, "enrollment.startsOn");
    else startsOn = p.date;
  }

  let branchId = "";
  const branchRaw = get("enrollment.branch");
  if (!branchRaw) err("required", "enrollment.branch");
  else {
    const b = lookups.branches.get(headerKey(branchRaw));
    if (!b) err("unknown_branch", "enrollment.branch");
    else if (!b.inScope) err("branch_out_of_scope", "enrollment.branch");
    else if (!b.active) err("branch_inactive", "enrollment.branch");
    else branchId = b.id;
  }

  let gender: Gender | undefined;
  const genderRaw = get("student.gender");
  if (genderRaw) {
    gender = GENDERS[headerKey(genderRaw)];
    if (!gender) warn("unknown_gender", "student.gender");
  }

  // Guardian (optional as a whole; complete when present — FR-082).
  let gName = get("guardian.fullName");
  let gPhoneRaw = get("guardian.phone");
  let phoneField: ImportField = "guardian.phone";
  if (colOf.has("guardian.nameAndPhone")) {
    const v = get("guardian.nameAndPhone");
    phoneField = "guardian.nameAndPhone";
    if (v) {
      const s = splitNameAndPhone(v);
      if (!s) err("cannot_split", "guardian.nameAndPhone");
      else {
        gName = s.name;
        gPhoneRaw = s.phone;
      }
    }
  }
  const gEmailRaw = get("guardian.email");
  const gRelRaw = get("guardian.relation");
  let guardian: NormalizedRow["guardian"];
  const anyGuardian = Boolean(gName || gPhoneRaw || gEmailRaw || gRelRaw);
  const splitFailed = issues.some((i) => i.code === "cannot_split");
  if (anyGuardian && splitFailed && gRelRaw && !relationOf(gRelRaw))
    err("unknown_relation", "guardian.relation");
  if (anyGuardian && !splitFailed) {
    const phone = gPhoneRaw ? lookups.normalizePhone(gPhoneRaw) : null;
    const email = gEmailRaw ? lookups.normalizeEmail(gEmailRaw) : null;
    const relationType = gRelRaw ? relationOf(gRelRaw) : null;
    if (gPhoneRaw && !phone) err("invalid_phone", phoneField);
    if (gEmailRaw && !email) err("invalid_email", "guardian.email");
    if (gRelRaw && !relationType) err("unknown_relation", "guardian.relation");
    if (!gName || !gPhoneRaw || !gRelRaw)
      err("guardian_incomplete", gName ? phoneField : "guardian.fullName");
    else if (gName.length > 120) err("too_long", "guardian.fullName");
    if (gName && phone && relationType && gName.length <= 120)
      guardian = { fullName: gName, phone, relationType, ...(email ? { email } : {}) };
  }

  const s2: S2Value[] = [];
  for (const c of mapping.columns) {
    if (!c.field || !isS2Field(c.field)) continue;
    const content = display(cells[String(c.index)] ?? "");
    if (!content) continue;
    if (content.length > 500) {
      warn("s2_too_long", c.field);
      continue;
    }
    s2.push({ field: c.field, column: c.index, content });
  }

  if (opts.hasFormula) issues.push(issue("formula", "warning", null));

  const preferred = get("student.preferredName");
  const language = get("student.homeLanguage");
  const hasError = issues.some((i) => i.severity === "error");
  return {
    normalized: hasError
      ? null
      : {
          student: {
            fullName,
            dateOfBirth,
            ...(gender ? { gender } : {}),
            ...(preferred ? { preferredName: preferred.slice(0, 60) } : {}),
            ...(language ? { homeLanguage: language.slice(0, 60) } : {}),
          },
          enrollment: { branchId, startsOn },
          ...(guardian ? { guardian } : {}),
        },
    issues,
    s2,
  };
}
