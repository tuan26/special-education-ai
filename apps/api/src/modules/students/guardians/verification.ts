import type { Kysely } from "kysely";
import type { DB } from "../../../db/types.ts";
import { AppError, NotFoundError } from "../../../shared/errors.ts";
import { recordAudit, recordAuditDetached } from "../../audit/index.ts";
import { can, type TenantContext } from "../../authz/index.ts";
import { assertCan, ConflictError, InvalidTransitionError } from "../core/tx.ts";

/**
 * V1 relationship verification (T074, FR-027, FR-027a, FR-027b; data-model guardian_relationships.verification_*).
 * - Who: owner, or the branch manager of the child's current branch (`guardian.verify_relationship`, MFA required);
 *   admin staff never verifies. The relationship must be visible at S1 (RLS) and `active`.
 * - Method: only V1 "in person, originals checked". V2 and bulk verification are locked at platform level
 *   (`org_data_controls.guardian_v2_enabled` / `.bulk_verification_enabled`, missing row = locked) → 422 method_locked.
 * - Evidence: evidence TYPE codes only (birth certificate, guardianship decision, guardian ID document, other) — never
 *   a document number or a copy. Note ≤ 300 characters.
 * Runs inside the caller's transaction (FR-016a: the intake flow verifies and records consent in ONE transaction).
 */
export const EVIDENCE_TYPES = [
  "birth_certificate",
  "guardianship_decision",
  "guardian_id_document",
  "other",
] as const;
export type VerificationMethod = "V1_IN_PERSON_ORIGINALS" | "V2_PRIOR_ENROLLMENT_RECORDS";

export interface VerificationInput {
  method: VerificationMethod;
  evidenceTypes: readonly string[];
  note?: string | undefined;
}

export interface VerificationControls {
  guardianV2Enabled: boolean;
  bulkVerificationEnabled: boolean;
}

export const MethodLockedError = () =>
  new AppError(422, "method_locked", "Phương thức xác minh này chưa được phê duyệt và đang bị khóa", [
    { path: "method", message: "locked" },
  ]);

/** Pure rule (FR-027b): V2 needs `guardian_v2_enabled`; more than one relationship at once needs bulk enabled. */
export function assertVerificationAllowed(
  controls: VerificationControls,
  method: VerificationMethod,
  relationshipCount: number,
): void {
  if (method !== "V1_IN_PERSON_ORIGINALS" && !(method === "V2_PRIOR_ENROLLMENT_RECORDS" && controls.guardianV2Enabled))
    throw MethodLockedError();
  if (relationshipCount !== 1 && !controls.bulkVerificationEnabled) throw MethodLockedError();
}

function validateEvidence(input: VerificationInput): { evidence: string[]; note: string | null } {
  const evidence = [...new Set(input.evidenceTypes)];
  if (evidence.length === 0 || evidence.some((e) => !(EVIDENCE_TYPES as readonly string[]).includes(e)))
    throw new AppError(422, "validation_failed", "Loại giấy tờ đối chiếu không hợp lệ", [
      { path: "evidenceTypes", message: "Chọn ít nhất một loại giấy tờ trong danh mục" },
    ]);
  const note = input.note?.trim() ? input.note.trim() : null;
  if (note && note.length > 300)
    throw new AppError(422, "validation_failed", "Ghi chú quá dài", [{ path: "note", message: "≤ 300 ký tự" }]);
  return { evidence, note };
}

async function deny(db: Kysely<DB> | null, ctx: TenantContext, studentId: string | null): Promise<never> {
  if (db) await recordAuditDetached(db, {
    organizationId: ctx.organizationId,
    actorType: "user",
    actorUserId: ctx.userId,
    action: "access.denied",
    targetType: "student",
    targetId: studentId,
    outcome: "denied",
    reason: "guardian.verify_relationship",
    requestId: ctx.requestId,
  }).catch(() => undefined);
  throw NotFoundError();
}

/**
 * Verifies one relationship inside `trx` (already in the caller's DB context). `studentId` (when given) must be the
 * relationship's child. `auditDb` writes the denial audit outside the transaction (it would roll back otherwise);
 * null = the caller audits the 404 itself (the consent routes do, through the ConsentSubjectDirectory port).
 */
export async function verifyRelationshipInTx(
  trx: Kysely<DB>,
  auditDb: Kysely<DB> | null,
  ctx: TenantContext,
  meta: { ip: string; requestId: string },
  relationshipId: string,
  studentId: string | null,
  input: VerificationInput,
): Promise<{ studentId: string; branchId: string; verifiedAt: Date }> {
  assertCan(ctx, "guardian.verify_relationship");
  const rel = await trx
    .selectFrom("guardian_relationships as r")
    .innerJoin("students as s", "s.id", "r.student_id")
    .select([
      "r.id",
      "r.student_id",
      "r.status",
      "r.verification_status",
      "s.current_branch_id",
      "s.enrollment_status",
    ])
    .where("r.id", "=", relationshipId)
    .where("r.organization_id", "=", ctx.organizationId)
    .executeTakeFirst();
  if (!rel || (studentId !== null && rel.student_id !== studentId)) return deny(auditDb, ctx, studentId);
  // B grant: the child's CURRENT branch must be in the active role's scope (RLS S1 says the same; both must agree).
  if (!can(ctx, "guardian.verify_relationship", { branchId: rel.current_branch_id }).allowed)
    return deny(auditDb, ctx, rel.student_id);
  if (rel.enrollment_status === "merged") throw InvalidTransitionError("Hồ sơ chỉ đọc");
  if (rel.status !== "active") throw InvalidTransitionError("Quan hệ giám hộ không ở trạng thái Hiệu lực");
  if (rel.verification_status === "verified") throw ConflictError("Quan hệ giám hộ đã được xác minh");

  const controls = await trx
    .selectFrom("org_data_controls")
    .select(["guardian_v2_enabled", "bulk_verification_enabled"])
    .where("organization_id", "=", ctx.organizationId)
    .executeTakeFirst();
  assertVerificationAllowed(
    {
      guardianV2Enabled: controls?.guardian_v2_enabled === true,
      bulkVerificationEnabled: controls?.bulk_verification_enabled === true,
    },
    input.method,
    1,
  );
  const { evidence, note } = validateEvidence(input);

  const verifiedAt = new Date();
  const updated = await trx
    .updateTable("guardian_relationships")
    .set((eb) => ({
      verification_status: "verified",
      verified_by: ctx.userId,
      verified_at: verifiedAt,
      verification_method: input.method,
      evidence_types: evidence,
      verification_note: note,
      version: eb("version", "+", 1),
    }))
    .where("id", "=", relationshipId)
    .where("verification_status", "=", "unverified")
    .executeTakeFirst();
  if (Number(updated.numUpdatedRows) !== 1) throw ConflictError("Quan hệ giám hộ vừa được thay đổi");
  await recordAudit(trx, {
    organizationId: ctx.organizationId,
    branchId: rel.current_branch_id,
    actorType: "user",
    actorUserId: ctx.userId,
    action: "guardian.relationship.verified",
    targetType: "student",
    targetId: rel.student_id,
    outcome: "success",
    before: { relationshipId, verificationStatus: "unverified" },
    after: { relationshipId, verificationStatus: "verified", verificationMethod: input.method },
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
  return { studentId: rel.student_id, branchId: rel.current_branch_id, verifiedAt };
}
