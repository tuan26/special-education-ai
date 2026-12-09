import { z } from "zod";

/**
 * US11 (Lane E, T153–T156) — 002 exports through the 001 `/exports` frame (contracts/api-v1.md §9, FR-065 → FR-068).
 * Lists never contain S3; the full bundle of one child contains S3 only with an open "mở có lý do" session whose
 * reason is `full_export` (reason 5).
 */
export const StudentExportKey = z.enum([
  "students.list",
  "students.guardians",
  "students.enrollments",
  "students.assignments",
  "students.consents",
  "students.profile",
  "students.pseudonymized",
]);
export const ExportRequest = z
  .object({
    exportKey: z.enum(["org_admin", "audit_events", ...StudentExportKey.options]),
    format: z.enum(["csv", "xlsx"]),
    /** Student list exports only: narrows to one branch inside the caller's scope (contracts api-v1 §9). */
    branchId: z.uuid().optional(),
  })
  .strict()
  .refine((r) => r.branchId === undefined || r.exportKey.startsWith("students."), {
    path: ["branchId"],
    message: "Chỉ dữ liệu xuất về trẻ mới lọc được theo chi nhánh",
  });
export const ExportCreated = z.object({ id: z.uuid(), status: z.literal("queued") });

export const FullExportReasonCode = z.enum([
  "guardian_access_request",
  "school_transfer",
  "other_legal_basis",
]);
export const FullExportRequest = z
  .object({ reasonCode: FullExportReasonCode, dataRequestId: z.uuid().optional() })
  .strict();
export const FullExportCreated = z.object({
  id: z.uuid(),
  status: z.literal("queued"),
  /** True when an open sensitive-access session with reason `full_export` lets the bundle carry S3 content. */
  includesS3: z.boolean(),
});

export const ExportListItem = z.object({
  id: z.uuid(),
  exportKey: z.string(),
  format: z.string(),
  status: z.string(),
  /** 002 T193 (additive): reason of a failed export, e.g. `export_scope_changed` (FR-065a); null otherwise. */
  errorCode: z.string().nullable().optional(),
  createdAt: z.string(),
  expiresAt: z.string().nullable(),
});
export const ExportListResponse = z.object({ items: z.array(ExportListItem) });
