import type { FastifyRequest } from "fastify";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { ForbiddenError } from "../../../shared/errors.ts";
import { findForeignOrganizationId } from "../../../shared/http/tenant-guard.ts";
import { recordAuditDetached } from "../../audit/index.ts";
import type { TenantContext } from "../../authz/index.ts";
import { requireAuth } from "../../identity/index.ts";
import { resolveTenantContext, TenantContextError } from "../application/resolve-context.ts";

declare module "fastify" {
  interface FastifyRequest {
    tenant?: TenantContext;
  }
}

/**
 * preHandler for every tenant route (T027, FR-022b, FR-014): authenticated session with MFA completed when
 * required → context from the server-side session only → reject client-supplied foreign organization ids.
 */
export function requireTenantContext(deps: Pick<ServiceDeps, "db" | "clock">) {
  return async (req: FastifyRequest): Promise<void> => {
    const auth = await requireAuth(deps, req);
    const s = auth.session;
    if (s.platform_context) throw ForbiddenError("tenant_context_required");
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
    const foreign = findForeignOrganizationId(
      {
        body: req.body,
        query: req.query,
        params: req.params,
        headers: { "x-organization-id": req.headers["x-organization-id"] },
      },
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
    req.tenant = { ...ctx, recoveryReady: auth.recoveryMissing.length === 0 };
  };
}

/** preHandler for /platform/*: platform administrator, MFA verified, session in platform context (FR-025a, TC-59). */
export function requirePlatformContext(deps: Pick<ServiceDeps, "db" | "clock">) {
  return async (req: FastifyRequest): Promise<void> => {
    const auth = await requireAuth(deps, req);
    if (!auth.isPlatformAdmin || !auth.session.platform_context)
      throw ForbiddenError("tenant_context_required");
  };
}
