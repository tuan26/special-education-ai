import type { FastifyInstance } from "fastify";
import { tenancyTenantRoutes } from "./modules/tenancy/index.ts";
import type { ServiceDeps } from "./shared/deps.ts";

/**
 * Tenant API surface. Every route registered here runs behind requireTenantContext (FR-022b);
 * modules add their routes in this single place so the isolation route matrix (T062) can enumerate them.
 */
export function tenantRoutes(app: FastifyInstance, deps: ServiceDeps): void {
  tenancyTenantRoutes(app, deps);
}
