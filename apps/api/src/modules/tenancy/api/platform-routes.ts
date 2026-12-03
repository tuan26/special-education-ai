import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { setModule } from "../application/org-settings.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { requireAuth, requireRecentAuth } from "../../identity/index.ts";
import {
  createOrganization,
  listOrganizations,
  setOrganizationStatus,
} from "../application/organizations.ts";
import { requirePlatformContext } from "./require-tenant.ts";

/** /platform/* (contracts §2). Never reaches tenant endpoints; uses the app_platform connection. */
export function platformRoutes(app: FastifyInstance, deps: ServiceDeps) {
  app.register(async (r) => {
    r.addHook("preHandler", requirePlatformContext(deps));
    const actor = (req: { ip: string; id: string; auth?: { user: { id: string } } }) => ({
      userId: req.auth!.user.id,
      ip: req.ip,
      requestId: req.id,
    });

    r.get("/api/v1/platform/organizations", async (req) => {
      const q = z
        .object({
          status: z.enum(["active", "suspended"]).optional(),
          cursor: z.uuid().optional(),
          limit: z.coerce.number().int().min(1).max(100).default(50),
        })
        .parse(req.query);
      return listOrganizations(deps, q);
    });

    r.post("/api/v1/platform/organizations", async (req, reply) => {
      const body = z
        .object({
          name: z.string().trim().min(2).max(200),
          contactEmail: z.email().max(254).optional().or(z.literal("")),
          ownerEmail: z.email().max(254),
        })
        .parse(req.body);
      return reply.code(201).send(await createOrganization(deps, actor(req), body));
    });

    r.put("/api/v1/platform/organizations/:id/modules/:moduleKey", async (req) => {
      const auth = await requireAuth(deps, req);
      requireRecentAuth(auth, deps.clock.now());
      const p = z
        .object({ id: z.uuid(), moduleKey: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/) })
        .parse(req.params);
      return setModule(
        deps,
        actor(req),
        p.id,
        p.moduleKey,
        z.object({ enabled: z.boolean() }).parse(req.body).enabled,
      );
    });

    r.patch("/api/v1/platform/organizations/:id/status", async (req) => {
      const auth = await requireAuth(deps, req);
      requireRecentAuth(auth, deps.clock.now());
      const { id } = z.object({ id: z.uuid() }).parse(req.params);
      const body = z
        .object({
          status: z.enum(["active", "suspended"]),
          reason: z.string().trim().min(3).max(500),
          version: z.number().int(),
        })
        .parse(req.body);
      return setOrganizationStatus(deps, actor(req), id, body);
    });
  });
}
