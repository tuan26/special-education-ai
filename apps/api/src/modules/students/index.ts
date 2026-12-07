/**
 * Public interface of the `students` module (Feature 002, contracts/internal-interfaces.md §2, research R2-01).
 * Other modules import ONLY from this file (dependency-cruiser `module-public-interface-only`).
 *
 * Sub-folders (plan.md "Project Structure"): core/ (students, enrollments, drafts, duplicates, codes, transfers,
 * assignments) · guardians/ (guardians, relationships, verification, parent links, ConsentSubjectDirectory adapter) ·
 * access/ (computeStudentLevels, assertStudentLevel, sensitive access, view marks) · records/ · documents/ ·
 * timeline/ · export/ · api/ (routes).
 *
 * Boundaries: `students` may import `consent` (consent gate) and `platform`/`authz`/`audit`/`tenancy` through their
 * index.ts; it must NOT import `imports` (rule `students-not-on-imports`).
 */
import "./audit.ts";
import type { Kysely } from "kysely";
import type { DB } from "../../db/types.ts";
import { registerConsentSubjectDirectory } from "../consent/index.ts";
import { registerStudentAccessProvider } from "./access/assert.ts";
import { registerStudentDocumentPurpose } from "./documents/document-service.ts";
import { registerStudentPhotoPurpose } from "./documents/photo-purpose.ts";
import { studentsConsentDirectory } from "./guardians/consent-directory.ts";
import { registerStudentsJobs } from "./jobs.ts";

export const STUDENTS_MODULE = "students" as const;

export {
  ACCESS_LEVELS,
  computeStudentLevels,
  type AccessLevel,
  type StudentAccessFacts,
} from "./access/levels.ts";
export {
  assertStudentLevel,
  getStudentLevels,
  registerStudentAccessProvider,
  studentSubjectAccessProvider,
  type AuditedNotFound,
} from "./access/assert.ts";
export { studentsConsentDirectory } from "./guardians/consent-directory.ts";
export { registerStudentPhotoPurpose, STUDENT_PHOTO_MAX_BYTES } from "./documents/photo-purpose.ts";
export * from "./timeline/index.ts";
export { STUDENT_AUDIT_ACTIONS, type StudentAuditAction } from "./audit.ts";
export {
  openStudentProcessingCheckpoint,
  StudentAccessLostError,
  type ProcessingStage,
  type StudentProcessingCheckpoint,
} from "./access/processing-checkpoint.ts";
export { claimViewMark, recordStudentView, VIEW_MARK_WINDOW_MS } from "./access/view-marks.ts";
// US1 (Lane A): routes, services used by other modules (imports, Lane D), drafts purge job.
export { studentsRoutes } from "./api/students-routes.ts";
// US4/US5/US8 (Lane C): records, documents, timeline routes.
export { recordsRoutes } from "./api/records-routes.ts";
export { profileRoutes } from "./api/profile-routes.ts";
// US11 (Lane E): exporters (lists, pseudonymized, full bundle of one child) and the full-export route.
export { registerStudentExporters } from "./export/register.ts";
export { studentExportRoutes } from "./export/export-routes.ts";
export { FULL_BUNDLE_KEY } from "./export/bundle.ts";
export { pseudonymize, PSEUDONYMIZED_NOTE, type PseudoInput } from "./export/pseudonymized.ts";
// US9 (Lane E): per-child access history.
export { accessLogRoutes } from "./access/access-log-routes.ts";
export { getStudentAccessLog } from "./access/access-log.ts";
// US6 (Lane E): parent account links, relationship lifecycle, information recipients (FR-013a), "Con của tôi".
export { guardianLinksRoutes } from "./guardians/links-routes.ts";
export {
  getMyChildren,
  listInfoRecipients,
  listVerifiedChildrenOfCurrentParent,
  type InfoRecipient,
} from "./guardians/links-recipients.ts";
// Data contracts for later features (T109, internal-interfaces §2): run as the caller, no new permission.
export {
  getAiMinimalView,
  getPlanningProfile,
  getPseudonymLabel,
  getStudentChip,
} from "./records/data-contracts.ts";
export {
  enqueueDraftPurge,
  PURGE_DRAFTS_DAILY_JOB,
  PURGE_DRAFTS_JOB,
  registerStudentsJobs,
  TRANSFERS_DAILY_JOB,
} from "./jobs.ts";
export { transferRoutes } from "./api/transfer-routes.ts";
export {
  normalizeDisplayName,
  normalizeEmail,
  normalizePhoneVN,
  normalizeVietnameseName,
} from "./core/normalize.ts";
// US7 (Lane D): port used only by the imports module (students never imports `imports`).
export {
  importApi,
  type FilledFields,
  type ImportApi,
  type ImportProfileItem,
  type ImportRef,
  type ImportResultRefs,
  type ImportStudentInput,
  type UndoOutcome,
  type UndoTarget,
} from "./core/import-api.ts";
export type { DuplicateCandidate } from "./core/duplicates.ts";

let registered = false;

/**
 * Startup registrations of the students module (internal-interfaces §2 "Đăng ký lúc khởi động"), called once by
 * each process entry point (API and worker) with that process's own connection: SubjectAccessProvider "student",
 * the real ConsentSubjectDirectory, the `student_photo` file purpose (M3 checkpoint), the `student_document`
 * purpose (Lane C, scan + level-based read) and the students jobs.
 * Later calls are no-ops.
 */
export function registerStudentsModule(deps: { db: Kysely<DB> }): void {
  if (registered) return;
  registerStudentAccessProvider(deps.db);
  registerConsentSubjectDirectory(studentsConsentDirectory);
  registerStudentPhotoPurpose(deps.db);
  registerStudentDocumentPurpose();
  registerStudentsJobs();
  registered = true;
}
