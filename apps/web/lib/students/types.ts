/**
 * Web-side types for the Feature 002 student API, written to match specs/002-student-profile/contracts/api-v1.md
 * and data-model.md field names exactly. `packages/contracts/src/v1/students` is still an empty skeleton (T036);
 * when lane A publishes the Zod schemas there, these types become `z.infer<…>` re-exports and components keep
 * compiling unchanged.
 *
 * Rule (contracts §Quy ước): a field the caller has no access to is ABSENT (optional here), never a fake `null`.
 */

export type EnrollmentStatus = "intake" | "active" | "paused" | "withdrawn" | "merged";
export type CareRole = "lead_teacher" | "teacher" | "lead_specialist" | "consulting_specialist";
export type DobPrecision = "day" | "month";
export type Gender = "female" | "male" | "other" | "unspecified";

/** FR-042 source catalogue (stable codes). `N6_AI_SUGGESTED` is locked in 002, `SYSTEM` is never chosen by hand. */
export type SourceCode =
  | "N1_EXTERNAL_PROFESSIONAL"
  | "N2_EDUCATIONAL_ASSESSMENT"
  | "N3_TEACHER_OBSERVATION"
  | "N4_PARENT_REPORTED"
  | "N5_SPECIALIST_JUDGEMENT"
  | "N6_AI_SUGGESTED"
  | "SYSTEM";

/** FR-043 explicit data state of a group/domain. */
export type DataState = "has_data" | "unknown" | "not_assessed" | "no_data";

/** FR-038 stable domain codes. */
export const DOMAIN_CODES = [
  "COMMUNICATION",
  "SOCIAL_INTERACTION",
  "PLAY_ENGAGEMENT",
  "SELF_CARE",
  "MOTOR",
  "LEARNING_SKILLS",
  "EMOTION_REGULATION",
  "ADAPTIVE",
  "SENSORY",
] as const;
export type DomainCode = (typeof DOMAIN_CODES)[number];

/** `POST /students/search` flags (FR-009). */
export type StudentFlag =
  "no_assignee" | "no_consent" | "s3_unverified" | "incomplete" | "guardian_unverified" | "open_dsr";

/** FR-043a: the 8 fixed completeness groups. */
export type CompletenessGroup =
  | "guardian_with_authority"
  | "consent_m1"
  | "assignees"
  | "safety_notes"
  | "strength"
  | "interest"
  | "support_need"
  | "development_domains";

export interface Completeness {
  done: number;
  total: 8;
  /** Only the groups the viewer may see. */
  missing: { group: CompletenessGroup; actionHint?: string }[];
}

export interface AssigneeRef {
  membershipId: string;
  displayName: string;
  careRole: CareRole;
}

/** S0 list row + flags the caller is allowed to see. */
export interface StudentListItem {
  id: string;
  studentCode: string;
  fullName: string;
  preferredName?: string;
  /** First day of birth month (S0 shows age without full DOB). */
  birthMonth: string;
  branchId: string;
  branchName: string;
  status: EnrollmentStatus;
  photoUrl?: string;
  isSynthetic: boolean;
  assignees: AssigneeRef[];
  completeness?: Pick<Completeness, "done" | "total">;
  flags?: StudentFlag[];
}

export interface StudentSearchQuery {
  q?: string;
  branchId?: string;
  status?: EnrollmentStatus[];
  careMembershipId?: string;
  flags?: StudentFlag[];
  cursor?: string;
  limit?: number;
}

export interface StudentSearchResult {
  items: StudentListItem[];
  nextCursor: string | null;
}

export type StudentTab =
  "overview" | "guardians" | "external_records" | "development" | "strengths_needs" | "history" | "documents";

export interface StudentWarning {
  code:
    | "no_consent_authority_guardian"
    | "restricted_guardian"
    | "s3_unverified"
    | "needs_consent_review"
    | "incomplete_required_groups";
}

export interface StudentDetail extends StudentListItem {
  /** S1 fields — absent without S1. */
  dateOfBirth?: string;
  dobPrecision?: DobPrecision;
  gender?: Gender;
  homeLanguage?: string;
  groupLabel?: string;
  startsOn?: string;
  tabs: StudentTab[];
  completeness: Completeness;
  warnings: StudentWarning[];
  version: number;
  /** Merged profile only: code of the kept profile ("Đã gộp vào [mã]", FR-006). */
  mergedIntoCode?: string;
}

