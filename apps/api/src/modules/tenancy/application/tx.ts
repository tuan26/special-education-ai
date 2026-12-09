import type { Transaction } from "kysely";
import { withDbContext } from "../../../db/context.ts";
import type { DB } from "../../../db/types.ts";
import { AppError, ForbiddenError, NotFoundError } from "../../../shared/errors.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { can, type Action, type ResourceRef, type TenantContext } from "../../authz/index.ts";

/**
 * Tenant transaction: RLS context from the TenantContext; optional SERIALIZABLE with bounded retry for
 * invariants such as FR-020. A violated owner invariant (deferred trigger) becomes 409 last_owner.
 */
export async function inTenant<T>(
  deps: Pick<ServiceDeps, "db">,
  ctx: TenantContext,
  fn: (trx: Transaction<DB>) => Promise<T>,
  opts: { serializable?: boolean } = {},
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await withDbContext(
        deps.db,
        // 002 R2-03: the tenant transaction always carries the active role (per-child RLS needs it).
        { organizationId: ctx.organizationId, userId: ctx.userId, activeRole: ctx.activeRole },
        fn,
        opts,
      );
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === "P0020") throw LastOwnerError();
      if ((code === "40001" || code === "40P01") && attempt < 3) continue;
      if (code === "40001" || code === "40P01")
        throw new AppError(409, "conflict", "Có thay đổi đồng thời, vui lòng thử lại");
      throw err;
    }
  }
}

export const LastOwnerError = () =>
  new AppError(409, "last_owner", "Trung tâm phải luôn có ít nhất một chủ trung tâm");

/** Authorization: out of scope looks exactly like "not found" (FR-023); missing MFA is explicit. */
export function assertCan(ctx: TenantContext, action: Action, resource?: ResourceRef): void {
  const d = can(ctx, action, resource);
  if (d.allowed) return;
  if (d.reason === "mfa_required" || d.reason === "recovery_setup_required") throw ForbiddenError(d.reason);
  throw NotFoundError();
}
