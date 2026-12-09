import type { SensitiveAccessSession } from "@sea/contracts";
import { type Transaction, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { NotFoundError, ValidationError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit, recordAuditDetached } from "../../audit/index.ts";
import { can, type TenantContext } from "../../authz/index.ts";
import { assertCan, inStudentTx } from "../core/tx.ts";
import { assertStudentLevel } from "./assert.ts";

/**
 * Access with reason (T092, FR-033a, FR-033b; founder FQ-2: "a reason never creates permission").
 * Opening needs ALL of: the role-level grant (`sensitive_access.open`: owner, branch manager, specialist), the child in
 * the caller's scope with S3M (assertStudentLevel), and — for a specialist — an effective CONSULTING assignment to
 * THAT child; plus a reason from the fixed list, a note (10–200), the data request for reason 2, a 30-minute window
 * set by the database clock, and an audit event. Anything else is a 404 + `access.denied`, exactly like a child out of
 * scope, and the database refuses the INSERT independently (policy `sensitive_access_sessions.child_insert`).
 * One open session per user: opening another child ends the previous one. A session gives S3 only while the base
 * grant still holds (app_student_levels re-checks role, scope and assignment on every query).
 */
type Deps = Pick<ServiceDeps, "db" | "clock">;
type Meta = { ip: string; requestId: string };
export type ReasonCode =
  "verify_record" | "data_request" | "complaint_or_safety" | "coordination_no_specialist" | "full_export";

const toSession = (r: {
  id: string;
  student_id: string;
  reason_code: string;
  started_at: Date;
  expires_at: Date;
}): SensitiveAccessSession => ({
  sessionId: r.id,
  studentId: r.student_id,
  reasonCode: r.reason_code as ReasonCode,
  startedAt: new Date(r.started_at).toISOString(),
  expiresAt: new Date(r.expires_at).toISOString(),
});

/** The caller's valid (open, not expired) session for one child, if any — in the caller's transaction. */
export async function currentSessionFor(
  trx: Transaction<DB>,
  ctx: TenantContext,
  studentId?: string,
): Promise<SensitiveAccessSession | null> {
  let q = trx
    .selectFrom("sensitive_access_sessions")
    .select(["id", "student_id", "reason_code", "started_at", "expires_at"])
    .where("user_id", "=", ctx.userId)
    .where("active_role", "=", ctx.activeRole)
    .where("ended_at", "is", null)
    .where(sql<boolean>`now() < expires_at`);
  if (studentId) q = q.where("student_id", "=", studentId);
  const r = await q.executeTakeFirst();
  return r ? toSession(r) : null;
}

async function denied(deps: Deps, ctx: TenantContext, studentId: string, reason: string): Promise<never> {
  await recordAuditDetached(deps.db, {
    organizationId: ctx.organizationId,
    actorType: "user",
    actorUserId: ctx.userId,
    action: "access.denied",
    targetType: "student",
    targetId: studentId,
    outcome: "denied",
    reason,
    requestId: ctx.requestId,
  }).catch(() => undefined);
  throw Object.assign(NotFoundError(), { audited: true });
}

async function endOpenSessions(
  trx: Transaction<DB>,
  ctx: TenantContext,
  keepStudent: string | null,
): Promise<{ id: string; student_id: string }[]> {
  const open = await trx
    .selectFrom("sensitive_access_sessions")
    .select(["id", "student_id", "expires_at"])
    .where("user_id", "=", ctx.userId)
    .where("ended_at", "is", null)
    .execute();
  for (const s of open)
    await trx
      .updateTable("sensitive_access_sessions")
      .set({
        ended_at: sql`least(now(), expires_at)` as never,
        // FR-086a: "expired" is decided by the database clock, like the window itself (RLS / app_student_levels).
        end_reason: sql`case when expires_at <= now() then 'expired'
          when ${keepStudent}::uuid is not null and student_id <> ${keepStudent}::uuid then 'switched_student'
          else 'left' end` as never,
      })
      .where("id", "=", s.id)
      .where("user_id", "=", ctx.userId)
      .execute();
  return open;
}

export async function openSensitiveAccess(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
  input: { reasonCode: ReasonCode; note: string; dataRequestId?: string | undefined },
  meta: Meta,
): Promise<SensitiveAccessSession> {
  if (!can(ctx, "sensitive_access.open").allowed)
    return denied(deps, ctx, studentId, "sensitive_access:role");
  await assertStudentLevel(deps.db, ctx, studentId, "S3M");
  const note = input.note.trim();
  if (note.length < 10 || note.length > 200)
    throw ValidationError([{ path: "note", message: "Ghi chú 10–200 ký tự" }]);
  if (input.reasonCode === "data_request" && !input.dataRequestId)
    throw ValidationError([{ path: "dataRequestId", message: "Chọn mã yêu cầu dữ liệu" }]);
  return inStudentTx(deps, ctx, async (trx) => {
    if (ctx.activeRole === "specialist") {
      const ok = (
        await sql<{
          ok: boolean;
        }>`select app_has_care_role(${studentId}::uuid, 'consulting_specialist') as ok`.execute(trx)
      ).rows[0]?.ok;
      if (!ok) return denied(deps, ctx, studentId, "sensitive_access:not_consulting");
    }
    if (input.dataRequestId) {
      const dsr = await trx
        .selectFrom("data_subject_requests")
        .select("student_id")
        .where("id", "=", input.dataRequestId)
        .executeTakeFirst();
      if (!dsr || dsr.student_id !== studentId)
        throw ValidationError([
          { path: "dataRequestId", message: "Không tìm thấy yêu cầu dữ liệu của trẻ này" },
        ]);
    }
    await endOpenSessions(trx, ctx, studentId);
    const id = newId();
    // The window comes from the database clock (defaults), checked again by the policy and the CHECK constraint.
    const row = await trx
      .insertInto("sensitive_access_sessions")
      .values({
        id,
        organization_id: ctx.organizationId,
        user_id: ctx.userId,
        student_id: studentId,
        active_role: ctx.activeRole as "owner" | "branch_manager" | "specialist",
        reason_code: input.reasonCode,
        note,
        dsr_id: input.reasonCode === "data_request" ? (input.dataRequestId ?? null) : null,
      })
      .returning(["id", "student_id", "reason_code", "started_at", "expires_at"])
      .executeTakeFirstOrThrow();
    const branch = await trx
      .selectFrom("students")
      .select("current_branch_id")
      .where("id", "=", studentId)
      .executeTakeFirst();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: branch?.current_branch_id ?? null,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "student.s3.access_opened",
      targetType: "student",
      targetId: studentId,
      outcome: "success",
      after: {
        sessionId: id,
        reason: input.reasonCode,
        ...(input.reasonCode === "data_request" ? { dataRequestId: input.dataRequestId } : {}),
      },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
    return toSession(row);
  });
}

/** DELETE /sensitive-access/current — leaving the record ends the session (FR-033a). */
export async function closeSensitiveAccess(deps: Deps, ctx: TenantContext, meta: Meta): Promise<void> {
  await inStudentTx(deps, ctx, async (trx) => {
    const ended = await endOpenSessions(trx, ctx, null);
    for (const s of ended)
      await recordAudit(trx, {
        organizationId: ctx.organizationId,
        actorType: "user",
        actorUserId: ctx.userId,
        action: "student.s3.access_closed",
        targetType: "student",
        targetId: s.student_id,
        outcome: "success",
        after: { sessionId: s.id },
        ipAddress: meta.ip,
        requestId: meta.requestId,
      });
  });
}

export async function getCurrentSensitiveAccess(deps: Deps, ctx: TenantContext) {
  return { session: await inStudentTx(deps, ctx, (trx) => currentSessionFor(trx, ctx)) };
}

/** GET /sensitive-access — owner only: every opening of the organization (FR-033a). */
export async function listSensitiveAccess(
  deps: Deps,
  ctx: TenantContext,
  f: {
    from?: string | undefined;
    to?: string | undefined;
    userId?: string | undefined;
    studentId?: string | undefined;
  },
) {
  assertCan(ctx, "sensitive_access.list_all");
  return inStudentTx(deps, ctx, async (trx) => {
    let q = trx
      .selectFrom("sensitive_access_sessions as s")
      .innerJoin("users as u", "u.id", "s.user_id")
      .select([
        "s.id",
        "s.student_id",
        "s.user_id",
        "u.display_name",
        "s.active_role",
        "s.reason_code",
        "s.note",
        "s.started_at",
        "s.expires_at",
        "s.ended_at",
        "s.end_reason",
      ])
      .orderBy("s.started_at", "desc")
      .limit(200);
    if (f.from) q = q.where("s.started_at", ">=", new Date(`${f.from}T00:00:00Z`));
    if (f.to)
      q = q.where("s.started_at", "<", new Date(new Date(`${f.to}T00:00:00Z`).getTime() + 86_400_000));
    if (f.userId) q = q.where("s.user_id", "=", f.userId);
    if (f.studentId) q = q.where("s.student_id", "=", f.studentId);
    const rows = await q.execute();
    return {
      items: rows.map((r) => ({
        ...toSession(r),
        userId: r.user_id,
        userName: r.display_name,
        activeRole: r.active_role as "owner" | "branch_manager" | "specialist",
        note: r.note,
        ...(r.ended_at ? { endedAt: new Date(r.ended_at).toISOString() } : {}),
        ...(r.end_reason
          ? { endReason: r.end_reason as "left" | "expired" | "switched_student" | "logout" }
          : {}),
      })),
    };
  });
}
