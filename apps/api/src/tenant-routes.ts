import type { FastifyInstance } from "fastify";
import type { ServiceDeps } from "./shared/deps.ts";

/**
 * Tenant API surface. Every route registered here runs behind requireTenantContext (FR-022b);
 * modules add their routes in this single place so the isolation route matrix (T062) can enumerate them.
 */
export function tenantRoutes(_app: FastifyInstance, _deps: ServiceDeps): void {}
