import type { OrgRole } from "@sea/contracts";
import type { Kysely, Transaction } from "kysely";
import { withDbContext } from "../../../db/context.ts";
import type { DB } from "../../../db/types.ts";
import { AppError, ForbiddenError, NotFoundError } from "../../../shared/errors.ts";
import { can, type Action, type ResourceRef, type Scope, type TenantContext } from "../../authz/index.ts";
import type { JobRunContext } from "../../platform/index.ts";

/**
 * Tenant transactions of the imports module: RLS context = organization + user + ACTIVE ROLE (the batch policy is
 * "creator or owner"; per-child policies need the role, R2-03). Database refusals map to contract errors.
 */
export async function inImportTx<T>(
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

export const RealDataLockedError = () =>
  new AppError(409, "real_data_locked", "Trung tâm chưa được bật dữ liệu thật; chỉ dùng dữ liệu giả lập");
export const UndoExpiredError = () =>
  new AppError(409, "undo_expired", "Đã quá 48 giờ kể từ khi nhập; không thể hoàn tác cả lô");
export const InvalidStateError = (title = "Lô nhập không ở trạng thái cho phép thao tác này") =>
  new AppError(409, "invalid_transition", title);

function mapDbError(err: unknown): unknown {
  if (err instanceof AppError) return err;
  const code = (err as { code?: string }).code;
  if (code === "P0021") return RealDataLockedError();
  if (code === "42501") return NotFoundError();
  // Import undo (migration 0036, FR-063b): the database decides with its own clock.
  if (code === "P0044") return UndoExpiredError();
  if (code === "P0045") return InvalidStateError();
  if (code === "P0043") return new AppError(409, "conflict", "Yêu cầu hoàn tác lô này đã được gửi");
  if (code === "40001" || code === "40P01")
    return new AppError(409, "conflict", "Có thay đổi đồng thời, vui lòng thử lại");
  return err;
}

/** Role-level check (matrix 002); not permitted looks like "not found" (FR-023), MFA is explicit. */
export function assertCan(ctx: TenantContext, action: Action, resource?: ResourceRef): void {
  const d = can(ctx, action, resource);
  if (d.allowed) return;
  if (d.reason === "mfa_required" || d.reason === "recovery_setup_required") throw ForbiddenError(d.reason);
  throw NotFoundError();
}

/**
 * Tenant context of a user-initiated import job: organization, actor and active role come from the signed envelope
 * (runJob re-checked membership and role); branch scopes are re-read now, so a scope removed since the upload is
 * honoured. Null when the actor no longer holds the role (the job then does nothing).
 */
export async function jobTenantContext(job: JobRunContext, requestId: string): Promise<TenantContext | null> {
  if (!job.organizationId || job.actor?.kind !== "user" || !job.activeRole) return null;
  const assignments = await job.trx
    .selectFrom("role_assignments as r")
    .innerJoin("memberships as m", "m.id", "r.membership_id")
    .select("r.branch_id")
    .where("m.user_id", "=", job.actor.id)
    .where("m.status", "=", "active")
    .where("r.role", "=", job.activeRole as OrgRole)
    .where("r.revoked_at", "is", null)
    .execute();
  if (assignments.length === 0) return null;
  return {
    userId: job.actor.id,
    organizationId: job.organizationId,
    activeRole: job.activeRole as OrgRole,
    scopes: assignments.map((a): Scope =>
      a.branch_id ? { kind: "branch", branchId: a.branch_id } : { kind: "org" },
    ),
    requestId,
    mfaVerified: true,
    lastAuthAt: new Date(0),
  };
}