export interface GuardianInput {
  fullName: string;
  phone: string;
  relationType: RelationType;
  guardianId?: string;
  /** FR-012 flags of the first guardian (optional; server default: no authority, may be contacted). */
  hasConsentAuthority?: boolean;
  mayBeContacted?: boolean;
}

export interface CreateStudentInput {
  fullName: string;
  dateOfBirth: string;
  dobPrecision: DobPrecision;
  branchId: string;
  startsOn: string;
  preferredName?: string;
  gender?: Gender;
  homeLanguage?: string;
  groupLabel?: string;
  adminNote?: string;
  guardian?: GuardianInput;
  duplicateAcknowledged?: boolean;
  draftId?: string;
}

export interface DuplicateCandidate {
  studentId?: string;
  studentCode: string;
  branchName: string;
  inScope: boolean;
}

export type CreateStudentResult =
  | { kind: "created"; student: Pick<StudentDetail, "id" | "studentCode" | "fullName"> }
  | { kind: "possible_duplicate"; candidates: DuplicateCandidate[] };

export interface StudentDraft {
  id: string;
  payload: Partial<CreateStudentInput>;
  updatedAt: string;
  expiresAt: string;
}

/** Items shared by the teacher card and the strengths tab (FR-039 → FR-040b). */
export interface ProfileItem {
  id: string;
  kind:
    | "strength"
    | "interest"
    | "motivator"
    | "support_need"
    | "safety_note"
    | "helpful_support"
    | "applied_approach"
    | "environment_factor"
    | "family_priority"
    | "milestone";
  content: string;
  category?: string;
  domainCode?: DomainCode;
  details?: Record<string, unknown>;
  sourceCode: SourceCode;
  status: "active" | "ended";
  recordedOn?: string;
  essentialSafety?: boolean;
  consentReviewStatus?: "none" | "needs_review" | "basis_confirmed" | "closed_hidden";
}

export interface SharedRecommendation {
  text: string;
  facilityName: string;
  examinedOn: string;
}

/** `GET /students/{id}/teacher-card` (FR-083). */
export interface TeacherCard {
  student: Pick<
    StudentListItem,
    "id" | "fullName" | "preferredName" | "birthMonth" | "photoUrl" | "isSynthetic" | "branchName"
  >;
  safetyNotes: ProfileItem[];
  interests: ProfileItem[];
  strengths: ProfileItem[];
  /** FR-039a — what helps the child start/keep going (founder 2026-12-04: on the teacher overview). */
  motivators: ProfileItem[];
  supportNeeds: ProfileItem[];
  helpfulSupports: ProfileItem[];
  /** FR-040a — activities/approaches already used (founder 2026-12-04: on the teacher overview). */
  appliedApproaches: ProfileItem[];
  assignees: AssigneeRef[];
  sharedRecommendations: SharedRecommendation[];
  /** "Không có lưu ý" was confirmed (FR-043) — differs from "no data". */
  safetyState: "has_data" | "none_confirmed" | "no_data";
  /** Primary contact for teachers (`GET /students/{id}/guardians` teacher view). */
  primaryContactName?: string;
  hasRestrictedGuardian?: boolean;
  /**
   * false = the caller sees the child (S0) but not the profile (no S2): lists are empty and the card says why instead
   * of "Chưa có thông tin". Absent = visible (prototype data).
   */
  profileVisible?: boolean;
  /** FQ-1: development domains that have information (task-relevant development profile). */
  developmentDomains?: Pick<
    DevelopmentDomain,
    "domainCode" | "dataState" | "doesWell" | "difficulties" | "sourceCode" | "recordedOn"
  >[];
  /** Totals behind the top-3 lists ("+N mục khác"). */
  counts?: Partial<
    Record<"interests" | "strengths" | "motivators" | "helpfulSupports" | "appliedApproaches", number>
  >;
}

export interface DevelopmentDomain {
  domainCode: DomainCode;
  dataState: DataState;
  currentDescription?: string;
  doesWell?: string;
  difficulties?: string;
  sourceCode?: SourceCode;
  recordedOn?: string;
}

export interface PriorAssessment {
  id: string;
  assessorName: string;
  assessedOn: string;
  toolName?: string;
  summary: string;
  isVerbatim: boolean;
  sourceCode: "N2_EDUCATIONAL_ASSESSMENT";
}

