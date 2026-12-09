import type {
  AssignableMember,
  BranchOption,
  BranchTransfer,
  TransferRequestInput,
  CareRole,
  CreateStudentInput,
  CreateStudentResult,
  GuardianRelationship,
  ImportBatch,
  ImportField,
  ImportPreview,
  MappingSuggestion,
  MergeInput,
  MergePreview,
  MergeResult,
  AddGuardianInput,
  EndRelationshipReason,
  GuardianLookupResult,
  RelationshipHistoryItem,
  RelationshipState,
  RelationshipUpdate,
  RestrictReason,
  VerifyRelationshipInput,
  SpecialistOverview,
  StudentAssignment,
  StudentDetail,
  StudentDraft,
  StudentSearchQuery,
  StudentSearchResult,
  TeacherCard,
} from "./types";

/**
 * Data-access port for the Feature 002 screens. Components only talk to this interface (through
 * `useStudentData()`), so lane A swaps the synthetic adapter for the real API without touching components.
 * Every method maps 1:1 to a route in specs/002-student-profile/contracts/api-v1.md (noted per method).
 */
export interface StudentDataSource {
  /** Which adapter is active; the UI shows a "prototype" note for `mock`. */
  readonly kind: "http" | "mock";
  /** POST /students/search */
  search(query: StudentSearchQuery): Promise<StudentSearchResult>;
  /** GET /students/{id} */
  getStudent(id: string): Promise<StudentDetail>;
  /** GET /students/{id}/teacher-card */
  getTeacherCard(id: string): Promise<TeacherCard>;
  /** GET /students/{id}/specialist-overview */
  getSpecialistOverview(id: string): Promise<SpecialistOverview>;
  /** GET /students/{id}/guardians */
  listGuardians(id: string): Promise<GuardianRelationship[]>;
  /** GET /students/{id}/assignments */
  listAssignments(id: string): Promise<StudentAssignment[]>;
  /** People who may take a care role in the student's branch (GET /members filtered by role + branch, 001). */
  listAssignable(id: string, careRole: CareRole): Promise<AssignableMember[]>;
  /** POST /students/{id}/assignments */
  addAssignment(
    id: string,
    input: { membershipId: string; careRole: CareRole; startsOn: string },
  ): Promise<StudentAssignment>;
  /** POST /student-assignments/{aid}/end */
  endAssignment(assignmentId: string, input: { endsOn: string; reasonCode: "manual" }): Promise<void>;
  /**
   * GET /branches (001), limited to the caller's scope. `transfer_target` (founder D-36): the ACTIVE branches of the
   * organisation, id + name only, for the destination of a transfer request.
   */
  listBranches(purpose?: "transfer_target"): Promise<BranchOption[]>;
  /** POST /students */
  createStudent(input: CreateStudentInput): Promise<CreateStudentResult>;
  /** POST /student-drafts or PUT /student-drafts/{id} */
  saveDraft(draft: { id?: string; payload: Partial<CreateStudentInput> }): Promise<StudentDraft>;
  /** GET /student-drafts — the caller's live server drafts (offline sync compares versions, T201). */
  listDrafts(): Promise<StudentDraft[]>;
  /** GET /branch-transfers?status=pending */
  listTransfers(): Promise<BranchTransfer[]>;
  /** POST /students/{id}/transfers — `applied` when the caller manages both branches, else `pending`. */
  requestTransfer(studentId: string, input: TransferRequestInput): Promise<BranchTransfer>;
  /** POST /branch-transfers/{tid}/accept | /reject */
  decideTransfer(transferId: string, decision: "accept" | "reject"): Promise<void>;
  /** GET /imports/template — returns a download URL. */
  importTemplateUrl(): Promise<string>;
  /** POST /imports (multipart) */
  uploadImport(file: File): Promise<ImportBatch>;
  /** GET /imports/{bid}/mapping-suggestion */
  getMappingSuggestion(batchId: string): Promise<MappingSuggestion>;
  /** POST /imports/{bid}/mapping then GET /imports/{bid}/rows */
  confirmMapping(batchId: string, mapping: Record<string, ImportField | null>): Promise<ImportPreview>;
  /** POST /students/{id}/merge-preview — `sourceId` would be merged INTO `keptId` (T196, FR-006a). */
  mergePreview(sourceId: string, keptId: string): Promise<MergePreview>;
  /** POST /students/{id}/merge 🔐 — needs the preview token and a choice for every conflicting field. */
  merge(sourceId: string, input: MergeInput): Promise<MergeResult>;
  // T197 — full "Người giám hộ" tab: the existing guardian endpoints (no new business flow).
  /** POST /students/{id}/guardians — the new relationship is always unverified (grants no access). */
  addGuardian(studentId: string, input: AddGuardianInput): Promise<GuardianRelationship>;
  /** POST /guardians/lookup — phone, email or name; name only searches in the caller's scope. */
  lookupGuardians(query: { phone?: string; email?: string; name?: string }): Promise<GuardianLookupResult>;
  /** GET /guardian-relationships/{rid}/history */
  relationshipHistory(relationshipId: string): Promise<RelationshipHistoryItem[]>;
  /** PATCH /guardian-relationships/{rid} (optimistic version; a stale one → 409 version_conflict). */
  updateRelationship(relationshipId: string, input: RelationshipUpdate): Promise<RelationshipState>;
  /** POST /guardian-relationships/{rid}/restrict */
  restrictRelationship(
    relationshipId: string,
    input: { reasonCode: RestrictReason; note?: string },
  ): Promise<RelationshipState>;
  /** POST /guardian-relationships/{rid}/end */
  endRelationship(
    relationshipId: string,
    input: { endsOn: string; reasonCode: EndRelationshipReason },
  ): Promise<RelationshipState>;
  /** POST /guardian-relationships/{rid}/verify (US3 verification, V1 in person). */
  verifyRelationship(relationshipId: string, input: VerifyRelationshipInput): Promise<void>;
}

/**
 * Picks the adapter. The synthetic adapter is ONLY allowed when BOTH build-time flags say so:
 *   NEXT_PUBLIC_STUDENT_DATA_SOURCE=mock  and  NEXT_PUBLIC_APP_ENV ∈ {development, test}.
 * Production (or an unset APP_ENV) always gets the real API, even if the mock flag leaked into the build.
 */
export function chooseDataSourceKind(env: {
  NEXT_PUBLIC_STUDENT_DATA_SOURCE?: string | undefined;
  NEXT_PUBLIC_APP_ENV?: string | undefined;
}): "http" | "mock" {
  const allowed = env.NEXT_PUBLIC_APP_ENV === "development" || env.NEXT_PUBLIC_APP_ENV === "test";
  return allowed && env.NEXT_PUBLIC_STUDENT_DATA_SOURCE === "mock" ? "mock" : "http";
}

/**
 * Inlined at build time by Next (NEXT_PUBLIC_*). In a production build this is the constant "http", so the synthetic
 * adapter and the demo session are dead code and never loaded.
 */
export const STUDENT_DATA_KIND = chooseDataSourceKind({
  NEXT_PUBLIC_STUDENT_DATA_SOURCE: process.env.NEXT_PUBLIC_STUDENT_DATA_SOURCE,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
});
