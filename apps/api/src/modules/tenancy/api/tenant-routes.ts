import { OrgRole } from "@sea/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { requireRecentAuth } from "../../identity/index.ts";
import { recordAuditDetached } from "../../audit/index.ts";
import {
  BRANCH_CODE_PATTERN,
  createBranch,
  listBranches,
  listTransferTargetBranches,
  setBranchStatus,
  updateBranch,
} from "../application/branches.ts";
import {
  createUsernameAccount,
  inviteByEmail,
  listInvitations,
  resendInvitation,
  revokeInvitation,
} from "../application/invitations.ts";
import { getMember, grantRole, listMembers, revokeRole, setMemberStatus } from "../application/members.ts";
import { getModules, getOrg } from "../application/org.ts";
import { readLogo, updateOrg, uploadLogo } from "../application/org-settings.ts";
import { ValidationError } from "../../../shared/errors.ts";
import { createRecoveryRequest, replaceAccount } from "../application/recovery.ts";
import { requireTenantContext } from "./require-tenant.ts";

/** Tenant endpoints of contracts §3–§4. Every route runs behind requireTenantContext. */
const Id = z.object({ id: z.uuid() });
const RoleInput = z.object({
  role: OrgRole,
  branchId: z
    .uuid()
    .nullable()
    .optional()
    .transform((v) => v ?? null),
});
const Text = (max: number) => z.string().trim().max(max);
/** 002 T191 (FR-078a): branch code, 2–20 letters, digits or hyphens; unique per organization (409 branch_code_taken). */
const BranchCode = z
  .string()
  .trim()
  .regex(BRANCH_CODE_PATTERN, "Mã chi nhánh gồm 2–20 ký tự chữ, số hoặc dấu gạch ngang");

/**
 * onError hook of the tenant routes. FR-026: every refused access inside an organization context is audited (403,
 * and 404 used for out-of-scope). Errors already audited where they were raised are skipped, so a refusal is never
 * logged twice: `tenant_context_mismatch` (requireTenantContext) and errors flagged `audited: true`
 * (e.g. students.assertStudentLevel, which writes `access.denied` with the child as target).
 */
export function auditRefusedAccess(deps: Pick<ServiceDeps, "db">) {
  return async (req: FastifyRequest, _reply: unknown, err: Error): Promise<void> => {
    const status = (err as { status?: number }).status;
    if (!req.tenant || (status !== 403 && status !== 404)) return;
    if ((err as { code?: string }).code === "tenant_context_mismatch") return;
    if ((err as { audited?: boolean }).audited === true) return;
    await recordAuditDetached(deps.db, {
      organizationId: req.tenant.organizationId,
      actorType: "user",
      actorUserId: req.tenant.userId,
      action: "access.denied",
      outcome: "denied",
      reason: `${req.method} ${req.routeOptions.url ?? ""} → ${(err as { code?: string }).code ?? status}`,
      ipAddress: req.ip,
      requestId: req.id,
    }).catch(() => undefined);
  };
}

declare module "fastify" {
  interface FastifyContextConfig {
    /**
     * Resource addressed by the route's path parameters (002 T035, SC-003). The isolation route matrix fills the
     * parameters with an identifier of that resource from ANOTHER organization; every 002 route must declare one.
     */
    resource?: string;
  }
}

export interface TenantRouteEntry {
  method: "GET" | "POST" | "PATCH" | "DELETE" | "PUT";
  url: string;
  resource: string | null;
}
export const TENANT_ROUTES: TenantRouteEntry[] = [];

