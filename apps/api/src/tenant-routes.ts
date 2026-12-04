import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { queryAuditEvents } from "./modules/audit/index.ts";
import { requireRecentAuth } from "./modules/identity/index.ts";
import {
  exportDownloadLink,
  fileDownloadLink,
  readSignedFile,
  getExport,
  listOwnExports,
  listMyNotifications,
  markNotificationRead,
  requestExport,
} from "./modules/platform/index.ts";
import { tenancyTenantRoutes } from "./modules/tenancy/index.ts";
import type { ServiceDeps } from "./shared/deps.ts";

/**
 * Tenant API surface. Every route registered here runs behind requireTenantContext (FR-022b);
 * modules add their routes in this single place so the isolation route matrix (T062) can enumerate them.
 */
export function tenantRoutes(app: FastifyInstance, deps: ServiceDeps): void {
  tenancyTenantRoutes(app, deps, (r) => {
    const ctx = (req: FastifyRequest) => req.tenant!;
    const meta = (req: FastifyRequest) => ({ ip: req.ip, requestId: req.id });

    r.get("/api/v1/audit-events", async (req) => {
      const q = z
        .object({
          from: z.coerce.date().optional(),
          to: z.coerce.date().optional(),
          actorId: z.uuid().optional(),
          action: z.string().max(80).optional(),
          branchId: z.uuid().optional(),
          cursor: z.string().regex(/^\d+$/).optional(),
          limit: z.coerce.number().int().min(1).max(100).default(50),
        })
        .parse(req.query);
      return queryAuditEvents(deps, ctx(req), q);
    });

    r.get("/api/v1/files/:id/download", async (req, reply) => {
      const token = await fileDownloadLink(
        deps,
        ctx(req),
        z.object({ id: z.uuid() }).parse(req.params).id,
        meta(req),
      );
      return reply.redirect(`/api/v1/files/blob?t=${encodeURIComponent(token)}`, 302);
    });

    // Signed short-lived link (≤ 5 min) — usable only by the same person, in the same organization, while the
    // permission still holds (FR-031(a)(b)).
    r.get("/api/v1/files/blob", async (req, reply) => {
      const { t } = z.object({ t: z.string().min(20).max(4000) }).parse(req.query);
      const f = await readSignedFile(deps, ctx(req), t);
      return reply
        .header("Content-Type", f.contentType)
        .header("Content-Disposition", `attachment; filename="${f.fileName.replace(/[^\w.-]/g, "_")}"`)
        .send(f.data);
    });

    // 002 T031 (R2-18): in-app notifications of the signed-in user in the current organization.
    r.get("/api/v1/me/notifications", async (req) => {
      const q = z
        .object({
          cursor: z.uuid().optional(),
          limit: z.coerce.number().int().min(1).max(100).default(20),
          unreadOnly: z.enum(["true", "false"]).optional(),
        })
        .parse(req.query);
      return listMyNotifications(deps, ctx(req), { ...q, unreadOnly: q.unreadOnly === "true" });
    });
    r.post("/api/v1/me/notifications/:id/read", async (req, reply) => {
      await markNotificationRead(deps, ctx(req), z.object({ id: z.uuid() }).parse(req.params).id);
      return reply.code(204).send();
    });

    r.get("/api/v1/exports", async (req) => listOwnExports(deps, ctx(req)));
    r.post("/api/v1/exports", async (req, reply) => {
      requireRecentAuth(req.auth!, deps.clock.now());
      const body = z
        .object({ exportKey: z.enum(["org_admin", "audit_events"]), format: z.enum(["csv", "xlsx"]) })
        .parse(req.body);
      return reply.code(201).send(await requestExport(deps, ctx(req), body, meta(req)));
    });
    r.get("/api/v1/exports/:id", async (req) =>
      getExport(deps, ctx(req), z.object({ id: z.uuid() }).parse(req.params).id),
    );
    r.get("/api/v1/exports/:id/download", async (req, reply) => {
      const token = await exportDownloadLink(
        deps,
        ctx(req),
        z.object({ id: z.uuid() }).parse(req.params).id,
        meta(req),
      );
      return reply.redirect(`/api/v1/files/blob?t=${encodeURIComponent(token)}`, 302);
    });
  });
}
