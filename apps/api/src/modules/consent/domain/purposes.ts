/**
 * Consent purposes (FR-015) and the operations each one guards (PURPOSE_GUARDS — contracts/permissions.md §4,
 * research R2-05). Services name the operation they perform; the gate checks the purposes guarding it.
 */
export const PURPOSE_CODES = [
  "M1_EDUCATION_RECORD",
  "M2_HEALTH_RECORD",
  "M3_CHILD_PHOTO",
  "M4_GUARDIAN_ONLINE_SHARING",
  "M5_AI_PROCESSING",
] as const;
export type PurposeCode = (typeof PURPOSE_CODES)[number];
export const isPurposeCode = (v: unknown): v is PurposeCode => PURPOSE_CODES.includes(v as PurposeCode);

export const PURPOSE_GUARDS: Readonly<Record<PurposeCode, readonly string[]>> = {
  M1_EDUCATION_RECORD: [
    "profile.write_s2",
    "profile.write_s2f",
    "milestone.add",
    "prior_assessment.create",
    "assignment.specialist_start", // new lead_specialist / consulting_specialist assignment
    "student.set_status_active",
    "import.apply_s2_fields", // re-checked inside the job (FR-017b)
  ],
  M2_HEALTH_RECORD: ["s3.create", "document.upload_s3", "profile.safety_note_health"],
  M3_CHILD_PHOTO: ["student.photo_set", "files.normalize_child_photo"], // re-checked inside the job (FR-017b)
  M4_GUARDIAN_ONLINE_SHARING: ["guardian.online_sharing"], // 009; 002 only reports the state
  M5_AI_PROCESSING: ["ai.processing"], // 006/010; jobs MUST use openConsentCheckpoint
};

export function purposesGuarding(operation: string): PurposeCode[] {
  return PURPOSE_CODES.filter((p) => PURPOSE_GUARDS[p].includes(operation));
}
