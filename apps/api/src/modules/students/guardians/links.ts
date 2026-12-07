import type { Kysely, Transaction } from "kysely";
import type { DB } from "../../../db/types.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { AppError, NotFoundError, ValidationError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit, recordAuditDetached } from "../../audit/index.ts";
import { can, type Action, type TenantContext } from "../../authz/index.ts";
import { notifyUser } from "../../platform/index.ts";
import { assertCan, ConflictError, inStudentTx, InvalidTransitionError } from "../core/tx.ts";
import { verifyRelationshipInTx, type VerificationMethod } from "./verification.ts";

/**
 * Parent account links (T116, FR-026 → FR-030, D-27; data-model guardian_account_links).
 * pending → verified | rejected; pending | verified → revoked. Only a VERIFIED link of a verified, active relationship
 * gives the parent P0 for that child (app_student_levels); nothing is ever linked automatically because an e-mail,
 * phone or name matches (FR-027 — this service only acts on an explicit membership chosen by staff).
 * - create: owner / branch manager / admin staff (pending only); decide (verify/reject/revoke): owner / branch
 *   manager of the child's current branch, MFA (policy `guardian_link.decide`).
 * - The verifier is never the account holder (service check + trigger `guardian_link_guard` P0023).
 * - Verifying a link of an UNVERIFIED relationship verifies the relationship in the same transaction (FR-027a).
 * - Every change is audited (target = the child, branch at the time) and notifies the parent account in the app with a
 *   fixed text that carries no child data (FR-030, FR-072).
 */
type Deps = Pick<ServiceDeps, "db" | "clock">;
type Meta = { ip: string; requestId: string };
export type LinkStatus = "pending" | "verified" | "rejected" | "revoked";

export interface GuardianLinkView {
  id: string;
  relationshipId: string;
  membershipId: string;
  accountName: string;
  status: LinkStatus;
  verifiedAt?: string;
  revokeReasonCode?: string;
  createdAt: string;
}

export const SelfVerificationError = () =>
  new AppError(403, "self_verification", "Bạn không thể tự xác minh liên kết tài khoản của chính mình");

async function deny(
  db: Kysely<DB>,
  ctx: TenantContext,
  studentId: string | null,
  action: Action,
): Promise<never> {
  await recordAuditDetached(db, {
    organizationId: ctx.organizationId,
    actorType: "user",
    actorUserId: ctx.userId,
    action: "access.denied",
    targetType: "student",
    targetId: studentId,
    outcome: "denied",
    reason: action,
  }).catch(() => undefined);
  throw NotFoundError();
}

/** Database refusals of the link guard trigger → contract errors. */
function mapLinkDbError(err: unknown): unknown {
  const code = (err as { code?: string }).code;
  if (code === "P0023") return SelfVerificationError();
  if (code === "P0024")
    return new AppError(422, "role_required", "Tài khoản này chưa có vai trò Phụ huynh trong trung tâm");
  if (code === "P0022")
    return new AppError(
      409,
      "relationship_not_verified",
      "Quan hệ giám hộ chưa được xác minh hoặc không còn hiệu lực",
    );
  return err;
}

async function withLinkErrors<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw mapLinkDbError(err);
  }
}

interface RelationshipRow {
  id: string;
  student_id: string;
  status: string;
  verification_status: string;
  current_branch_id: string;
  enrollment_status: string;
}

/** The relationship (visible at S1 under RLS) and its child, or null. */
async function loadRelationship(trx: Transaction<DB>, ctx: TenantContext, rid: string) {
  return (await trx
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
    .where("r.id", "=", rid)
    .where("r.organization_id", "=", ctx.organizationId)
    .executeTakeFirst()) as RelationshipRow | undefined;
}

interface LinkRow extends RelationshipRow {
  link_id: string;
  link_status: string;
  membership_id: string;
  member_user_id: string;
}

