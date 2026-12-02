import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PASSWORD, signIn, switchTo } from "../../support/auth.ts";
import { dbAs } from "../../support/db.ts";
import { createOrg, type OrgFixture } from "../../support/fixtures.ts";
import { Browser, createTestApp, linkToken } from "../../support/http.ts";

// TC-21 (branches), TC-27 (username accounts), TC-28 US2 part (manager must use MFA), invitations by a manager.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let org: OrgFixture;
let env: Awaited<ReturnType<typeof createTestApp>>;
let owner: Browser;
let manager: Browser;

beforeAll(async () => {
  org = await createOrg(admin, "Staff");
  env = await createTestApp(appDb);
  owner = await signIn(admin, new Browser(env.app), env.clock, org.ownerUserId);
  manager = await signIn(admin, new Browser(env.app), env.clock, org.managerAUserId);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("branches (FR-004, FR-005)", () => {
  it("owner creates with a unique name (case-insensitive), edits with version, deactivates keeping history", async () => {
    const created = await owner.post("/api/v1/branches", {
      name: "Cơ sở Thủ Đức",
      address: "Số 1 đường Giả Lập",
    });
    expect(created.statusCode).toBe(201);
    const id = created.json().id;
    expect((await owner.post("/api/v1/branches", { name: "cơ sở thủ đức" })).json().errors[0].path).toBe(
      "name",
    );
    const list = (await owner.get("/api/v1/branches")).json().items;
    const b = list.find((x: { id: string }) => x.id === id);
    expect(
      (
        await owner.patch(`/api/v1/branches/${id}`, { name: "Cơ sở Thủ Đức 2", version: b.version + 1 })
      ).json().code,
    ).toBe("conflict");
    expect(
      (await owner.patch(`/api/v1/branches/${id}`, { name: "Cơ sở Thủ Đức 2", version: b.version }))
        .statusCode,
    ).toBe(200);
    expect(
      (await owner.post(`/api/v1/branches/${id}/deactivate`, { reason: "Tạm dừng (giả lập)" })).json().status,
    ).toBe("inactive");
    expect(
      (await owner.get("/api/v1/branches?status=inactive")).json().items.map((x: { id: string }) => x.id),
    ).toContain(id);
  });

  it("branch manager sees and edits only their branch, cannot create or change status", async () => {
    const items = (await manager.get("/api/v1/branches")).json().items;
    expect(items.map((x: { id: string }) => x.id)).toEqual([org.branchA]);
    expect(items[0].managers.map((m: { userId: string }) => m.userId)).toContain(org.managerAUserId);
    expect((await manager.post("/api/v1/branches", { name: "Chi nhánh lạ" })).statusCode).toBe(404);
    expect(
      (await manager.patch(`/api/v1/branches/${org.branchB}`, { name: "X", version: 1 })).statusCode,
    ).toBe(404);
    expect(
      (
        await manager.patch(`/api/v1/branches/${org.branchA}`, {
          phone: "0900000000",
          version: items[0].version,
        })
      ).statusCode,
    ).toBe(200);
    expect((await manager.post(`/api/v1/branches/${org.branchA}/deactivate`, {})).statusCode).toBe(404);
  });

  it("owner appoints a branch manager for a branch (FR-005)", async () => {
    const m = (
      await admin
        .selectFrom("memberships")
        .select("id")
        .where("user_id", "=", org.teacherAUserId)
        .executeTakeFirstOrThrow()
    ).id;
    expect(
      (await owner.post(`/api/v1/members/${m}/roles`, { role: "branch_manager", branchId: org.branchB }))
        .statusCode,
    ).toBe(201);
    const b = (await owner.get("/api/v1/branches"))
      .json()
      .items.find((x: { id: string }) => x.id === org.branchB);
    expect(b.managers.map((x: { userId: string }) => x.userId)).toContain(org.teacherAUserId);
  });
});

describe("username accounts (FR-011, TC-27)", () => {
  it("manager creates a parent account; code shown once, works once within 72 h, forces a new password", async () => {
    const res = await manager.post("/api/v1/members/username-accounts", {
      displayName: "Phụ huynh Bé An (giả lập)",
      roles: [{ role: "parent", branchId: org.branchA }],
    });
    expect(res.statusCode).toBe(201);
    const { username, activationCode, memberId } = res.json();
    expect(username).toMatch(/^[a-z0-9._-]{4,32}$/);
    expect(activationCode).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(JSON.stringify((await manager.get(`/api/v1/members/${memberId}`)).json())).not.toContain(
      activationCode,
    );
    expect((await manager.get(`/api/v1/members/${memberId}`)).json()).toMatchObject({
      status: "invited",
      pendingActivation: { expiresAt: expect.any(String) },
    });

    const p = new Browser(env.app);
    await p.get("/api/v1/auth/csrf");
    expect((await p.login(username, PASSWORD)).statusCode).toBe(401); // no password yet
    const body = {
      username,
      activationCode: activationCode.toLowerCase().replace("-", " "),
      newPassword: PASSWORD,
      acceptPrivacyNotice: true,
    };
    const act = await p.post("/api/v1/auth/activate", body);
    expect(act.statusCode).toBe(200);
    expect((await p.get("/api/v1/session")).json()).toMatchObject({
      activeRole: "parent",
      user: { username },
    });
    expect((await new Browser(env.app).request({ method: "GET", url: "/api/v1/auth/csrf" })).statusCode).toBe(
      200,
    );
    const again = new Browser(env.app);
    await again.get("/api/v1/auth/csrf");
    expect((await again.post("/api/v1/auth/activate", body)).statusCode).toBe(400);
  });

  it("an expired code fails; resend issues a new code and revokes the old one", async () => {
    const res = (
      await owner.post("/api/v1/members/username-accounts", {
        displayName: "Giáo viên Hòa (giả lập)",
        username: `gv.hoa${Date.now() % 10000}`,
        roles: [{ role: "teacher", branchId: org.branchA }],
      })
    ).json();
    env.clock.advance(72 * 3600 * 1000 + 1000);
    const p = new Browser(env.app);
    await p.get("/api/v1/auth/csrf");
    const body = {
      username: res.username,
      activationCode: res.activationCode,
      newPassword: PASSWORD,
      acceptPrivacyNotice: true,
    };
    expect((await p.post("/api/v1/auth/activate", body)).statusCode).toBe(400);
    env.clock.advance(-(72 * 3600 * 1000 + 1000));
    await signIn(admin, owner, env.clock, org.ownerUserId); // refresh step-up/auth after time travel
    const inv = (await owner.get("/api/v1/invitations"))
      .json()
      .items.find((i: { username: string }) => i.username === res.username);
    const resent = (await owner.post(`/api/v1/invitations/${inv.id}/resend`, {})).json();
    expect(resent.activationCode).not.toBe(res.activationCode);
    expect((await p.post("/api/v1/auth/activate", body)).statusCode).toBe(400);
    expect(
      (await p.post("/api/v1/auth/activate", { ...body, activationCode: resent.activationCode })).statusCode,
    ).toBe(200);
  });

  it("wrong codes are throttled per username but never destroy the code before 20 attempts (FR-018)", async () => {
    const res = (
      await owner.post("/api/v1/members/username-accounts", {
        displayName: "Phụ huynh Bé Minh (giả lập)",
        roles: [{ role: "parent", branchId: org.branchA }],
      })
    ).json();
    const p = new Browser(env.app);
    await p.get("/api/v1/auth/csrf");
    const body = {
      username: res.username,
      activationCode: "AAAA-AAAA",
      newPassword: PASSWORD,
      acceptPrivacyNotice: true,
    };
    for (let i = 0; i < 5; i++) expect((await p.post("/api/v1/auth/activate", body)).statusCode).toBe(400);
    expect(
      (await p.post("/api/v1/auth/activate", { ...body, activationCode: res.activationCode })).statusCode,
    ).toBe(429);
    env.clock.advance(61_000);
    expect(
      (await p.post("/api/v1/auth/activate", { ...body, activationCode: res.activationCode })).statusCode,
    ).toBe(200);
  });

  it("managers cannot create specialist username accounts; usernames are unique system-wide", async () => {
    expect(
      (
        await owner.post("/api/v1/members/username-accounts", {
          displayName: "X",
          roles: [{ role: "specialist", branchId: null }],
        })
      ).statusCode,
    ).toBe(400);
    const name = `trung.ten${Date.now() % 100000}`;
    expect(
      (
        await owner.post("/api/v1/members/username-accounts", {
          displayName: "A",
          username: name,
          roles: [{ role: "teacher", branchId: org.branchA }],
        })
      ).statusCode,
    ).toBe(201);
    const dup = await owner.post("/api/v1/members/username-accounts", {
      displayName: "B",
      username: name,
      roles: [{ role: "teacher", branchId: org.branchA }],
    });
    expect(dup.json().errors[0].path).toBe("username");
  });
});

describe("email invitations by a branch manager", () => {
  it("invites a specialist into the branch; the person activates and lands in the right context", async () => {
    const email = `cg-${Date.now()}@example.test`;
    const res = await manager.post("/api/v1/invitations", {
      email,
      roles: [{ role: "specialist", branchId: org.branchA }],
    });
    expect(res.statusCode).toBe(201);
    expect((await env.drain()).every((o) => o.status === "done")).toBe(true);
    const token = linkToken(env.email.outbox, email);
    const p = new Browser(env.app);
    await p.get("/api/v1/auth/csrf");
    expect(
      (
        await p.post("/api/v1/auth/activate", {
          token,
          displayName: "Chuyên gia Mai (giả lập)",
          newPassword: PASSWORD,
          acceptPrivacyNotice: true,
        })
      ).json(),
    ).toEqual({ mfaRequired: false, mfaSetupRequired: false });
    expect((await p.get("/api/v1/session")).json()).toMatchObject({
      activeRole: "specialist",
      scopes: [{ kind: "branch", branchId: org.branchA }],
    });
    expect(
      (await manager.post("/api/v1/invitations", { email: `x${email}`, roles: [{ role: "owner" }] }))
        .statusCode,
    ).toBe(400);
  });
});

describe("MFA for branch managers (TC-28 US2)", () => {
  it("a branch manager without MFA cannot use management endpoints", async () => {
    const fresh = await createOrg(admin, "MfaMgr");
    const b = new Browser(env.app);
    const email = (
      await admin
        .selectFrom("users")
        .select("email")
        .where("id", "=", fresh.managerAUserId)
        .executeTakeFirstOrThrow()
    ).email!;
    const { hashPassword } = await import("../../../src/modules/identity/index.ts");
    await admin
      .updateTable("users")
      .set({ password_hash: await hashPassword(PASSWORD) })
      .where("id", "=", fresh.managerAUserId)
      .execute();
    expect((await b.login(email, PASSWORD)).json().mfaSetupRequired).toBe(true);
    expect((await b.get("/api/v1/members")).json().code).toBe("mfa_required");
    expect((await switchTo(b, fresh.orgId, "branch_manager")).json().code).toBe("mfa_required");
  });
});
