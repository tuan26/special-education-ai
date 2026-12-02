import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signIn } from "../../support/auth.ts";
import { dbAs } from "../../support/db.ts";
import { createOrg, type OrgFixture } from "../../support/fixtures.ts";
import { Browser, createTestApp } from "../../support/http.ts";
import { TENANT_ROUTES } from "../../../src/modules/tenancy/index.ts";

// TC-36 (FR-026–FR-028): view/filter; branch manager limited to own branch; no update/delete endpoint exists.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let org: OrgFixture;
let env: Awaited<ReturnType<typeof createTestApp>>;
let owner: Browser;
let manager: Browser;

beforeAll(async () => {
  org = await createOrg(admin, "AuditView");
  env = await createTestApp(appDb);
  owner = await signIn(admin, new Browser(env.app), env.clock, org.ownerUserId);
  manager = await signIn(admin, new Browser(env.app), env.clock, org.managerAUserId);
  await owner.patch(`/api/v1/branches/${org.branchA}`, { phone: "0911111111", version: 1 });
  await owner.patch(`/api/v1/branches/${org.branchB}`, { phone: "0922222222", version: 1 });
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("audit view", () => {
  it("owner sees the organization with all FR-027 fields, filters by action/actor/branch/time and pages", async () => {
    const all = (await owner.get("/api/v1/audit-events?limit=100")).json();
    const upd = all.items.filter((e: { action: string }) => e.action === "branch.updated");
    expect(upd).toHaveLength(2);
    expect(upd[0]).toMatchObject({
      actorUserId: org.ownerUserId,
      actorName: expect.any(String),
      outcome: "success",
      targetType: "branch",
      before: { phone: null },
      after: { phone: expect.any(String) },
      requestId: expect.any(String),
    });
    expect(
      (await owner.get(`/api/v1/audit-events?action=branch.&branchId=${org.branchA}`)).json().items,
    ).toHaveLength(1);
    expect(
      (await owner.get(`/api/v1/audit-events?actorId=${org.managerAUserId}`))
        .json()
        .items.every((e: { actorUserId: string }) => e.actorUserId === org.managerAUserId),
    ).toBe(true);
    expect((await owner.get(`/api/v1/audit-events?from=2099-01-01`)).json().items).toHaveLength(0);
    const p1 = (await owner.get("/api/v1/audit-events?limit=1")).json();
    const p2 = (await owner.get(`/api/v1/audit-events?limit=1&cursor=${p1.nextCursor}`)).json();
    expect(p2.items[0].seq).toBeLessThan(p1.items[0].seq);
  });

  it("branch manager sees only events of their branch; teacher cannot read the log", async () => {
    const items = (await manager.get("/api/v1/audit-events?limit=100")).json().items;
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((e: { branchId: string }) => e.branchId === org.branchA)).toBe(true);
    expect(items.every((e: { ipAddress: unknown }) => e.ipAddress === null)).toBe(true);
    const teacher = await signIn(admin, new Browser(env.app), env.clock, org.teacherAUserId);
    expect((await teacher.get("/api/v1/audit-events")).statusCode).toBe(404);
  });

  it("no route can modify or delete audit events", async () => {
    const auditRoutes = TENANT_ROUTES.filter((r) => r.url.includes("audit"));
    expect(auditRoutes.every((r) => r.method === "GET")).toBe(true);
    for (const method of ["DELETE", "PATCH", "PUT"] as const) {
      expect((await owner.request({ method, url: "/api/v1/audit-events" })).statusCode).toBe(404);
    }
  });
});