async function loadLink(trx: Transaction<DB>, ctx: TenantContext, lid: string) {
  return (await trx
    .selectFrom("guardian_account_links as l")
    .innerJoin("guardian_relationships as r", "r.id", "l.relationship_id")
    .innerJoin("students as s", "s.id", "r.student_id")
    .innerJoin("memberships as m", "m.id", "l.membership_id")
    .select([
      "l.id as link_id",
      "l.status as link_status",
      "l.membership_id",
      "m.user_id as member_user_id",
      "r.id",
      "r.student_id",
      "r.status",
      "r.verification_status",
      "s.current_branch_id",
      "s.enrollment_status",
    ])
    .where("l.id", "=", lid)
    .where("l.organization_id", "=", ctx.organizationId)
    .executeTakeFirst()) as LinkRow | undefined;
}

export async function loadLinkView(trx: Transaction<DB>, lid: string): Promise<GuardianLinkView> {
  const l = await trx
    .selectFrom("guardian_account_links as l")
    .innerJoin("memberships as m", "m.id", "l.membership_id")
    .innerJoin("users as u", "u.id", "m.user_id")
    .select([
      "l.id",
      "l.relationship_id",
      "l.membership_id",
      "l.status",
      "l.verified_at",
      "l.revoke_reason_code",
      "l.created_at",
      "u.display_name",
    ])
    .where("l.id", "=", lid)
    .executeTakeFirstOrThrow();
  return {
    id: l.id,
    relationshipId: l.relationship_id,
    membershipId: l.membership_id,
    accountName: l.display_name,
    status: l.status as LinkStatus,
    ...(l.verified_at ? { verifiedAt: new Date(l.verified_at).toISOString() } : {}),
    ...(l.revoke_reason_code ? { revokeReasonCode: l.revoke_reason_code } : {}),
    createdAt: new Date(l.created_at).toISOString(),
  };
}

/** Audit of a link event: target = the child, branch = its branch now; only IDs and statuses (FR-076). */
export async function auditLink(
  trx: Transaction<DB>,
  ctx: Pick<TenantContext, "organizationId" | "userId">,
  meta: Meta | null,
  e: {
    action:
      "guardian.link.created" | "guardian.link.verified" | "guardian.link.rejected" | "guardian.link.revoked";
    studentId: string;
    branchId: string;
    linkId: string;
    relationshipId: string;
    before?: string;
    after: string;
    reason?: string;
  },
): Promise<void> {
  await recordAudit(trx, {
    organizationId: ctx.organizationId,
    branchId: e.branchId,
    actorType: "user",
    actorUserId: ctx.userId,
    action: e.action,
    targetType: "student",
    targetId: e.studentId,
    outcome: "success",
    ...(e.before ? { before: { linkId: e.linkId, relationshipId: e.relationshipId, status: e.before } } : {}),
    after: { linkId: e.linkId, relationshipId: e.relationshipId, status: e.after },
    reason: e.reason ?? null,
    ipAddress: meta?.ip ?? null,
    requestId: meta?.requestId ?? null,
  });
}

/** In-app notification to the parent account (fixed template, no child data — FR-030, FR-072). */
export async function notifyLinkHolder(
  trx: Transaction<DB>,
  ctx: Pick<TenantContext, "organizationId">,
  userId: string,
  linkId: string,
): Promise<void> {
  await notifyUser(trx, ctx, {
    userId,
    kind: "guardian_link.status_changed",
    refType: "guardian_link",
    refId: linkId,
  });
}

function assertBranch(ctx: TenantContext, action: Action, branchId: string): boolean {
  return can(ctx, action, { branchId }).allowed;
}

/** GET /guardian-relationships/{rid}/linkable-parents: active members holding a parent role covering the child's branch. */
export async function listLinkableParents(deps: Deps, ctx: TenantContext, rid: string) {
  assertCan(ctx, "guardian_link.create");
  const out = await inStudentTx(deps, ctx, async (trx) => {
    const rel = await loadRelationship(trx, ctx, rid);
    if (!rel || !assertBranch(ctx, "guardian_link.create", rel.current_branch_id)) return null;
    const rows = await trx
      .selectFrom("memberships as m")
      .innerJoin("users as u", "u.id", "m.user_id")
      .select(["m.id", "u.display_name"])
      .where("m.organization_id", "=", ctx.organizationId)
      .where("m.status", "=", "active")
      .where(({ exists, selectFrom }) =>
        exists(
          selectFrom("role_assignments as ra")
            .select("ra.id")
            .whereRef("ra.membership_id", "=", "m.id")
            .where("ra.role", "=", "parent")
            .where("ra.revoked_at", "is", null)
            .where((eb) =>
              eb.or([eb("ra.branch_id", "is", null), eb("ra.branch_id", "=", rel.current_branch_id)]),
            ),
        ),
      )
      .orderBy("u.display_name")
      .limit(200)
      .execute();
    return { items: rows.map((r) => ({ membershipId: r.id, displayName: r.display_name })) };
  });
  return out ?? deny(deps.db, ctx, null, "guardian_link.create");
}

