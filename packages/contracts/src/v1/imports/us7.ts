import { z } from "zod";

/**
 * US7 import contract (T135; contracts/api-v1.md §8; FR-056 → FR-063a; FQ-3). Field keys and codes are stable
 * identifiers; every human message is Vietnamese and generated server-side. No schema here ever carries the VALUE
 * of a field rejected for lack of a processing basis (FQ-3): only row, column, field and reason code.
 */
export const ImportField = z.enum([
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
]);
export type ImportField = z.infer<typeof ImportField>;

export const ImportS2Field = z.enum(["profile.strength", "profile.interest", "profile.supportNeed"]);
export const ImportS2SourceCode = z.enum([
  "N2_EDUCATIONAL_ASSESSMENT",
  "N3_TEACHER_OBSERVATION",
  "N4_PARENT_REPORTED",
  "N5_SPECIALIST_JUDGEMENT",
]);
export const ImportDateFormat = z.enum(["dmy", "ymd", "mdy", "auto"]);
export const ImportCsvEncoding = z.enum(["utf-8", "windows-1258"]);
export const ImportCsvDelimiter = z.enum([",", ";", "\t"]);

export const ImportBatchStatus = z.enum([
  "checking",
  "ready_for_review",
  "importing",
  "completed",
  "partially_completed",
  "failed",
  "cancelled",
  "undone",
]);
export const ImportRowStatus = z.enum(["valid", "warning", "error", "duplicate"]);
export const ImportDecision = z.enum(["skip", "fill_empty", "create_new"]);
export const ImportRowResult = z.enum(["created", "filled", "skipped", "failed"]);
/** Why a field was rejected for lack of a processing basis (FQ-3). */
export const ImportRejectionCode = z.enum(["consent_missing", "consent_withdrawn"]);

/** Batch- or upload-level refusal codes (data-model import_batches.failure_code). */
export const ImportFailureCode = z.enum([
  "file_too_large",
  "file_empty",
  "file_rejected_macro",
  "file_rejected_format",
  "zip_limits",
  "unreadable",
  "malware",
  "scan_failed",
  "too_many_rows",
  "no_header",
  "sheet_not_found",
  "real_data_locked",
]);

export const ImportCounts = z.object({
  valid: z.number().int().nonnegative(),
  warning: z.number().int().nonnegative(),
  error: z.number().int().nonnegative(),
  duplicate: z.number().int().nonnegative(),
  created: z.number().int().nonnegative(),
  filled: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  rejectedFields: z.number().int().nonnegative(),
});

export const ImportBatch = z.object({
  id: z.uuid(),
  status: ImportBatchStatus,
  fileFormat: z.enum(["xlsx", "csv"]),
  sheetName: z.string().nullable(),
  csvEncoding: ImportCsvEncoding.nullable(),
  csvDelimiter: ImportCsvDelimiter.nullable(),
  rowCount: z.number().int(),
  counts: ImportCounts,
  failureCode: ImportFailureCode.nullable(),
  /** Human explanation of `failureCode` (no file name, no content — FR-055). */
  failureMessage: z.string().nullable(),
  mappingConfirmed: z.boolean(),
  hasExternalLinks: z.boolean(),
  /** Same file (sha-256) already imported by a completed batch of the organization (US7-4). */
  previousImport: z.object({ batchId: z.uuid(), completedAt: z.string() }).nullable(),
  createdAt: z.string(),
  confirmedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  undoDeadline: z.string().nullable(),
  undoneAt: z.string().nullable(),
  canUndo: z.boolean(),
  createdByMe: z.boolean(),
  version: z.number().int(),
});
export type ImportBatch = z.infer<typeof ImportBatch>;

export const ImportBatchList = z.object({ items: z.array(ImportBatch) });

export const CreateImportResponse = z.object({ batchId: z.uuid(), status: z.literal("checking") });

export const ImportSheets = z.object({
  sheets: z.array(z.string()),
  selected: z.string().nullable(),
  csvEncoding: ImportCsvEncoding.nullable(),
  csvDelimiter: ImportCsvDelimiter.nullable(),
});

export const SelectSheetRequest = z.object({
  sheetName: z.string().min(1).max(100),
  csvEncoding: ImportCsvEncoding.optional(),
  csvDelimiter: ImportCsvDelimiter.optional(),
});

export const ImportColumn = z.object({
  index: z.number().int().nonnegative(),
  header: z.string(),
  field: ImportField.nullable(),
});

export const MappingSuggestion = z.object({
  columns: z.array(
    ImportColumn.extend({
      /** Diagnosis / medical record column: can never be mapped (US7-5). */
      forbidden: z.boolean(),
      suggested: ImportField.nullable(),
    }),
  ),
  dateFormat: ImportDateFormat,
  fields: z.array(z.object({ field: ImportField, label: z.string(), s2: z.boolean(), allowed: z.boolean() })),
  templates: z.array(z.object({ id: z.uuid(), name: z.string() })),
});

