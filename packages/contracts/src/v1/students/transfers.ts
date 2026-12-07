import { z } from "zod";

/**
 * Lifecycle maintenance (US1, founder D-35) and branch transfers (US10, FR-078 → FR-080, founder D-36).
 * contracts/api-v1.md §1 (merge / delete-mistaken) and §7 (transfers). Reasons are CODES: free text could carry
 * personal content and these actions are audited without content (D-35).
 */
const DateOnly = z.iso.date();

/** POST /students/{id}/merge 🔐Ⓜ — the path child is merged INTO `mergeIntoId` (the kept profile). */
export const MergeReasonCode = z.enum(["duplicate_profile", "duplicate_import", "other"]);
export const MergeStudentRequest = z.object({ mergeIntoId: z.uuid(), reason: MergeReasonCode }).strict();
/** Counts of moved rows per kind (no IDs, no content). */
export const MergeStudentResponse = z.object({
  mergedId: z.uuid(),
  mergedIntoId: z.uuid(),
  moved: z.record(z.string(), z.number().int().min(0)),
});

/** DELETE /students/{id} 🔐Ⓜ — FR-064: a profile created by mistake (≤ 7 days, no dependent data). */
export const DeleteReasonCode = z.enum(["created_by_mistake", "duplicate_entry", "test_entry"]);
export const DeleteStudentRequest = z.object({ reason: DeleteReasonCode }).strict();
/** 409 has_dependent_data: which kinds of data block the deletion (codes only). */
export const DependentDataCode = z.enum([
  "consent",
  "assessment",
  "document",
  "profile_item",
  "data_request",
  "transfer",
  "parent_link",
  "linked_record",
]);

// ---- Branch transfers (US10) ------------------------------------------------------------------------------------

export const TransferReasonCode = z.enum([
  "family_moved",
  "closer_to_home",
  "schedule",
  "branch_closing",
  "other",
]);
export const TransferStatus = z.enum(["pending", "accepted", "rejected", "expired", "cancelled", "applied"]);

/** POST /students/{id}/transfers — 201 pending, or applied/accepted directly (owner, manager of both branches). */
export const CreateTransferRequest = z
  .object({
    toBranchId: z.uuid(),
    effectiveOn: DateOnly,
    reasonCode: TransferReasonCode,
    reasonNote: z.string().trim().min(1).max(300).optional(),
    keepAssignmentIds: z.array(z.uuid()).max(20).optional(),
  })
  .strict();

/** POST /branch-transfers/{tid}/accept — the destination may keep some assignments of the source branch. */
export const DecideTransferRequest = z
  .object({ keepAssignmentIds: z.array(z.uuid()).max(20).optional() })
  .strict();

export const BranchTransfer = z.object({
  id: z.uuid(),
  studentId: z.uuid(),
  /** S0 of the child, shown to the deciding destination manager (FR-079). */
  studentCode: z.string().optional(),
  studentName: z.string().optional(),
  /** FR-069 "GIẢ LẬP" label, with the name. */
  studentIsSynthetic: z.boolean().optional(),
  fromBranchId: z.uuid(),
  fromBranchName: z.string(),
  toBranchId: z.uuid(),
  toBranchName: z.string(),
  effectiveOn: DateOnly,
  reasonCode: z.string(),
  reasonNote: z.string().optional(),
  status: TransferStatus,
  requestedByName: z.string().optional(),
  decidedByName: z.string().optional(),
  decidedAt: z.iso.datetime().optional(),
  expiresAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
  keptAssignmentIds: z.array(z.uuid()),
  /** FR-079: linked parent accounts without a parent role at the destination (reminder after applying). */
  parentRoleReminder: z.number().int().min(0).optional(),
  /** What the caller may do now. */
  canDecide: z.boolean(),
  canCancel: z.boolean(),
});
export const BranchTransferList = z.object({ items: z.array(BranchTransfer) });
export const BranchTransferListQuery = z.object({ status: TransferStatus.optional() }).strict();

/**
 * GET /branches?purpose=transfer_target (D-36): active branches of the organization, identifier + name only.
 * D-36 also names a branch "code", but `branches` (001 data-model §2.2) has no code column: `code` stays absent until
 * the founder decides whether to add one (open question in implementation-status.md).
 */
export const TransferTargetBranch = z.object({ id: z.uuid(), code: z.string().optional(), name: z.string() });
export const TransferTargetBranchList = z.array(TransferTargetBranch);