/** POST /guardian-relationships/{rid}/account-links → 201 pending (FR-026). */
export async function createAccountLink(
  deps: Deps,
  ctx: TenantContext,
  rid: string,
  input: { membershipId: string },
  meta: Meta,
): Promise<GuardianLinkView> {
  assertCan(ctx, "guardian_link.create");
  let deniedStudent: string | null | undefined;
  const out = await inStudentTx(deps, ctx, async (trx) => {
    const rel = await loadRelationship(trx, ctx, rid);
    if (!rel) {
      deniedStudent = null;
      return null;
    }
    if (!assertBranch(ctx, "guardian_link.create", rel.current_branch_id)) {
      deniedStudent = rel.student_id;
      return null;
    }
    if (rel.enrollment_status === "merged" || rel.enrollment_status === "withdrawn")
      throw InvalidTransitionError("Hồ sơ chỉ đọc");
    if (rel.status !== "active") throw InvalidTransitionError("Quan hệ giám hộ không ở trạng thái Hiệu lực");
    // The chosen account must be an active member of THIS organization holding the parent role (FR-026).
    const member = await trx
      .selectFrom("memberships as m")
      .select(["m.id", "m.user_id"])
      .where("m.id", "=", input.membershipId)
      .where("m.organization_id", "=", ctx.organizationId)
      .where("m.status", "=", "active")
      .where(({ exists, selectFrom }) =>
        exists(
          selectFrom("role_assignments as ra")
            .select("ra.id")
            .whereRef("ra.membership_id", "=", "m.id")
            .where("ra.role", "=", "parent")
            .where("ra.revoked_at", "is", null),
        ),
      )
      .executeTakeFirst();
    if (!member)
      throw new AppError(422, "role_required", "Tài khoản này chưa có vai trò Phụ huynh trong trung tâm", [
        { path: "membershipId", message: "Chọn tài khoản có vai trò Phụ huynh" },
      ]);
    const open = await trx
      .selectFrom("guardian_account_links")
      .select("id")
      .where("relationship_id", "=", rid)
      .where("membership_id", "=", member.id)
      .where("status", "in", ["pending", "verified"])
      .executeTakeFirst();
    if (open) throw ConflictError("Tài khoản này đã được liên kết với người giám hộ");
    const id = newId();
    await trx
      .insertInto("guardian_account_links")
      .values({
        id,
        organization_id: ctx.organizationId,
        relationship_id: rid,
        membership_id: member.id,
        status: "pending",
        created_by: ctx.userId,
      })
      .execute();
    await auditLink(trx, ctx, meta, {
      action: "guardian.link.created",
      studentId: rel.student_id,
      branchId: rel.current_branch_id,
      linkId: id,
      relationshipId: rid,
      after: "pending",
    });
    await notifyLinkHolder(trx, ctx, member.user_id, id);
    return loadLinkView(trx, id);
  });
  return out ?? deny(deps.db, ctx, deniedStudent ?? null, "guardian_link.create");
}

/** Loads a link for a decision (owner / branch manager of the child's branch); null = deny as 404. */
async function linkForDecision(trx: Transaction<DB>, ctx: TenantContext, lid: string) {
  const l = await loadLink(trx, ctx, lid);
  if (!l) return { link: null, studentId: null };
  if (!assertBranch(ctx, "guardian_link.decide", l.current_branch_id))
    return { link: null, studentId: l.student_id };
  return { link: l, studentId: l.student_id };
}

