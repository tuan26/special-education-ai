import { z } from "zod";

/**
 * RFC 9457 problem details returned by every error response (contracts/api-v1.md). Extension members (e.g.
 * `candidates` of 409 possible_duplicate, 002) are kept, so clients can read them.
 */
export const ProblemDetail = z.looseObject({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.string(),
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
});
export type ProblemDetail = z.infer<typeof ProblemDetail>;

/** Stable machine-readable error codes (contracts/api-v1.md §Quy ước chung). */
export const ErrorCode = z.enum([
  "validation_failed",
  "unauthenticated",
  "access_token_expired",
  "not_found",
  "mfa_required",
  "reauth_required",
  "module_disabled",
  "tenant_context_required",
  "tenant_context_mismatch",
  "conflict",
  "last_owner",
  "rate_limited",
  "csrf_failed",
  "recovery_not_eligible",
  "recovery_setup_required",
  "internal_error",
  // 002 (T036, contracts/api-v1.md): consent gate refusal, real-data lock, file not yet scanned clean.
  "consent_required",
  "real_data_locked",
  "file_not_ready",
  // 002 US1/US2 (T052, T064): duplicate warning, optimistic lock, status rules, assignment rules.
  "possible_duplicate",
  "version_conflict",
  "invalid_transition",
  "guardian_required",
  "role_required",
  "lead_exists",
  // 002 US3 (T080, Lane B): consent from an unverified relationship, locked verification method (FR-016, FR-027b).
  "relationship_not_verified",
  "method_locked",
  // 002 US7 (T135, Lane D): refused import file, one running import per branch, undo window passed.
  "file_rejected",
  "branch_locked",
  "undo_expired",
  // 002 US4/US5 (Lane C, T095/T110): second-person verification, faithful-text confirmation, source changed while
  // editing (FQ-7), source not verified, document is the basis of a record in effect (FR-053).
  "second_verifier_required",
  "confirmation_required",
  "source_changed",
  "source_not_verified",
  "document_in_use",
  // 002 US1 (Lane A2, D-35): delete-mistaken refused because the child already has data (FR-064).
  "has_dependent_data",
  // 002 US6 (Lane E): the account holder cannot verify their own parent link (FR-027).
  "self_verification",
  // 002 Phase 15 (Lane J): duplicate branch code (FR-078a, D-38); export no longer covered by the requester's current
  // permission/scope (FR-065a, D-39).
  "branch_code_taken",
  "export_scope_changed",
  // 002 T195 (Lane I, D-40): merge without a preview / data changed (or preview expired) since the preview.
  "merge_preview_required",
  "merge_preview_stale",
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

export const Uuid = z.uuid();

export const CursorPage = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), nextCursor: z.string().nullable() });

export const OrgRole = z.enum(["owner", "branch_manager", "specialist", "teacher", "parent", "admin_staff"]);
export type OrgRole = z.infer<typeof OrgRole>;
