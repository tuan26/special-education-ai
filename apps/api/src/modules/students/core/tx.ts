import type { Transaction } from "kysely";
import { withDbContext } from "../../../db/context.ts";
import type { DB } from "../../../db/types.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { AppError, ForbiddenError, NotFoundError } from "../../../shared/errors.ts";
import { can, type Action, type ResourceRef, type TenantContext } from "../../authz/index.ts";

/**
 * Tenant transaction of the students services (Lane A): RLS context = organization + user + ACTIVE ROLE (per-child
 * policies need the role, R2-03). Database refusals are mapped to contract errors; serialization failures retried.
 */
export async function inStudentTx<T>(
  deps: Pick<ServiceDeps, "db">,
  ctx: TenantContext,
  fn: (trx: Transaction<DB>) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await withDbContext(
        deps.db,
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
export const VersionConflictError = () =>
  new AppError(409, "version_conflict", "Hồ sơ vừa được người khác thay đổi, vui lòng tải lại");
export const InvalidTransitionError = (title = "Không thể chuyển sang trạng thái này") =>
  new AppError(409, "invalid_transition", title);
export const ConflictError = (title: string) => new AppError(409, "conflict", title);

function mapDbError(err: unknown): unknown {
  if (err instanceof AppError) return err;
  const code = (err as { code?: string }).code;
  if (code === "P0021") return RealDataLockedError();
  if (code === "40001" || code === "40P01")
    return new AppError(409, "conflict", "Có thay đổi đồng thời, vui lòng thử lại");
  // RLS WITH CHECK refusal (42501) means the row is outside the caller's per-child scope: same answer as missing.
  if (code === "42501") return NotFoundError();
  return err;
}

/** Role-level check (matrix 002); out of scope / not permitted looks like "not found" (FR-023), MFA is explicit. */
export function assertCan(ctx: TenantContext, action: Action, resource?: ResourceRef): void {
  const d = can(ctx, action, resource);
  if (d.allowed) return;
  if (d.reason === "mfa_required" || d.reason === "recovery_setup_required") throw ForbiddenError(d.reason);
  throw NotFoundError();
}

/** Roles that manage children administratively (owner, branch manager, admin staff — permissions §2). */
export const MANAGER_ROLES = ["owner", "branch_manager", "admin_staff"] as const;
export const isManagerRole = (ctx: TenantContext) =>
  (MANAGER_ROLES as readonly string[]).includes(ctx.activeRole);
/** FR-007: a withdrawn child is read-only for everyone except the owner and the branch manager. */
export const mayEditWithdrawn = (ctx: TenantContext) =>
  ctx.activeRole === "owner" || ctx.activeRole === "branch_manager";

export const todayOf = (now: Date) => now.toISOString().slice(0, 10);
export const isoDate = (v: Date | string | null | undefined): string | undefined =>
  v == null ? undefined : typeof v === "string" ? v.slice(0, 10) : localDate(v);

/** DATE columns come back as JS Dates at local midnight (node-postgres); format them without a UTC shift. */
function localDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
