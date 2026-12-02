import type { FastifyRequest } from "fastify";
import type { Kysely } from "kysely";
import type { DB } from "../../../db/types.ts";
import type { Clock } from "../../../shared/clock.ts";
import { ForbiddenError } from "../../../shared/errors.ts";
import { findForeignOrganizationId } from "../../../shared/http/tenant-guard.ts";
import { recordAuditDetached } from "../../audit/index.ts";
import { MFA_REQUIRED_ROLES, type TenantContext } from "../../authz/index.ts";
import { authenticate, COOKIE } from "../../identity/index.ts";
import { resolveTenantContext, TenantContextError } from "../application/resolve-context.ts";

declare module "fastify" {
  interface FastifyRequest {
    tenant?: TenantContext;
  }
}

/**
 * preHandler for every tenant route (T027, FR-022b, FR-014): authenticated session → context from the
 * server-side session only → MFA for roles that require it → reject client-supplied foreign organization ids.
 */
export function requireTenantContext(deps: { db: Kysely<DB>; clock: Clock }) {
  return async (req: FastifyRequest): Promise<void> => {
    const s = await authenticate(deps.db, req.cookies[COOKIE.access], deps.clock.now());
    let ctx: TenantContext;
    try {
      ctx = await resolveTenantContext(
        deps.db,
        {
          userId: s.user_id,
          activeOrganizationId: s.active_organization_id,
          activeRole: s.active_role,
          mfaVerifiedAt: s.mfa_verified_at,
          lastAuthAt: s.last_auth_at,
        },
        req.id,
      );
    } catch (err) {
      if (err instanceof TenantContextError) throw ForbiddenError("tenant_context_required");
      throw err;
    }
    if (MFA_REQUIRED_ROLES.includes(ctx.activeRole) && !ctx.mfaVerified) throw ForbiddenError("mfa_required");

    const foreign = findForeignOrganizationId(
      { body: req.body, query: req.query, params: req.params },
      ctx.organizationId,
    );
    if (foreign) {
      await recordAuditDetached(deps.db, {
        organizationId: ctx.organizationId,
        actorType: "user",
        actorUserId: ctx.userId,
        action: "tenant.context_rejected",
        outcome: "denied",
        reason: "client_supplied_organization",
        ipAddress: req.ip,
        requestId: req.id,
      });
      throw ForbiddenError("tenant_context_mismatch");
    }
    req.tenant = ctx;
  };
}
