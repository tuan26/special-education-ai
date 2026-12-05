import { registerAuditRedaction } from "../audit/index.ts";

/**
 * Imports audit catalog (T034, R2-15, FR-076; contracts/api-v1.md §10). Allow-list: batch IDs, statuses and row
 * counts only — never file names, cell values, or the values of rejected fields (FQ-3).
 */
export const IMPORT_AUDIT_ACTIONS = [
  "import.batch_created",
  "import.mapping_confirmed",
  "import.row_edited",
  "import.file_replaced",
  "import.confirmed",
  "import.cancelled",
  "import.completed",
  "import.undone",
  "import.error_report_downloaded",
] as const;
export type ImportAuditAction = (typeof IMPORT_AUDIT_ACTIONS)[number];

export const IMPORT_AUDIT_FIELDS = [
  "status",
  "stage",
  "mode",
  "branchId",
  "rowCount",
  "validRows",
  "warningRows",
  "errorRows",
  "rowNumber",
  "sheetIndex",
  "fileId",
  "errorReportFileId",
] as const;

registerAuditRedaction("import_batch", IMPORT_AUDIT_FIELDS);
