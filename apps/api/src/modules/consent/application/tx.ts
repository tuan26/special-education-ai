import type { Kysely, Transaction } from "kysely";
import { withDbContext } from "../../../db/context.ts";
import type { DB } from "../../../db/types.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { AppError, ForbiddenError, NotFoundError } from "../../../shared/errors.ts";
import { recordAuditDetached } from "../../audit/index.ts";
import { type Action, type TenantContext, can, canAccessSubject } from "../../authz/index.ts";
import { consentSubjectDirectory, type ConsentSubjectDirectory } from "../domain/directory.ts";

/**
 * Shared plumbing of the US3 consent services (Lane B): tenant transaction with RLS context (organization, user,
 * ACTIVE ROLE), mapping of database refusals to contract errors, role + per-child checks. `consent` must not import
 * `students`: the per-child level goes through authz `canAccessSubject("student", …)` (the provider students
 * registers), the child's branch through the ConsentSubjectDirectory port.
 */
export type Deps = Pick<ServiceDeps, "db" | "clock">;
export type Meta = { ip: string; requestId: string };

export const RelationshipNotVerifiedError = () =>
  new AppError(
    422,
    "relationship_not_verified",
    "Chỉ ghi nhận được từ quan hệ giám hộ Hiệu lực, có thẩm quyền đồng ý và đã xác minh",
  );
export const VersionConflictError = () =>
  new AppError(409, "version_conflict", "Dữ liệu vừa được người khác thay đổi, vui lòng tải lại");
export const InvalidTransitionError = (title: string) => new AppError(409, "invalid_transition", title);

function mapDbError(err: unknown): unknown {
  if (err instanceof AppError) return err;
  const code = (err as { code?: string }).code;
  if (code === "P0022") return RelationshipNotVerifiedError();
  if (code === "P0021") return new AppError(409, "real_data_locked", "Trung tâm chưa được bật dữ liệu thật");
  if (code === "40001" || code === "40P01")
    return new AppError(409, "conflict", "Có thay đổi đồng thời, vui lòng thử lại");
  if (code === "42501") return NotFoundError(); // RLS WITH CHECK: outside the caller's per-child scope
  if (code === "23505") return new AppError(409, "conflict", "Giá trị đã tồn tại");
  return err;
}

export async function inConsentTx<T>(
  db: Kysely<DB>,
  ctx: TenantContext,
  fn: (trx: Transaction<DB>) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await withDbContext(
        db,
        { organizationId: ctx.organizationId, userId: ctx.userId, activeRole: ctx.activeRole },
        fn,
      );
    } catch (err) {
      const code = (err as { code?: string }).code;
      if ((code === "40001" || code === "40P01") && attempt < 3) continue;
      throw mapDbError(err);
    }
  }
}

export async function auditDenied(
  db: Kysely<DB>,
  ctx: TenantContext,
  studentId: string | null,
  reason: string,
): Promise<void> {
  await recordAuditDetached(db, {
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
}

/** Role-level check; MFA problems are explicit (403), everything else looks like "not found" (FR-023) + audit. */
export async function assertRole(db: Kysely<DB>, ctx: TenantContext, action: Action): Promise<void> {
  const d = can(ctx, action);
  if (d.allowed) return;
  if (d.reason === "mfa_required" || d.reason === "recovery_setup_required") throw ForbiddenError(d.reason);
  await auditDenied(db, ctx, null, action);
  throw NotFoundError();
}

export function directoryOrDeny(): ConsentSubjectDirectory {
  const d = consentSubjectDirectory();
  if (!d) throw NotFoundError(); // fail closed: no directory registered
  return d;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Role check for `action` + per-child level (`S1` by default) for `studentId` → 404 + audit `access.denied` when any
 * part fails. Returns the child's branch and synthetic flag (read under RLS through the directory).
 */
export async function assertChildAccess(
  db: Kysely<DB>,
  ctx: TenantContext,
  studentId: string,
  action: Action,
  level: "S1" | "P0" = "S1",
): Promise<{ branchId: string; isSynthetic: boolean }> {
  await assertRole(db, ctx, action);
  const ok = UUID.test(studentId)
    ? await canAccessSubject(ctx, "student", studentId, `student:${level}`).catch(() => false)
    : false;
  const directory = consentSubjectDirectory();
  const subject =
    ok && directory
      ? await withDbContext(
          db,
          { organizationId: ctx.organizationId, userId: ctx.userId, activeRole: ctx.activeRole },
          (trx) => directory.studentExistsInScope(trx, ctx, studentId),
        ).catch(() => null)
      : null;
  if (!subject || !can(ctx, action, { branchId: subject.branchId }).allowed) {
    await auditDenied(db, ctx, UUID.test(studentId) ? studentId : null, `${action}:${level}`);
    throw NotFoundError();
  }
  return subject;
}

export const todayOf = (now: Date) => now.toISOString().slice(0, 10);

/** DATE columns come back as JS Dates at local midnight (node-postgres); format without a UTC shift. */
export function isoDate(v: Date | string | null | undefined): string | null {
  if (v == null) return null;
  if (typeof v === "string") return v.slice(0, 10);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}`;
}

export function addDays(isoDay: string, days: number): string {
  const d = new Date(`${isoDay}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