export const ConfirmMappingRequest = z.object({
  mapping: z
    .array(z.object({ index: z.number().int().nonnegative().max(500), field: ImportField.nullable() }))
    .max(500),
  dateFormat: ImportDateFormat.default("dmy"),
  s2SourceCodes: z.partialRecord(ImportS2Field, ImportS2SourceCode).default({}),
  templateId: z.uuid().optional(),
  saveAsTemplate: z.string().trim().min(1).max(100).optional(),
});

export const ImportRowIssue = z.object({
  column: z.number().int().nullable(),
  /** Header of the column as written in the file (lets the person find the cell). */
  columnHeader: z.string().nullable(),
  field: ImportField.optional(),
  code: z.string(),
  severity: z.enum(["error", "warning"]),
  messageVi: z.string(),
});

export const ImportRejectedField = z.object({
  column: z.number().int(),
  columnHeader: z.string().nullable(),
  field: ImportS2Field,
  reason: ImportRejectionCode,
  messageVi: z.string(),
});

export const ImportDuplicateCandidate = z.object({
  kind: z.enum(["existing", "in_file"]),
  studentId: z.uuid().optional(),
  studentCode: z.string().optional(),
  branchName: z.string().optional(),
  inScope: z.boolean(),
  rowNumber: z.number().int().optional(),
});

export const ImportRow = z.object({
  rowNumber: z.number().int(),
  status: ImportRowStatus,
  /** Cell texts by column index (the importer's own file; rejected S2 values are absent — FQ-3). */
  cells: z.record(z.string(), z.string()).nullable(),
  issues: z.array(ImportRowIssue),
  rejectedFields: z.array(ImportRejectedField),
  hasFormula: z.boolean(),
  duplicateCandidates: z.array(ImportDuplicateCandidate),
  decision: ImportDecision.nullable(),
  targetStudentId: z.uuid().nullable(),
  result: ImportRowResult.nullable(),
  appliedAt: z.string().nullable(),
});

export const ImportRowsQuery = z.object({
  status: ImportRowStatus.optional(),
  cursor: z.coerce.number().int().nonnegative().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const ImportRowPage = z.object({ items: z.array(ImportRow), nextCursor: z.string().nullable() });

export const EditRowRequest = z.object({
  values: z.record(z.string().regex(/^\d{1,3}$/), z.string().max(1000)),
});

export const RowDecisionRequest = z.object({
  decision: ImportDecision,
  targetStudentId: z.uuid().optional(),
});

export const ConfirmImportRequest = z.object({ version: z.number().int().positive() });

export const ImportResult = z.object({
  batchId: z.uuid(),
  status: ImportBatchStatus,
  counts: ImportCounts,
  /** Every rejected field position, to re-import after consent is recorded (FQ-3). No values. */
  rejectedFields: z.array(
    z.object({
      rowNumber: z.number().int(),
      column: z.number().int(),
      columnHeader: z.string().nullable(),
      field: ImportS2Field,
      reason: ImportRejectionCode,
    }),
  ),
  failedRows: z.array(z.object({ rowNumber: z.number().int(), messageVi: z.string() })),
  /** After undo: rows whose child could not be removed automatically, with reason codes (FR-063). */
  manualUndo: z.array(
    z.object({ rowNumber: z.number().int(), studentId: z.uuid().nullable(), reasons: z.array(z.string()) }),
  ),
  undoDeadline: z.string().nullable(),
  guidanceVi: z.array(z.string()),
});

export const ImportMappingTemplate = z.object({
  id: z.uuid(),
  name: z.string(),
  mapping: z.object({
    columns: z.array(z.object({ header: z.string(), field: ImportField.nullable() })),
    dateFormat: ImportDateFormat,
    s2SourceCodes: z.partialRecord(ImportS2Field, ImportS2SourceCode),
  }),
  createdByMe: z.boolean(),
});
export const ImportMappingTemplateList = z.object({ items: z.array(ImportMappingTemplate) });
export const CreateMappingTemplateRequest = z.object({
  name: z.string().trim().min(1).max(100),
  mapping: ImportMappingTemplate.shape.mapping,
});

/** 422 body of a refused upload (FR-055: code + Vietnamese message, never file name or content). */
export const ImportFileRejectedProblem = z.object({
  type: z.string(),
  title: z.string(),
  status: z.literal(422),
  code: z.literal("file_rejected"),
  /** `errors[0].message` carries the machine-readable failure code (ImportFailureCode); never the file content. */
  errors: z.array(z.object({ path: z.literal("file"), message: ImportFailureCode })).min(1),
});