/** POST /guardian-account-links/{lid}/verify (FR-027, FR-027a). */
export async function verifyAccountLink(
  deps: Deps,
  ctx: TenantContext,
  lid: string,
  input: { method?: VerificationMethod; evidenceTypes: readonly string[]; note?: string | undefined },
  meta: Meta,
): Promise<GuardianLinkView> {
  assertCan(ctx, "guardian_link.decide");
  let deniedStudent: string | null = null;
  let selfAttempt: { studentId: string; branchId: string } | null = null;
  const out = await withLinkErrors(() =>
    inStudentTx(deps, ctx, async (trx) => {
      const { link: l, studentId } = await linkForDecision(trx, ctx, lid);
      if (!l) {
        deniedStudent = studentId;
        return null;
      }
      if (l.member_user_id === ctx.userId) {
        selfAttempt = { studentId: l.student_id, branchId: l.current_branch_id };
        return null;
      }
      if (l.link_status !== "pending")
        throw InvalidTransitionError("Liên kết không ở trạng thái Chờ xác minh");
      if (l.enrollment_status === "merged" || l.enrollment_status === "withdrawn")
        throw InvalidTransitionError("Hồ sơ chỉ đọc");
      if (l.status !== "active") throw InvalidTransitionError("Quan hệ giám hộ không ở trạng thái Hiệu lực");
      const method = input.method ?? "V1_IN_PERSON_ORIGINALS";
      // FR-027a: relationship verification and account confirmation can be done in the same operation.
      if (l.verification_status !== "verified")
        await verifyRelationshipInTx(trx, null, ctx, meta, l.id, l.student_id, {
          method,
          evidenceTypes: input.evidenceTypes,
          ...(input.note !== undefined ? { note: input.note } : {}),
        });
      const evidence = [...new Set(input.evidenceTypes)];
      const note = input.note?.trim() ? input.note.trim() : null;
      if (note && note.length > 300)
        throw ValidationError([{ path: "note", message: "Ghi chú tối đa 300 ký tự" }]);
      const res = await trx
        .updateTable("guardian_account_links")
        .set((eb) => ({
          status: "verified",
          verified_by: ctx.userId,
          verified_at: deps.clock.now(),
          verification_method: method,
          evidence_types: evidence,
          decision_note: note,
          version: eb("version", "+", 1),
        }))
        .where("id", "=", lid)
        .where("status", "=", "pending")
        .executeTakeFirst();
      if (Number(res.numUpdatedRows) !== 1) throw ConflictError("Liên kết vừa được thay đổi");
      await auditLink(trx, ctx, meta, {
        action: "guardian.link.verified",
        studentId: l.student_id,
        branchId: l.current_branch_id,
        linkId: lid,
        relationshipId: l.id,
        before: "pending",
        after: "verified",
      });
      await notifyLinkHolder(trx, ctx, l.member_user_id, lid);
      return loadLinkView(trx, lid);
    }),
  );
  if (selfAttempt) {
    const s = selfAttempt as { studentId: string; branchId: string };
    await recordAuditDetached(deps.db, {
      organizationId: ctx.organizationId,
      branchId: s.branchId,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "guardian.link.verified",
      targetType: "student",
      targetId: s.studentId,
      outcome: "denied",
      reason: "self_verification",
      after: { linkId: lid },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    }).catch(() => undefined);
    throw SelfVerificationError();
  }
  return out ?? deny(deps.db, ctx, deniedStudent, "guardian_link.decide");
}