export function tenancyTenantRoutes(
  app: FastifyInstance,
  deps: ServiceDeps,
  extra?: (r: FastifyInstance) => void,
) {
  app.register(async (r) => {
    r.addHook("preHandler", requireTenantContext(deps));
    r.addHook("onError", auditRefusedAccess(deps));
    r.addHook("onRoute", (route) => {
      for (const m of [route.method].flat())
        if (m !== "HEAD")
          TENANT_ROUTES.push({
            method: m as "GET",
            url: route.url,
            resource: route.config?.resource ?? null,
          });
    });
    const ctx = (req: FastifyRequest) => req.tenant!;
    const meta = (req: FastifyRequest) => ({ ip: req.ip, requestId: req.id });
    const stepUp = (req: FastifyRequest) => requireRecentAuth(req.auth!, deps.clock.now());

    r.get("/api/v1/org", async (req) => getOrg(deps, ctx(req)));
    r.patch("/api/v1/org", async (req) => {
      const body = z
        .object({
          displayName: Text(200).min(1).optional(),
          address: Text(500).nullish(),
          contactPhone: Text(30).nullish(),
          timezone: Text(60).optional(),
          version: z.number().int(),
        })
        .parse(req.body);
      return updateOrg(deps, ctx(req), body, meta(req));
    });
    r.put("/api/v1/org/logo", async (req) => {
      if (!req.isMultipart()) throw ValidationError([{ path: "file", message: "Hãy chọn một tệp ảnh" }]);
      const file = await req.file();
      if (!file) throw ValidationError([{ path: "file", message: "Hãy chọn một tệp ảnh" }]);
      let data: Buffer;
      try {
        data = await file.toBuffer();
      } catch {
        throw ValidationError([{ path: "file", message: "Tệp quá lớn (tối đa 1 MB)" }]);
      }
      return uploadLogo(deps, ctx(req), data, meta(req));
    });
    r.get("/api/v1/org/logo", async (req, reply) => {
      const logo = await readLogo(deps, ctx(req));
      return reply
        .header("Content-Type", logo.contentType)
        .header("Content-Security-Policy", "default-src 'none'; sandbox")
        .send(logo.data);
    });
    r.get("/api/v1/org/modules", async (req) => getModules(deps, ctx(req)));

    r.get("/api/v1/branches", async (req) => {
      const q = z
        .object({
          status: z.enum(["active", "inactive"]).optional(),
          // 002 D-36: destination branches for a transfer request (id + name of active branches only).
          purpose: z.enum(["transfer_target"]).optional(),
          // 002 T192 (FR-078a): search by branch code or name.
          q: Text(100).optional(),
        })
        .parse(req.query);
      if (q.purpose === "transfer_target") return listTransferTargetBranches(deps, ctx(req));
      return listBranches(deps, ctx(req), { status: q.status, q: q.q });
    });
    r.post("/api/v1/branches", async (req, reply) => {
      const body = z
        .object({
          name: Text(200).min(1),
          address: Text(500).nullish(),
          phone: Text(30).nullish(),
          code: BranchCode.nullish(),
        })
        .parse(req.body);
      return reply.code(201).send(await createBranch(deps, ctx(req), body, meta(req)));
    });
    r.patch("/api/v1/branches/:id", async (req) => {
      const body = z
        .object({
          name: Text(200).min(1).optional(),
          address: Text(500).nullish(),
          phone: Text(30).nullish(),
          code: BranchCode.optional(),
          version: z.number().int(),
        })
        .parse(req.body);
      return updateBranch(deps, ctx(req), Id.parse(req.params).id, body, meta(req));
    });
    for (const [path, status] of [
      ["deactivate", "inactive"],
      ["activate", "active"],
    ] as const) {
      r.post(`/api/v1/branches/:id/${path}`, async (req) => {
        const body = z.object({ reason: Text(500).nullish() }).parse(req.body ?? {});
        return setBranchStatus(
          deps,
          ctx(req),
          Id.parse(req.params).id,
          status,
          body.reason ?? null,
          meta(req),
        );
      });
    }

    r.get("/api/v1/members", async (req) => {
      const q = z
        .object({
          branchId: z.uuid().optional(),
          role: OrgRole.optional(),
          status: z.enum(["invited", "active", "deactivated"]).optional(),
          q: Text(100).optional(),
          cursor: z.uuid().optional(),
          limit: z.coerce.number().int().min(1).max(100).default(50),
        })
        .parse(req.query);
      return listMembers(deps, ctx(req), q);
    });
    r.get("/api/v1/members/:id", async (req) => getMember(deps, ctx(req), Id.parse(req.params).id));

    r.post("/api/v1/members/:id/roles", async (req, reply) => {
      stepUp(req);
      return reply
        .code(201)
        .send(await grantRole(deps, ctx(req), Id.parse(req.params).id, RoleInput.parse(req.body), meta(req)));
    });
    r.delete("/api/v1/members/:id/roles/:assignmentId", async (req, reply) => {
      stepUp(req);
      const p = z.object({ id: z.uuid(), assignmentId: z.uuid() }).parse(req.params);
      const body = z.object({ reason: Text(500).nullish() }).parse(req.body ?? {});
      await revokeRole(deps, ctx(req), p.id, p.assignmentId, body.reason ?? null, meta(req));
      return reply.code(204).send();
    });
    for (const action of ["deactivate", "reactivate"] as const) {
      r.post(`/api/v1/members/:id/${action}`, async (req, reply) => {
        stepUp(req);
        const body = z.object({ reason: Text(500).nullish() }).parse(req.body ?? {});
        await setMemberStatus(
          deps,
          ctx(req),
          Id.parse(req.params).id,
          action,
          body.reason ?? null,
          meta(req),
        );
        return reply.code(204).send();
      });
    }

    r.get("/api/v1/invitations", async (req) => listInvitations(deps, ctx(req)));
    r.post("/api/v1/invitations", async (req, reply) => {
      const body = z
        .object({ email: z.email().max(254), roles: z.array(RoleInput).min(1).max(10) })
        .parse(req.body);
      return reply.code(201).send(await inviteByEmail(deps, ctx(req), body, meta(req)));
    });
    r.post("/api/v1/invitations/:id/resend", async (req) =>
      resendInvitation(deps, ctx(req), Id.parse(req.params).id, meta(req)),
    );
    r.delete("/api/v1/invitations/:id", async (req, reply) => {
      await revokeInvitation(deps, ctx(req), Id.parse(req.params).id, meta(req));
      return reply.code(204).send();
    });
    r.post("/api/v1/recovery-requests", async (req, reply) => {
      stepUp(req);
      const body = z
        .object({
          memberId: z.uuid(),
          scope: z.enum(["password", "mfa", "both"]),
          method: z.literal("in_person"),
          idDocumentType: Text(60).min(1),
          note: Text(500).nullish(),
        })
        .parse(req.body);
      return reply.code(201).send(await createRecoveryRequest(deps, ctx(req), body, meta(req)));
    });
    r.post("/api/v1/members/:id/replace", async (req, reply) => {
      stepUp(req);
      const body = z
        .object({
          reason: Text(500).min(3),
          newAccount: z.union([
            z.object({ email: z.email().max(254) }),
            z.object({ displayName: Text(120).min(1) }),
          ]),
        })
        .parse(req.body);
      return reply
        .code(201)
        .send(await replaceAccount(deps, ctx(req), Id.parse(req.params).id, body, meta(req)));
    });

    extra?.(r);

    r.post("/api/v1/members/username-accounts", async (req, reply) => {
      const body = z
        .object({
          displayName: Text(120).min(1),
          roles: z.array(RoleInput).min(1).max(10),
        })
        .parse(req.body);
      return reply.code(201).send(await createUsernameAccount(deps, ctx(req), body, meta(req)));
    });
  });
}
