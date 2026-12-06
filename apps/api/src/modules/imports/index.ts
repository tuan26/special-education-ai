import "./audit.ts";

/**
 * Public interface of the `imports` module (Feature 002, research R2-11): Excel/CSV import batches, staging rows,
 * mapping templates, branch locks and the inspect/validate/apply/undo/purge jobs (US7, lane D).
 *
 * Boundaries: `imports` uses `students` (importApi port), `consent` (gate) and `platform` only through their
 * index.ts; `students` never imports `imports` (rule `students-not-on-imports`).
 */
export const IMPORTS_MODULE = "imports" as const;
export { IMPORT_AUDIT_ACTIONS, type ImportAuditAction } from "./audit.ts";
export { importsRoutes } from "./api/routes.ts";
export { registerImportJobs, registerImportSourcePurpose, type ImportJobDeps } from "./jobs.ts";
export {
  APPLY_JOB,
  IMPORTS_MAINTENANCE_ACTOR,
  INSPECT_JOB,
  PURGE_JOB,
  UNDO_JOB,
  VALIDATE_JOB,
} from "./application/batch-service.ts";
export { spreadsheetReader, type SpreadsheetReader } from "./infra/xlsx-reader.ts";
