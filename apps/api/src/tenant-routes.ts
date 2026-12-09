import type { FastifyInstance, FastifyRequest } from "fastify";
import { ExportRequest } from "@sea/contracts";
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
import { consentRoutes } from "./modules/consent/index.ts";
import { importsRoutes } from "./modules/imports/index.ts";
import {
  studentExportRoutes,
  accessLogRoutes,
  guardianLinksRoutes,
  profileRoutes,
  recordsRoutes,
  studentsRoutes,
  transferRoutes,
} from "./modules/students/index.ts";
import { tenancyTenantRoutes } from "./modules/tenancy/index.ts";
import type { ServiceDeps } from "./shared/deps.ts";

/**
 * Resources addressed by 002 routes (T035, SC-003, TC-01, TC-06). Every 002 route declares one with `res(...)`; the
 * isolation route matrix fills its path parameters with an identifier of that resource from ANOTHER organization
 * (fixtures: tests/support/students-fixtures.ts `crossOrgResources`). A lane adding a resource kind adds it here and
 * in that fixture.
 */
export const ROUTE_RESOURCES_002 = [
  "student",
  "file",
  "notification",
  "export",
  "draft",
  "assignment",
  "relationship",
  "data_request",
  "import_batch",
  "import_template",
  // US4/US5 (Lane C)
  "external_assessment",
  "shared_recommendation",
  "document",
  "profile_item",
  "prior_assessment",
  // US10 (Lane A2)
  "transfer",
  // US6 / US11 (Lane E)
  "guardian_link",
] as const;
export type RouteResource002 = (typeof ROUTE_RESOURCES_002)[number];
const res = (resource: RouteResource002) => ({ config: { resource } });

/** URL prefixes owned by Feature 002 (contracts/api-v1.md); a route under one of them without a resource fails startup. */
export const ROUTE_PREFIXES_002 = [
  "/api/v1/students",
  "/api/v1/student-drafts",
  "/api/v1/student-assignments",
  "/api/v1/settings/students",
  "/api/v1/me/students",
  "/api/v1/me/student-access",
  "/api/v1/me/notifications",
  "/api/v1/guardians",
  "/api/v1/guardian-links",
  "/api/v1/relationships",
  "/api/v1/guardian-relationships",
  "/api/v1/settings/data-requests",
  "/api/v1/profile-items",
  "/api/v1/external-assessments",
  "/api/v1/sensitive-access",
  "/api/v1/consent",
  "/api/v1/data-requests",
  "/api/v1/imports",
  "/api/v1/import-mapping-templates",
  "/api/v1/transfers",
  "/api/v1/branch-transfers",
  "/api/v1/documents",
  "/api/v1/student-documents",
  "/api/v1/shared-recommendations",
  "/api/v1/prior-assessments",
  // US6 (Lane E)
  "/api/v1/guardian-account-links",
  "/api/v1/me/children",
] as const;
export const isRoute002 = (url: string) =>
  ROUTE_PREFIXES_002.some((p) => url === p || url.startsWith(`${p}/`) || url.startsWith(`${p}?`));

/** Registration guard (onRoute): a 002 route must declare one of ROUTE_RESOURCES_002. */
export function assertRouteResource(url: string, resource: string | undefined): void {
  if (isRoute002(url) && !(ROUTE_RESOURCES_002 as readonly string[]).includes(resource ?? ""))
    throw new Error(`002 route without a declared resource: ${url}`);
}

/**
 * Tenant API surface. Every route registered here runs behind requireTenantContext (FR-022b);
 * modules add their routes in this single place so the isolation route matrix (T062) can enumerate them.
 */
export function tenantRoutes(app: FastifyInstance, deps: ServiceDeps): void {
  tenancyTenantRoutes(app, deps, (r) => {
    const ctx = (req: FastifyRequest) => req.tenant!;
    const meta = (req: FastifyRequest) => ({ ip: req.ip, requestId: req.id });
    r.addHook("onRoute", (route) => assertRouteResource(route.url, route.config?.resource));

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

    r.get("/api/v1/files/:id/download", res("file"), async (req, reply) => {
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
    r.get("/api/v1/files/blob", res("file"), async (req, reply) => {
      const { t } = z.object({ t: z.string().min(20).max(4000) }).parse(req.query);
      const f = await readSignedFile(deps, ctx(req), t);
      return reply
        .header("Content-Type", f.contentType)
        .header("Content-Disposition", `attachment; filename="${f.fileName.replace(/[^\w.-]/g, "_")}"`)
        .send(f.data);
    });

    // 002 T031 (R2-18): in-app notifications of the signed-in user in the current organization.
    r.get("/api/v1/me/notifications", res("notification"), async (req) => {
      const q = z
        .object({
          cursor: z.uuid().optional(),
          limit: z.coerce.number().int().min(1).max(100).default(20),
          unreadOnly: z.enum(["true", "false"]).optional(),
        })
        .parse(req.query);
      return listMyNotifications(deps, ctx(req), { ...q, unreadOnly: q.unreadOnly === "true" });
    });
    r.post("/api/v1/me/notifications/:id/read", res("notification"), async (req, reply) => {
      await markNotificationRead(deps, ctx(req), z.object({ id: z.uuid() }).parse(req.params).id);
      return reply.code(204).send();
    });

    r.get("/api/v1/exports", async (req) => listOwnExports(deps, ctx(req)));
    r.post("/api/v1/exports", async (req, reply) => {
      requireRecentAuth(req.auth!, deps.clock.now());
      // 001 keys + 002 `students.*` keys (US11, contracts ExportRequest).
      const body = ExportRequest.parse(req.body);
      return reply.code(201).send(await requestExport(deps, ctx(req), body, meta(req)));
    });
    r.get("/api/v1/exports/:id", res("export"), async (req) =>
      getExport(deps, ctx(req), z.object({ id: z.uuid() }).parse(req.params).id),
    );
    r.get("/api/v1/exports/:id/download", res("export"), async (req, reply) => {
      const token = await exportDownloadLink(
        deps,
        ctx(req),
        z.object({ id: z.uuid() }).parse(req.params).id,
        meta(req),
      );
      const url = `/api/v1/files/blob?t=${encodeURIComponent(token)}`;
      // 002 T193 (additive): `?mode=link` returns the signed link as JSON so the web app can show a 409
      // export_scope_changed in the page instead of navigating to an error body.
      const { mode } = z.object({ mode: z.enum(["link"]).optional() }).parse(req.query);
      if (mode === "link") return reply.send({ url });
      return reply.redirect(url, 302);
    });

    // ---- Feature 002 route skeleton (T035) -------------------------------------------------------------------
    // Lanes register their routes here (students/api, consent/api, imports/api) with `res(...)` on every route;
    // per-child checks (assertStudentLevel → 404 + audited access.denied) run inside the services.
    studentsRoutes(r, deps, res); // US1 (Lane A, T052)
    recordsRoutes(r, deps, res); // US4 (Lane C)
    profileRoutes(r, deps, res); // US5/US8 (Lane C)
    transferRoutes(r, deps, res); // US10 (Lane A2, T148)
    consentRoutes(r, deps, res); // US3 (Lane B, T080)
    importsRoutes(r, deps, res); // US7 (Lane D, T135)
    guardianLinksRoutes(r, deps, res); // US6 (Lane E, T118)
    accessLogRoutes(r, deps, res); // US9 (Lane E, T144)
    studentExportRoutes(r, deps, res); // US11 (Lane E, T155)
  });
}
