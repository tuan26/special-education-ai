import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashPassword } from "../../src/modules/identity/index.ts";
import { requireTenantContext } from "../../src/modules/tenancy/index.ts";
import { dbAs } from "../support/db.ts";
import { createOrg, type OrgFixture } from "../support/fixtures.ts";
import { Browser, createTestApp } from "../support/http.ts";

// TC-42/43/44 (API part), FR-022b, FR-014: context comes only from the session; fail closed.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
const PASSWORD = "Mật khẩu thử nghiệm 2026";
let org: OrgFixture;
let other: OrgFixture;
const emailOf = async (id: string) =>
  (await admin.selectFrom("users").select("email").where("id", "=", id).executeTakeFirstOrThrow()).email!;

beforeAll(async () => {
  org = await createOrg(admin, "GuardA");
  other = await createOrg(admin, "GuardB");
  const h = await hashPassword(PASSWORD);
  await admin
    .updateTable("users")
    .set({ password_hash: h })
    .where("id", "in", [org.teacherAUserId, org.managerAUserId])
    .execute();
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

async function setup(userId: string, role: string, orgId = org.orgId) {
  const { app, clock } = await createTestApp(appDb);
  app.register(async (r) => {
    r.addHook("preHandler", requireTenantContext({ db: appDb, clock }));
    r.get("/api/v1/_test/whoami", async (req) => ({
      org: req.tenant!.organizationId,
      role: req.tenant!.activeRole,
    }));
    r.post("/api/v1/_test/echo", async (req) => ({ org: req.tenant!.organizationId, body: req.body }));
  });
  const b = new Browser(app);
  expect((await b.login(await emailOf(userId), PASSWORD)).statusCode).toBe(200);
  await admin
    .updateTable("sessions")
    .set({ active_organization_id: orgId, active_role: role })
    .where("user_id", "=", userId)
    .where("revoked_at", "is", null)
    .execute();
  return b;
}

describe("tenant guard on HTTP routes", () => {
  it("uses the organization from the session", async () => {
    const b = await setup(org.teacherAUserId, "teacher");
    expect((await b.get("/api/v1/_test/whoami")).json()).toEqual({ org: org.orgId, role: "teacher" });
  });

  it("rejects a client-supplied organization id that differs from the session, and audits it", async () => {
    const b = await setup(org.teacherAUserId, "teacher");
    const res = await b.post("/api/v1/_test/echo", { organizationId: other.orgId, name: "x" });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe("tenant_context_mismatch");
    const q = await b.get(`/api/v1/_test/whoami?orgId=${other.orgId}`);
    expect(q.json().code).toBe("tenant_context_mismatch");
    const audit = await admin
      .selectFrom("audit_events")
      .select("action")
      .where("organization_id", "=", org.orgId)
      .where("action", "=", "tenant.context_rejected")
      .execute();
    expect(audit.length).toBeGreaterThanOrEqual(2);
  });

  it("fails closed without context, for a role the user does not hold, or for another organization", async () => {
    const none = await setup(org.teacherAUserId, "teacher");
    await admin
      .updateTable("sessions")
      .set({ active_organization_id: null, active_role: null })
      .where("user_id", "=", org.teacherAUserId)
      .execute();
    expect((await none.get("/api/v1/_test/whoami")).json().code).toBe("tenant_context_required");

    const wrongRole = await setup(org.teacherAUserId, "owner");
    expect((await wrongRole.get("/api/v1/_test/whoami")).json().code).toBe("tenant_context_required");

    const foreignOrg = await setup(org.teacherAUserId, "teacher", other.orgId);
    expect((await foreignOrg.get("/api/v1/_test/whoami")).json().code).toBe("tenant_context_required");
  });

  it("revoking the role takes effect on the next request", async () => {
    const b = await setup(org.teacherAUserId, "teacher");
    expect((await b.get("/api/v1/_test/whoami")).statusCode).toBe(200);
    await admin
      .updateTable("memberships")
      .set({ status: "deactivated" })
      .where("user_id", "=", org.teacherAUserId)
      .where("organization_id", "=", org.orgId)
      .execute();
    expect((await b.get("/api/v1/_test/whoami")).json().code).toBe("tenant_context_required");
    await admin
      .updateTable("memberships")
      .set({ status: "active" })
      .where("user_id", "=", org.teacherAUserId)
      .where("organization_id", "=", org.orgId)
      .execute();
  });

  it("branch manager without verified MFA is refused (mfa_required)", async () => {
    const b = await setup(org.managerAUserId, "branch_manager");
    expect((await b.get("/api/v1/_test/whoami")).json().code).toBe("mfa_required");
  });

  it("unauthenticated requests get 401", async () => {
    const { app, clock } = await createTestApp(appDb);
    app.register(async (r) => {
      r.addHook("preHandler", requireTenantContext({ db: appDb, clock }));
      r.get("/api/v1/_test/whoami", async () => ({}));
    });
    expect((await app.inject({ method: "GET", url: "/api/v1/_test/whoami" })).statusCode).toBe(401);
  });
});
