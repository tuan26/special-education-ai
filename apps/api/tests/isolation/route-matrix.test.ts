import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TENANT_ROUTES } from "../../src/modules/tenancy/index.ts";
import { assertRouteResource, isRoute002, ROUTE_RESOURCES_002 } from "../../src/tenant-routes.ts";
import { signIn } from "../support/auth.ts";
import { dbAs } from "../support/db.ts";
import { twoOrgs, type IsolationOrg } from "../support/fixtures/two-orgs.ts";
import { Browser, createTestApp } from "../support/http.ts";
import { crossOrgResources, resourceSnapshot, type CrossOrgResources } from "../support/students-fixtures.ts";

// TC-04, TC-17, SC-003: every registered tenant route is exercised with identifiers of ANOTHER organization
// and of a branch outside the actor's scope. Nothing may succeed and nothing may change. The route list is
// generated from the routes actually registered, so a new endpoint is covered automatically.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let a: IsolationOrg;
let b: IsolationOrg;
let env: Awaited<ReturnType<typeof createTestApp>>;
let ownerA: Browser;
let managerA: Browser;
let resB: CrossOrgResources;
let resA: CrossOrgResources;

/** 001 routes keep their contract (no resource declaration); every other route with a parameter must declare one. */
const LEGACY_001_PREFIXES = ["/api/v1/branches", "/api/v1/members", "/api/v1/invitations", "/api/v1/org"];
const isLegacy001 = (url: string) => LEGACY_001_PREFIXES.some((p) => url === p || url.startsWith(`${p}/`));

const fill = (url: string, o: IsolationOrg, resource?: string | null) =>
  url.replace(":assignmentId", o.assignmentId).replace(/:id/, () => {
    if (resource) {
      const res = o === b ? resB : resA;
      return res[resource as keyof CrossOrgResources];
    }
    if (url.startsWith("/api/v1/branches")) return o.branchA;
    if (url.startsWith("/api/v1/invitations")) return o.invitationId;
    return o.memberIds[o.teacherAUserId]!;
  });

const BODY: Record<string, unknown> = {
  "POST /api/v1/branches/:id/deactivate": { reason: "x" },
  "POST /api/v1/branches/:id/activate": {},
  "PATCH /api/v1/branches/:id": { name: "Đổi tên trái phép", version: 1 },
  "POST /api/v1/members/:id/roles": { role: "parent", branchId: null },
  "POST /api/v1/members/:id/replace": {
    reason: "Thử truy cập chéo",
    newAccount: { displayName: "Không được tạo" },
  },
};

async function snapshot() {
  const [branches, roles, memberships, invitations] = await Promise.all([
    admin
      .selectFrom("branches")
      .select(["id", "name", "status", "version"])
      .where("organization_id", "=", b.orgId)
      .orderBy("id")
      .execute(),
    admin
      .selectFrom("role_assignments")
      .select(["id", "revoked_at"])
      .where("organization_id", "=", b.orgId)
      .orderBy("id")
      .execute(),
    admin
      .selectFrom("memberships")
      .select(["id", "status"])
      .where("organization_id", "=", b.orgId)
      .orderBy("id")
      .execute(),
    admin
      .selectFrom("invitations")
      .select(["id", "revoked_at"])
      .where("organization_id", "=", b.orgId)
      .orderBy("id")
      .execute(),
  ]);
  return JSON.stringify({
    branches,
    roles,
    memberships,
    invitations,
    resources: await resourceSnapshot(admin, b.orgId),
  });
}

beforeAll(async () => {
  ({ a, b } = await twoOrgs(admin, "Matrix"));
  resA = await crossOrgResources(admin, a);
  resB = await crossOrgResources(admin, b);
  env = await createTestApp(appDb);
  ownerA = await signIn(admin, new Browser(env.app), env.clock, a.ownerUserId);
  managerA = await signIn(admin, new Browser(env.app), env.clock, a.managerAUserId);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const routes = () =>
  [...new Map(TENANT_ROUTES.map((r) => [`${r.method} ${r.url}`, r])).values()].filter((r) =>
    r.url.includes(":id"),
  );

describe("route matrix", () => {
  it("discovers the tenant routes", () => {
    expect(routes().length).toBeGreaterThanOrEqual(10);
  });

  it("owner of org A cannot read or change any resource of org B (404, unchanged)", async () => {
    const before = await snapshot();
    for (const r of routes()) {
      const key = `${r.method} ${r.url}`;
      const res = await ownerA.request({
        method: r.method,
        url: fill(r.url, b, r.resource),
        payload: BODY[key] ?? {},
      });
      expect([404], `${key} → ${res.statusCode} ${res.body}`).toContain(res.statusCode);
    }
    // Body-addressed resources (no :id in the path) are checked the same way.
    const c2 = await ownerA.post("/api/v1/recovery-requests", {
      memberId: b.memberIds[b.teacherAUserId],
      scope: "password",
      method: "in_person",
      idDocumentType: "CCCD",
    });
    expect(c2.statusCode).toBe(404);
    expect(await snapshot()).toBe(before);
  });

  it("branch manager of A/branch A cannot reach branch B resources of the same organization", async () => {
    const outside: IsolationOrg = {
      ...a,
      branchA: a.branchB,
      memberIds: { ...a.memberIds, [a.teacherAUserId]: a.memberIds[a.specialistBUserId]! },
    };
    for (const r of routes()) {
      if (r.url.startsWith("/api/v1/invitations")) continue; // invitation of branch A is in scope by design
      const key = `${r.method} ${r.url}`;
      const res = await managerA.request({
        method: r.method,
        url: fill(r.url, outside),
        payload: BODY[key] ?? {},
      });
      expect(res.statusCode, `${key} → ${res.statusCode}`).toBeGreaterThanOrEqual(400);
      expect(res.statusCode).not.toBe(500);
    }
  });

  it("every 002 route (and every new parameterized route) declares a known resource (T035, SC-003)", () => {
    const all = [...new Map(TENANT_ROUTES.map((r) => [`${r.method} ${r.url}`, r])).values()];
    const mustDeclare = all.filter((r) => isRoute002(r.url) || (r.url.includes(":") && !isLegacy001(r.url)));
    expect(mustDeclare.length).toBeGreaterThanOrEqual(5);
    for (const r of mustDeclare)
      expect(ROUTE_RESOURCES_002 as readonly string[], `${r.method} ${r.url}`).toContain(r.resource);
    // Every declared kind has a cross-organization fixture.
    for (const kind of ROUTE_RESOURCES_002) expect(resB[kind], kind).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("the registration guard refuses a 002 route without a (known) resource", () => {
    expect(() => assertRouteResource("/api/v1/students/:id", undefined)).toThrow(
      /without a declared resource/,
    );
    expect(() => assertRouteResource("/api/v1/students/search", "branch")).toThrow(
      /without a declared resource/,
    );
    expect(() => assertRouteResource("/api/v1/students/:id", "student")).not.toThrow();
    expect(() => assertRouteResource("/api/v1/branches/:id", undefined)).not.toThrow(); // 001 contract unchanged
  });

  it("list endpoints never return rows of another organization", async () => {
    const lists = await Promise.all(
      ["/api/v1/branches", "/api/v1/members?limit=100", "/api/v1/invitations"].map((u) => ownerA.get(u)),
    );
    const text = lists.map((l) => l.body).join("\n");
    for (const id of [b.branchA, b.branchB, b.invitationId, ...Object.values(b.memberIds)])
      expect(text).not.toContain(id);
  });
});
