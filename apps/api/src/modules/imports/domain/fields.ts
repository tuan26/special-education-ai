/**
 * Import field catalog of the `students` target (FR-056, FR-057; data-model §2.10). Each field has the data level
 * it writes: S0–S1 (basic profile, enrollment, guardian) or S2 (strengths / interests / support needs — FQ-3:
 * applied only to a child that has M1 at apply time; administrative staff cannot import S2, permissions §2).
 * Medical records, diagnoses, consents, parent links and files are NOT importable (FR-056, US7-5).
 */
export const IMPORT_FIELDS = [
  "student.fullName",
  "student.lastName",
  "student.givenName",
  "student.preferredName",
  "student.dateOfBirth",
  "student.gender",
  "student.homeLanguage",
  "enrollment.branch",
  "enrollment.startsOn",
  "guardian.fullName",
  "guardian.phone",
  "guardian.email",
  "guardian.relation",
  "guardian.nameAndPhone",
  "profile.strength",
  "profile.interest",
  "profile.supportNeed",
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

export const S2_FIELDS = ["profile.strength", "profile.interest", "profile.supportNeed"] as const;
export type S2Field = (typeof S2_FIELDS)[number];
export const isS2Field = (f: string): f is S2Field => (S2_FIELDS as readonly string[]).includes(f);

/** `student_profile_items.kind` written by each S2 field. */
export const S2_KIND: Record<S2Field, "strength" | "interest" | "support_need"> = {
  "profile.strength": "strength",
  "profile.interest": "interest",
  "profile.supportNeed": "support_need",
};

/** Sources a person may choose for a whole S2 column (FR-042: manual-selectable only; never N1/N6/SYSTEM). */
export const S2_SOURCE_CODES = [
  "N2_EDUCATIONAL_ASSESSMENT",
  "N3_TEACHER_OBSERVATION",
  "N4_PARENT_REPORTED",
  "N5_SPECIALIST_JUDGEMENT",
] as const;
export type S2SourceCode = (typeof S2_SOURCE_CODES)[number];

export const FIELD_LABEL_VI: Record<ImportField, string> = {
  "student.fullName": "Họ tên trẻ",
  "student.lastName": "Họ (gộp với Tên)",
  "student.givenName": "Tên (gộp với Họ)",
  "student.preferredName": "Tên gọi ở nhà",
  "student.dateOfBirth": "Ngày sinh",
  "student.gender": "Giới tính",
  "student.homeLanguage": "Ngôn ngữ ở nhà",
  "enrollment.branch": "Chi nhánh",
  "enrollment.startsOn": "Ngày bắt đầu học",
  "guardian.fullName": "Họ tên người giám hộ",
  "guardian.phone": "Số điện thoại người giám hộ",
  "guardian.email": "Email người giám hộ",
  "guardian.relation": "Quan hệ với trẻ",
  "guardian.nameAndPhone": "Họ tên – SĐT người giám hộ (tách hai trường)",
  "profile.strength": "Điểm mạnh",
  "profile.interest": "Sở thích",
  "profile.supportNeed": "Nhu cầu hỗ trợ",
};

export type DateFormat = "dmy" | "ymd" | "mdy" | "auto";

export interface ColumnMapping {
  index: number;
  header: string;
  field: ImportField | null;
}

/** Stored in `import_batches.mapping` (data-model §2.10). */
export interface BatchMapping {
  columns: ColumnMapping[];
  dateFormat: DateFormat;
  s2SourceCodes: Partial<Record<S2Field, S2SourceCode>>;
}
