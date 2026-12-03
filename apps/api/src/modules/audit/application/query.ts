import { sql } from "kysely";
import { withDbContext } from "../../../db/context.ts";
import { ForbiddenError, NotFoundError } from "../../../shared/errors.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { branchFilter, can, type TenantContext } from "../../authz/index.ts";

/**
 * Audit log reading (T082, FR-028): owner sees the whole organization; a branch manager only events whose
 * branch_id is in their branches. Read-only: there is no update or delete anywhere in the product.
 */
export interface AuditFilter {
  from?: Date | undefined;
  to?: Date | undefined;
  actorId?: string | undefined;
  action?: string | undefined;
  branchId?: string | undefined;
  cursor?: string | undefined;
  limit: number;
}

export function assertAuditRead(ctx: TenantContext) {
  const d = can(ctx, "audit.read");
  if (!d.allowed)
    throw d.reason === "mfa_required" || d.reason === "recovery_setup_required"
      ? ForbiddenError(d.reason)
      : NotFoundError();
}

export async function queryAuditEvents(deps: Pick<ServiceDeps, "db">, ctx: TenantContext, f: AuditFilter) {
  assertAuditRead(ctx);
  const only = branchFilter(ctx, "audit.read");
  return withDbContext(deps.db, { organizationId: ctx.organizationId, userId: ctx.userId }, async (trx) => {
    let q = trx
      .selectFrom("audit_events as e")
      .leftJoin("users as u", "u.id", "e.actor_user_id")
      .leftJoin("branches as b", "b.id", "e.branch_id")
      .select([
        "e.id",
        "e.seq",
        "e.created_at",
        "e.actor_type",
        "e.actor_user_id",
        "u.display_name as actor_name",
        "e.action",
        "e.target_type",
        "e.target_id",
        "e.outcome",
        "e.branch_id",
        "b.name as branch_name",
        "e.reason",
        "e.before",
        "e.after",
        "e.ip_address",
        "e.request_id",
      ])
      .orderBy("e.seq", "desc")
      .limit(f.limit + 1);
    if (only) q = only.length ? q.where("e.branch_id", "in", only) : q.where(sql<boolean>`false`);
    if (f.from) q = q.where("e.created_at", ">=", f.from);
    if (f.to) q = q.where("e.created_at", "<", f.to);
    if (f.actorId) q = q.where("e.actor_user_id", "=", f.actorId);
    if (f.action) q = q.where("e.action", "like", `${f.action.replace(/[%_\\]/g, "")}%`);
    if (f.branchId) q = q.where("e.branch_id", "=", f.branchId);
    if (f.cursor) q = q.where("e.seq", "<", f.cursor);
    const rows = await q.execute();
    const page = rows.slice(0, f.limit);
    return {
      items: page.map((r) => ({
        id: r.id,
        seq: Number(r.seq),
        createdAt: r.created_at,
        actorType: r.actor_type,
        actorUserId: r.actor_user_id,
        actorName: r.actor_name,
        action: r.action,
        targetType: r.target_type,
        targetId: r.target_id,
        outcome: r.outcome,
        branchId: r.branch_id,
        branchName: r.branch_name,
        reason: r.reason,
        before: r.before,
        after: r.after,
        ipAddress: ctx.activeRole === "owner" ? r.ip_address : null,
        requestId: r.request_id,
      })),
      nextCursor: rows.length > f.limit ? String(page[page.length - 1]!.seq) : null,
    };
  });
}