export interface ExternalAssessmentMeta {
  id: string;
  recordType: string;
  facilityName: string;
  examinedOn: string;
  verificationStatus: "unverified" | "verified" | "unverifiable" | "superseded";
}

/** `GET /students/{id}/specialist-overview` (FR-083b). */
export interface SpecialistOverview {
  student: TeacherCard["student"];
  domains: DevelopmentDomain[];
  priorAssessments: PriorAssessment[];
  externalAssessments: ExternalAssessmentMeta[];
  strengths: ProfileItem[];
  supportNeeds: ProfileItem[];
  familyPriorities: ProfileItem[];
  appliedApproaches: ProfileItem[];
  /** Latest professional updates (GET /students/{id}/revisions, newest first, no S3 content). */
  recentUpdates: ProfessionalUpdate[];
}

export interface ProfessionalUpdate {
  id: string;
  at: string;
  actorName: string;
  target: "development_domain" | "profile_item" | "prior_assessment" | "external_assessment";
  /** Short fixed summary (summary_key rendered server-side), never free S3 text. */
  summary: string;
  sourceCode?: SourceCode;
}

export type RelationType =
  "mother" | "father" | "grandparent" | "sibling" | "legal_guardian" | "other_caregiver";

export interface GuardianRelationship {
  id: string;
  guardian: { id: string; fullName: string; phone?: string; email?: string };
  relationType: RelationType;
  hasConsentAuthority: boolean;
  mayBeContacted: boolean;
  isPrimaryContact: boolean;
  status: "active" | "restricted" | "ended";
  verificationStatus: "unverified" | "verified";
  verifiedAt?: string;
  verifiedByName?: string;
  /** Optimistic-lock version for PATCH /guardian-relationships/{rid}. */
  version: number;
  accountLinks: {
    id: string;
    status: "pending" | "verified" | "rejected" | "revoked";
    accountName: string;
  }[];
}

export interface StudentAssignment {
  id: string;
  membershipId: string;
  displayName: string;
  careRole: CareRole;
  startsOn: string;
  endsOn?: string;
}

/** People in the student's branch who hold the role required by a care role (for the assignment picker). */
export interface AssignableMember {
  membershipId: string;
  displayName: string;
  role: "teacher" | "specialist";
  activeStudentCount: number;
}

export interface BranchOption {
  id: string;
  /** Branch code (FR-078a, D-38), shown as "code — name". */
  code?: string;
  name: string;
  /** 001 branch status; children in an inactive branch need a transfer (FR-080). */
  status?: "active" | "inactive";
}

/** "CN001 — Chi nhánh Hoa Sen" when the branch has a code (FR-078a), else the name alone. */
export const branchLabel = (b: { code?: string | undefined; name: string }): string =>
  b.code ? `${b.code} — ${b.name}` : b.name;

/** contracts §7 branch transfers. */
export type TransferReason = "family_moved" | "closer_to_home" | "schedule" | "branch_closing" | "other";

export interface BranchTransfer {
  id: string;
  /**
   * The child's S0 identity. Absent when the caller cannot see the child yet (destination manager before the
   * transfer, FR-079): the screen then shows a neutral label.
   */
  student?: Pick<StudentListItem, "id" | "fullName" | "preferredName" | "birthMonth" | "isSynthetic">;
  fromBranchName: string;
  toBranchName: string;
  effectiveOn: string;
  reasonCode: TransferReason;
  status: "pending" | "accepted" | "rejected" | "expired" | "cancelled" | "applied";
  requestedByName: string;
  createdAt: string;
  /** What the caller may do (API); absent in the synthetic adapter → role permission decides. */
  canDecide?: boolean;
  /** FR-079: linked parent accounts that need a parent role at the destination (after applying). */
  parentRoleReminder?: number;
}

export interface TransferRequestInput {
  toBranchId: string;
  effectiveOn: string;
  reasonCode: TransferReason;
  reasonNote?: string;
}

/** Imports (contracts §8). */
export type ImportField =
  | "fullName"
  | "dateOfBirth"
  | "branch"
  | "startsOn"
  | "preferredName"
  | "gender"
  | "guardianName"
  | "guardianPhone"
  | "relationType"
  | "interests"
  | "strengths"
  | "supportNeeds";

export interface ImportBatch {
  batchId: string;
  fileName: string;
  status: "checking" | "needs_mapping" | "validating" | "preview" | "importing" | "done" | "cancelled";
  isSynthetic: boolean;
}

