import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TENANT_ROUTES } from "../../src/modules/tenancy/index.ts";
import { signIn } from "../support/auth.ts";
import { dbAs } from "../support/db.ts";
import { twoOrgs, type IsolationOrg } from "../support/fixtures/two-orgs.ts";
import { Browser, createTestApp } from "../support/http.ts";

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

const fill = (url: string, o: IsolationOrg) =>
  url.replace(":assignmentId", o.assignmentId).replace(/:id/, () => {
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
  return JSON.stringify({ branches, roles, memberships, invitations });
}

beforeAll(async () => {
  ({ a, b } = await twoOrgs(admin, "Matrix"));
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
      const res = await ownerA.request({ method: r.method, url: fill(r.url, b), payload: BODY[key] ?? {} });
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

  it("list endpoints never return rows of another organization", async () => {
    const lists = await Promise.all(
      ["/api/v1/branches", "/api/v1/members?limit=100", "/api/v1/invitations"].map((u) => ownerA.get(u)),
    );
    const text = lists.map((l) => l.body).join("\n");
    for (const id of [b.branchA, b.branchB, b.invitationId, ...Object.values(b.memberIds)])
      expect(text).not.toContain(id);
  });
});
