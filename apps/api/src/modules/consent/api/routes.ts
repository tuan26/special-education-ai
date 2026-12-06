import {
  CloseDataRequestRequest,
  CreateConsentFormVersionRequest,
  CreateDataRequestRequest,
  DataRequestQuery,
  DataRequestSettings,
  IntakeVerifyAndConsentRequest,
  OutdatedConsentsQuery,
  RecordConsentRequest,
  SetDataControlsRequest,
  UpdateDataRequestRequest,
  VerifyRelationshipRequest,
  WithdrawConsentRequest,
} from "@sea/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { AppError, ValidationError } from "../../../shared/errors.ts";
import { requireAuth, requireRecentAuth } from "../../identity/index.ts";
import { requirePlatformContext } from "../../tenancy/index.ts";
import { getStudentConsents, recordConsent, verifyAndRecordConsent } from "../application/consent-service.ts";
import { getOrgDataControls, setOrgDataControls } from "../application/data-controls.ts";
import {
  closeDataRequest,
  createDataRequest,
  listAssignees,
  listDataRequests,
  updateDataRequest,
} from "../application/data-requests.ts";
import {
  createFormVersion,
  listFormVersions,
  listOutdatedConsents,
  listPurposes,
} from "../application/forms.ts";
import { getDataRequestSettings, updateDataRequestSettings } from "../application/settings.ts";
import {
  assertChildAccess,
  assertRole,
  auditDenied,
  directoryOrDeny,
  inConsentTx,
} from "../application/tx.ts";
import { recordWithdrawal } from "../application/withdrawal.ts";

/**
 * US3 routes (T080, contracts/api-v1.md §3 "verify", §4). Registered by tenant-routes.ts inside the tenant scope
 * (behind requireTenantContext) with `res(...)` on every route. For routes with an id in the path, the access check
 * (role + per-child level → 404 + audit) runs BEFORE the body is parsed, so a request about another organization's
 * child/item is a 404 whatever its body (route matrix, SC-003). Platform data controls: consentPlatformRoutes.
 */
type ConsentResource = "student" | "relationship" | "data_request";
type Res = (resource: ConsentResource) => { config: { resource: string } };
const Id = z.object({ id: z.uuid() });
const ctx = (req: FastifyRequest) => req.tenant!;
const meta = (req: FastifyRequest) => ({ ip: req.ip, requestId: req.id });
/** Unknown ids are answered exactly like out-of-scope ones (404), never 400. */
const idOf = (req: FastifyRequest) => {
  const r = Id.safeParse(req.params);
  return r.success ? r.data.id : "00000000-0000-0000-0000-000000000000";
};