/** POST /guardian-account-links/{lid}/reject: pending → rejected (the reason code goes to the audit trail). */
export async function rejectAccountLink(
  deps: Deps,
  ctx: TenantContext,
  lid: string,
  input: { reasonCode: string; note?: string | undefined },
  meta: Meta,
): Promise<GuardianLinkView> {
  assertCan(ctx, "guardian_link.decide");
  let deniedStudent: string | null = null;
  const out = await inStudentTx(deps, ctx, async (trx) => {
    const { link: l, studentId } = await linkForDecision(trx, ctx, lid);
    if (!l) {
      deniedStudent = studentId;
      return null;
    }
    if (l.link_status !== "pending") throw InvalidTransitionError("Liên kết không ở trạng thái Chờ xác minh");
    const res = await trx
      .updateTable("guardian_account_links")
      .set((eb) => ({
        status: "rejected",
        decision_note: input.note?.trim() || null,
        version: eb("version", "+", 1),
      }))
      .where("id", "=", lid)
      .where("status", "=", "pending")
      .executeTakeFirst();
    if (Number(res.numUpdatedRows) !== 1) throw ConflictError("Liên kết vừa được thay đổi");
    await auditLink(trx, ctx, meta, {
      action: "guardian.link.rejected",
      studentId: l.student_id,
      branchId: l.current_branch_id,
      linkId: lid,
      relationshipId: l.id,
      before: "pending",
      after: "rejected",
      reason: input.reasonCode,
    });
    await notifyLinkHolder(trx, ctx, l.member_user_id, lid);
    return loadLinkView(trx, lid);
  });
  return out ?? deny(deps.db, ctx, deniedStudent, "guardian_link.decide");
}

/** POST /guardian-account-links/{lid}/revoke: pending | verified → revoked; effective at the parent's next request. */
export async function revokeAccountLink(
  deps: Deps,
  ctx: TenantContext,
  lid: string,
  input: { reasonCode: "guardian_request" | "account_deactivated" | "manual"; note?: string | undefined },
  meta: Meta,
): Promise<GuardianLinkView> {
  assertCan(ctx, "guardian_link.decide");
  let deniedStudent: string | null = null;
  const out = await inStudentTx(deps, ctx, async (trx) => {
    const { link: l, studentId } = await linkForDecision(trx, ctx, lid);
    if (!l) {
      deniedStudent = studentId;
      return null;
    }
    if (l.link_status !== "pending" && l.link_status !== "verified")
      throw InvalidTransitionError("Liên kết đã kết thúc");
    const res = await trx
      .updateTable("guardian_account_links")
      .set((eb) => ({
        status: "revoked",
        revoked_at: deps.clock.now(),
        revoked_by: ctx.userId,
        revoke_reason_code: input.reasonCode,
        decision_note: input.note?.trim() || null,
        version: eb("version", "+", 1),
      }))
      .where("id", "=", lid)
      .where("status", "in", ["pending", "verified"])
      .executeTakeFirst();
    if (Number(res.numUpdatedRows) !== 1) throw ConflictError("Liên kết vừa được thay đổi");
    await auditLink(trx, ctx, meta, {
      action: "guardian.link.revoked",
      studentId: l.student_id,
      branchId: l.current_branch_id,
      linkId: lid,
      relationshipId: l.id,
      before: l.link_status,
      after: "revoked",
      reason: input.reasonCode,
    });
    await notifyLinkHolder(trx, ctx, l.member_user_id, lid);
    return loadLinkView(trx, lid);
  });
  return out ?? deny(deps.db, ctx, deniedStudent, "guardian_link.decide");
}

/**
 * Route guard: the relationship / link must be visible to the caller (RLS S1) and in the action's branch scope before
 * the body is even parsed, so a foreign or out-of-scope id is a 404 (+ audit) whatever the body.
 */
export async function assertRelationshipReachable(
  deps: Deps,
  ctx: TenantContext,
  rid: string,
  action: Action,
): Promise<void> {
  assertCan(ctx, action);
  const r = await inStudentTx(deps, ctx, (trx) => loadRelationship(trx, ctx, rid));
  if (!r) return deny(deps.db, ctx, null, action);
  if (!assertBranch(ctx, action, r.current_branch_id)) return deny(deps.db, ctx, r.student_id, action);
}

export async function assertLinkReachable(deps: Deps, ctx: TenantContext, lid: string): Promise<void> {
  assertCan(ctx, "guardian_link.decide");
  const l = await inStudentTx(deps, ctx, (trx) => loadLink(trx, ctx, lid));
  if (!l) return deny(deps.db, ctx, null, "guardian_link.decide");
  if (!assertBranch(ctx, "guardian_link.decide", l.current_branch_id))
    return deny(deps.db, ctx, l.student_id, "guardian_link.decide");
}
