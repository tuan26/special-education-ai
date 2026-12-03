import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signIn, switchTo } from "../../support/auth.ts";
import { dbAs } from "../../support/db.ts";
import { addMember, createOrg, createUser, type OrgFixture } from "../../support/fixtures.ts";
import { Browser, createTestApp } from "../../support/http.ts";

// TC-06, TC-10, TC-18 (FR-010, FR-010a, FR-020): no escalation, branch managers stay inside their branch,
// the last owner cannot be removed. All through the real HTTP API on real PostgreSQL.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let org: OrgFixture;
let other: OrgFixture;
let env: Awaited<ReturnType<typeof createTestApp>>;
let owner: Browser;
let manager: Browser;
const ids: Record<string, string> = {};

async function membershipOf(userId: string, orgId = org.orgId) {
  return (
    await admin
      .selectFrom("memberships")
      .select("id")
      .where("user_id", "=", userId)
      .where("organization_id", "=", orgId)
      .executeTakeFirstOrThrow()
  ).id;
}

beforeAll(async () => {
  org = await createOrg(admin, "RoleA");
  other = await createOrg(admin, "RoleB");
  env = await createTestApp(appDb);
  // Teacher in A only; teacher spanning A and B; specialist org-wide; a teacher of another organization.
  ids.teacherA = org.teacherAUserId;
  ids.teacherAB = await createUser(admin, "GvAB");
  await addMember(admin, org.orgId, ids.teacherAB, [
    { role: "teacher", branchId: org.branchA },
    { role: "teacher", branchId: org.branchB },
  ]);
  ids.specialistOrg = await createUser(admin, "CgToanTT");
  await addMember(admin, org.orgId, ids.specialistOrg, [{ role: "specialist" }]);
  owner = await signIn(admin, new Browser(env.app), env.clock, org.ownerUserId);
  manager = await signIn(admin, new Browser(env.app), env.clock, org.managerAUserId);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("branch manager limits (FR-010, FR-010a)", () => {
  it("cannot grant owner, branch manager, or roles in another branch", async () => {
    const m = await membershipOf(ids.teacherA!);
    for (const body of [
      { role: "owner" },
      { role: "branch_manager", branchId: org.branchA },
      { role: "teacher", branchId: org.branchB },
      { role: "specialist", branchId: null },
    ]) {
      const res = await manager.post(`/api/v1/members/${m}/roles`, body);
      expect(res.statusCode, JSON.stringify(body)).toBe(400);
    }
    expect(
      (await manager.post(`/api/v1/members/${m}/roles`, { role: "parent", branchId: org.branchA }))
        .statusCode,
    ).toBe(201);
  });

  it("cannot change or deactivate someone with a role outside the branch or an org-wide role", async () => {
    for (const u of [ids.teacherAB!, ids.specialistOrg!]) {
      const m = await membershipOf(u);
      expect((await manager.post(`/api/v1/members/${m}/deactivate`, {})).statusCode).toBe(404);
      expect(
        (await manager.post(`/api/v1/members/${m}/roles`, { role: "parent", branchId: org.branchA }))
          .statusCode,
      ).toBe(404);
    }
    expect(
      (await manager.post(`/api/v1/members/${await membershipOf(org.ownerUserId)}/deactivate`, {}))
        .statusCode,
    ).toBe(404);
  });

  it("cannot see or touch members of another organization (404, not 403)", async () => {
    const foreign = await membershipOf(other.teacherAUserId, other.orgId);
    expect((await manager.get(`/api/v1/members/${foreign}`)).statusCode).toBe(404);
    expect((await owner.post(`/api/v1/members/${foreign}/deactivate`, {})).statusCode).toBe(404);
  });

  it("member list for a manager contains only people with a role in the manager's branch", async () => {
    const list = (await manager.get("/api/v1/members?limit=100")).json();
    const users = list.items.map((i: { userId: string }) => i.userId);
    expect(users).toContain(ids.teacherA);
    expect(users).toContain(ids.teacherAB);
    expect(users).not.toContain(ids.specialistOrg);
    expect(users).not.toContain(org.ownerUserId);
  });
});

describe("last owner (FR-020)", () => {
  it("the only owner cannot be deactivated or lose the owner role; a second owner makes it possible", async () => {
    const ownerM = await membershipOf(org.ownerUserId);
    expect((await owner.post(`/api/v1/members/${ownerM}/deactivate`, {})).json().code).toBe("last_owner");
    const detail = (await owner.get(`/api/v1/members/${ownerM}`)).json();
    const ownerAssignment = detail.roles.find((r: { role: string }) => r.role === "owner").assignmentId;
    expect((await owner.delete(`/api/v1/members/${ownerM}/roles/${ownerAssignment}`)).json().code).toBe(
      "last_owner",
    );

    const specM = await membershipOf(ids.specialistOrg!);
    expect(
      (await owner.post(`/api/v1/members/${specM}/roles`, { role: "owner", branchId: null })).statusCode,
    ).toBe(201);
    expect(
      (
        await owner.delete(
          `/api/v1/members/${specM}/roles/${(await owner.get(`/api/v1/members/${specM}`)).json().roles.find((r: { role: string }) => r.role === "owner").assignmentId}`,
        )
      ).statusCode,
    ).toBe(204);
  });

  it("the database refuses removing the last owner even if the application check is bypassed", async () => {
    const ownerAssignment = await admin
      .selectFrom("role_assignments")
      .select("id")
      .where("organization_id", "=", org.orgId)
      .where("role", "=", "owner")
      .where("revoked_at", "is", null)
      .execute();
    expect(ownerAssignment).toHaveLength(1);
    await expect(
      appDb.transaction().execute(async (trx) => {
        const { sql } = await import("kysely");
        await sql`select set_config('app.org_id', ${org.orgId}, true)`.execute(trx);
        await trx
          .updateTable("role_assignments")
          .set({ revoked_at: new Date() })
          .where("id", "=", ownerAssignment[0]!.id)
          .execute();
      }),
    ).rejects.toThrow(/at least one active owner/);
  });
});

describe("deactivation (FR-015, TC-07)", () => {
  it("revokes the person's sessions immediately and reactivation restores access", async () => {
    const t = await signIn(admin, new Browser(env.app), env.clock, ids.teacherA!);
    // Teacher + parent (granted above) → two roles: the person picks the context explicitly.
    expect((await t.get("/api/v1/branches")).json().code).toBe("tenant_context_required");
    expect((await switchTo(t, org.orgId, "teacher")).statusCode).toBe(200);
    expect((await t.get("/api/v1/branches")).statusCode).toBe(200);
    const m = await membershipOf(ids.teacherA!);
    expect(
      (await manager.post(`/api/v1/members/${m}/deactivate`, { reason: "Nghỉ việc (giả lập)" })).statusCode,
    ).toBe(204);
    expect((await t.get("/api/v1/branches")).statusCode).toBe(401);
    const audit = await admin
      .selectFrom("audit_events")
      .select(["action", "branch_id"])
      .where("organization_id", "=", org.orgId)
      .where("action", "=", "membership.deactivated")
      .execute();
    expect(audit.length).toBe(1);
    expect((await manager.post(`/api/v1/members/${m}/reactivate`, {})).statusCode).toBe(204);
    const back = await signIn(admin, new Browser(env.app), env.clock, ids.teacherA!);
    await switchTo(back, org.orgId, "teacher");
    expect((await back.get("/api/v1/branches")).statusCode).toBe(200);
  });

  it("step-up: a stale authentication must re-authenticate before changing roles", async () => {
    env.clock.advance(16 * 60 * 1000);
    const res = await owner.post(`/api/v1/members/${await membershipOf(ids.teacherA!)}/roles`, {
      role: "parent",
      branchId: org.branchA,
    });
    expect(res.json().code).toBe("reauth_required");
  });
});
