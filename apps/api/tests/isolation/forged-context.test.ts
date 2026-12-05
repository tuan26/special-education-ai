import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TENANT_ROUTES } from "../../src/modules/tenancy/index.ts";
import { isRoute002 } from "../../src/tenant-routes.ts";
import { signIn } from "../support/auth.ts";
import { dbAs } from "../support/db.ts";
import { twoOrgs, type IsolationOrg } from "../support/fixtures/two-orgs.ts";
import { Browser, createTestApp } from "../support/http.ts";
import { crossOrgResources, resourceSnapshot, type CrossOrgResources } from "../support/students-fixtures.ts";

// TC-44 (FR-022b): a client-supplied organization id that differs from the session context is rejected on
// EVERY tenant route, whether it comes in the query, the body or the X-Organization-Id header; it is audited.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let a: IsolationOrg;
let b: IsolationOrg;
let ownerA: Browser;
let managerA: Browser;
let resA: CrossOrgResources;

beforeAll(async () => {
  ({ a, b } = await twoOrgs(admin, "Forge"));
  resA = await crossOrgResources(admin, a);
  const env = await createTestApp(appDb);
  ownerA = await signIn(admin, new Browser(env.app), env.clock, a.ownerUserId);
  managerA = await signIn(admin, new Browser(env.app), env.clock, a.managerAUserId);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("forged organization context", () => {
  it("is rejected on every tenant route and channel", async () => {
    const routes = [...new Map(TENANT_ROUTES.map((r) => [`${r.method} ${r.url}`, r])).values()];
    expect(routes.length).toBeGreaterThanOrEqual(15);
    const before = await admin
      .selectFrom("audit_events")
      .select("id")
      .where("organization_id", "=", a.orgId)
      .where("action", "=", "tenant.context_rejected")
      .execute();
    let attempts = 0;
    for (const r of routes) {
      const url = r.url.replace(":assignmentId", a.assignmentId).replace(":id", a.branchA);
      const sep = url.includes("?") ? "&" : "?";
      const variants = [
        { url: `${url}${sep}orgId=${b.orgId}`, payload: {} },
        { url, headers: { "x-organization-id": b.orgId }, payload: {} },
        ...(r.method === "GET" ? [] : [{ url, payload: { organizationId: b.orgId, name: "x" } }]),
      ];
      for (const v of variants) {
        const res = await ownerA.request({ method: r.method, ...v });
        attempts++;
        expect(res.statusCode, `${r.method} ${v.url}`).toBe(403);
        expect(res.json().code).toBe("tenant_context_mismatch");
      }
    }
    const after = await admin
      .selectFrom("audit_events")
      .select("id")
      .where("organization_id", "=", a.orgId)
      .where("action", "=", "tenant.context_rejected")
      .execute();
    expect(after.length - before.length).toBe(attempts);
  });

  it("the session's own organization id in the payload is accepted (not a forgery)", async () => {
    expect((await ownerA.get(`/api/v1/branches?orgId=${a.orgId}`)).statusCode).toBe(200);
  });
});

// T008 (route part, TC-06, Constitution VI): a forged SERVER-SIDE context — organization without membership, or an
// active role the user does not hold — is refused on every 002 route before any handler runs; nothing changes.
describe("forged session context on 002 routes", () => {
  const routes002 = () =>
    [...new Map(TENANT_ROUTES.map((r) => [`${r.method} ${r.url}`, r])).values()].filter(
      (r) => isRoute002(r.url) || r.resource !== null,
    );
  const setSession = (orgId: string, role: string) =>
    admin
      .updateTable("sessions")
      .set({ active_organization_id: orgId, active_role: role })
      .where("user_id", "=", a.managerAUserId)
      .where("revoked_at", "is", null)
      .execute();

  it("org without membership, or a role not held → 403 tenant_context_required, data unchanged", async () => {
    expect(routes002().length).toBeGreaterThanOrEqual(5);
    const before = [await resourceSnapshot(admin, a.orgId), await resourceSnapshot(admin, b.orgId)];
    const forgeries: [string, string][] = [
      [b.orgId, "branch_manager"], // organization where the user has no membership
      [a.orgId, "owner"], // role the user does not hold in its own organization
      [a.orgId, "specialist"],
    ];
    try {
      for (const [orgId, role] of forgeries) {
        await setSession(orgId, role);
        for (const r of routes002()) {
          const url = r.url.replace(/:id/, () =>
            r.resource ? resA[r.resource as keyof CrossOrgResources] : resA.student,
          );
          const res = await managerA.request({ method: r.method, url, payload: {} });
          expect(res.statusCode, `${orgId === b.orgId ? "foreign org" : role} ${r.method} ${url}`).toBe(403);
          expect(res.json().code).toBe("tenant_context_required");
        }
      }
    } finally {
      await setSession(a.orgId, "branch_manager");
    }
    expect([await resourceSnapshot(admin, a.orgId), await resourceSnapshot(admin, b.orgId)]).toEqual(before);
    // Restored real context works again.
    expect((await managerA.get("/api/v1/me/notifications")).statusCode).toBe(200);
  });
});
