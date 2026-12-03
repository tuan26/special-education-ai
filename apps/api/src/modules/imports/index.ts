/**
 * Public interface of the `imports` module (Feature 002, research R2-11): Excel/CSV import batches, staging rows,
 * mapping templates, branch locks and the inspect/validate/apply/undo/purge jobs.
 *
 * Boundaries: `imports` uses `students` and `platform` only through their index.ts; `students` never imports
 * `imports` (rule `students-not-on-imports`).
 *
 * Skeleton only (T004): implemented by lane D (US7).
 */
export const IMPORTS_MODULE = "imports" as const;