export function consentRoutes(r: FastifyInstance, deps: ServiceDeps, res: Res): void {
  // ---- Per child ------------------------------------------------------------------------------------------
  r.get("/api/v1/students/:id/consents", res("student"), async (req) =>
    getStudentConsents(deps, ctx(req), idOf(req)),
  );
  r.post("/api/v1/students/:id/consents", res("student"), async (req, reply) => {
    const id = idOf(req);
    await assertChildAccess(deps.db, ctx(req), id, "consent.record");
    const body = RecordConsentRequest.parse(req.body);
    return reply.code(201).send(await recordConsent(deps, ctx(req), id, body, meta(req)));
  });
  r.post("/api/v1/students/:id/consent-withdrawals", res("student"), async (req, reply) => {
    const id = idOf(req);
    await assertChildAccess(deps.db, ctx(req), id, "consent.record");
    const body = WithdrawConsentRequest.parse(req.body);
    const out = await recordWithdrawal(deps, ctx(req), id, body, meta(req));
    return reply.code(201).send(out);
  });
  r.post("/api/v1/students/:id/intake/verify-and-consent", res("student"), async (req, reply) => {
    const id = idOf(req);
    await assertRole(deps.db, ctx(req), "guardian.verify_relationship");
    await assertChildAccess(deps.db, ctx(req), id, "consent.record");
    const body = IntakeVerifyAndConsentRequest.parse(req.body);
    return reply.code(201).send(await verifyAndRecordConsent(deps, ctx(req), id, body, meta(req)));
  });

  // FR-027, FR-027b: V1 verification of one relationship (V2 / bulk locked at platform level).
  r.post("/api/v1/guardian-relationships/:id/verify", res("relationship"), async (req) => {
    const id = idOf(req);
    const c = ctx(req);
    await assertRole(deps.db, c, "guardian.verify_relationship");
    const directory = directoryOrDeny();
    const visible = await inConsentTx(deps.db, c, (trx) =>
      trx.selectFrom("guardian_relationships").select("student_id").where("id", "=", id).executeTakeFirst(),
    );
    if (!visible) {
      await auditDenied(deps.db, c, null, "guardian.verify_relationship");
      throw new AppError(404, "not_found", "Không tìm thấy");
    }
    const body = VerifyRelationshipRequest.parse(req.body);
    try {
      const out = await inConsentTx(deps.db, c, (trx) =>
        directory.verifyRelationship(trx, c, meta(req), id, null, body),
      );
      return {
        relationshipId: id,
        verificationStatus: "verified" as const,
        verificationMethod: body.method,
        verifiedAt: out.verifiedAt.toISOString(),
      };
    } catch (err) {
      if (err instanceof AppError && err.status === 404)
        await auditDenied(deps.db, c, visible.student_id, "guardian.verify_relationship");
      throw err;
    }
  });

  // ---- Purposes, form versions, outdated consents ---------------------------------------------------------
  r.get("/api/v1/consent/purposes", res("student"), async (req) => listPurposes(deps, ctx(req)));
  r.get("/api/v1/consent/form-versions", res("student"), async (req) => listFormVersions(deps, ctx(req)));
  r.post("/api/v1/consent/form-versions", res("student"), async (req, reply) => {
    await assertRole(deps.db, ctx(req), "consent.form.manage");
    const body = CreateConsentFormVersionRequest.parse(req.body);
    return reply.code(201).send(await createFormVersion(deps, ctx(req), body, meta(req)));
  });
  r.get("/api/v1/consent/outdated", res("student"), async (req) =>
    listOutdatedConsents(deps, ctx(req), OutdatedConsentsQuery.parse(req.query).formVersionId),
  );

  // ---- Data request register (FR-018a) --------------------------------------------------------------------
  r.get("/api/v1/data-requests", res("data_request"), async (req) =>
    listDataRequests(deps, ctx(req), DataRequestQuery.parse(req.query)),
  );
  r.post("/api/v1/data-requests", res("data_request"), async (req, reply) => {
    await assertRole(deps.db, ctx(req), "dsr.record");
    const body = CreateDataRequestRequest.parse(req.body);
    return reply.code(201).send(await createDataRequest(deps, ctx(req), body, meta(req)));
  });
  r.get("/api/v1/data-requests/:id/assignees", res("data_request"), async (req) =>
    listAssignees(deps, ctx(req), idOf(req)),
  );
  r.patch("/api/v1/data-requests/:id", res("data_request"), async (req) => {
    const id = idOf(req);
    await listAssignees(deps, ctx(req), id); // access check (404 + audit) before the body is parsed
    return updateDataRequest(deps, ctx(req), id, UpdateDataRequestRequest.parse(req.body), meta(req));
  });
  r.post("/api/v1/data-requests/:id/close", res("data_request"), async (req) => {
    const id = idOf(req);
    await listAssignees(deps, ctx(req), id);
    return closeDataRequest(deps, ctx(req), id, CloseDataRequestRequest.parse(req.body), meta(req));
  });
  r.get("/api/v1/settings/data-requests", res("data_request"), async (req) =>
    getDataRequestSettings(deps, ctx(req)),
  );
  r.put("/api/v1/settings/data-requests", res("data_request"), async (req) => {
    await assertRole(deps.db, ctx(req), "student_settings.manage");
    return updateDataRequestSettings(deps, ctx(req), DataRequestSettings.parse(req.body), meta(req));
  });
}

/**
 * /platform/organizations/{id}/data-controls (FR-027b, FR-069): platform context only (app_platform connection);
 * PUT needs a recent re-authentication, a reason and the typed confirmation. Register next to platformRoutes.
 */
export function consentPlatformRoutes(app: FastifyInstance, deps: ServiceDeps): void {
  app.register(async (r) => {
    r.addHook("preHandler", requirePlatformContext(deps));
    r.get("/api/v1/platform/organizations/:id/data-controls", async (req) =>
      getOrgDataControls(deps, idOf(req)),
    );
    r.put("/api/v1/platform/organizations/:id/data-controls", async (req) => {
      const auth = await requireAuth(deps, req);
      requireRecentAuth(auth, deps.clock.now());
      const id = idOf(req);
      const parsed = SetDataControlsRequest.safeParse(req.body);
      if (!parsed.success)
        throw ValidationError(
          parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        );
      const body = parsed.data;
      return setOrgDataControls(deps, { userId: auth.user.id, ip: req.ip, requestId: req.id }, id, body);
    });
  });
}