export interface MappingSuggestion {
  columns: { column: string; sample: string; suggested: ImportField | null }[];
  requiredFields: ImportField[];
}

export interface ImportRowPreview {
  rowNumber: number;
  status: "ok" | "warning" | "error";
  displayName: string;
  errors: { column: string; reason: ImportReason }[];
  /** FQ-3: only position + reason, never the rejected value. */
  rejectedFields: { column: string; field: ImportField; reason: ImportReason }[];
}

export type ImportReason =
  | "consent_m1_required"
  | "missing_required"
  | "invalid_date"
  | "invalid_phone"
  | "unknown_branch"
  | "possible_duplicate";

export interface ImportPreview {
  counts: { total: number; ok: number; warning: number; error: number; rejectedFields: number };
  rows: ImportRowPreview[];
}

// ---- Merge with preview (T195/T196, FR-006a) -------------------------------------------------------------------

export type MergeFieldState = "same" | "kept" | "fill" | "conflict";
export interface MergePreview {
  kept: MergeProfileSummary;
  merged: MergeProfileSummary;
  fields: { field: string; state: MergeFieldState; keptValue: string | null; mergedValue: string | null }[];
  history: Record<string, number>;
  guardians: {
    relationshipId: string;
    guardianName: string | null;
    outcome: "move" | "merge";
    verificationLowered: boolean;
    restrictionKept: boolean;
  }[];
  consentRecords: number;
  assignments: {
    assignmentId: string;
    memberName: string | null;
    careRole: string;
    outcome: "move" | "duplicate" | "second_lead" | "no_role_in_branch";
  }[];
  previewToken: string;
  expiresAt: string;
}
export interface MergeProfileSummary {
  id: string;
  studentCode: string;
  fullName: string;
  branchName: string;
  status: string;
}
export interface MergeInput {
  mergeIntoId: string;
  reason: "duplicate_profile" | "duplicate_import" | "other";
  previewToken: string;
  choices: Record<string, "kept" | "merged">;
  skipFill: string[];
}
export interface MergeResult {
  mergedId: string;
  mergedIntoId: string;
  moved: Record<string, number>;
  takenFromMerged?: string[];
}

/** POST /students/{id}/guardians (T197, FR-010 → FR-012): an existing guardian (`guardianId`) XOR a new one. */
export interface AddGuardianInput {
  guardianId?: string;
  guardian?: { fullName: string; phone: string; email?: string };
  relationType: RelationType;
  hasConsentAuthority: boolean;
  mayBeContacted: boolean;
  isPrimaryContact: boolean;
}

/** POST /guardians/lookup — `existsOutOfScope` only ever says "đã có trong tổ chức" (FR-011). */
export interface GuardianLookupResult {
  inScope: { id: string; fullName: string; phone: string; email?: string }[];
  existsOutOfScope: boolean;
}

export type RelationshipChange =
  "created" | "updated" | "verified" | "unverified" | "restricted" | "ended" | "account_link";

/** GET /guardian-relationships/{rid}/history (FR-011a): change type, who and when only. */
export interface RelationshipHistoryItem {
  id: string;
  occurredAt: string;
  change: RelationshipChange;
  actorName: string | null;
}

/** PATCH /guardian-relationships/{rid}: only the changed fields + the read model's version. */
export interface RelationshipUpdate {
  relationType?: RelationType;
  hasConsentAuthority?: boolean;
  mayBeContacted?: boolean;
  isPrimaryContact?: boolean;
  version: number;
}

export interface RelationshipState {
  relationshipId: string;
  status: "active" | "restricted" | "ended";
  verificationStatus: "unverified" | "verified";
  version: number;
  affectedLinks: number;
}

export type RestrictReason = "court_order" | "guardian_request" | "safety_concern" | "other";
export type EndRelationshipReason =
  "guardianship_changed" | "guardian_request" | "recorded_by_mistake" | "other";
export type VerificationEvidence =
  "birth_certificate" | "guardianship_decision" | "guardian_id_document" | "other";

/** POST /guardian-relationships/{rid}/verify — V1 in person; evidence TYPES only, never document numbers (FR-027). */
export interface VerifyRelationshipInput {
  method: "V1_IN_PERSON_ORIGINALS";
  evidenceTypes: VerificationEvidence[];
  note?: string;
}
