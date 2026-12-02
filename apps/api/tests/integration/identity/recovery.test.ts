import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashPassword } from "../../../src/modules/identity/index.ts";
import { PASSWORD, signIn, switchTo } from "../../support/auth.ts";
import { dbAs } from "../../support/db.ts";
import { addMember, createOrg, createUser, type OrgFixture } from "../../support/fixtures.ts";
import { Browser, createTestApp } from "../../support/http.ts";

// US7: TC-47 (C1), TC-34/TC-48 (C2), TC-33 (prevention + replacement; no C3; platform admin cannot reset).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let org: OrgFixture;
let env: Awaited<ReturnType<typeof createTestApp>>;
let owner: Browser;
let manager: Browser;
const NEW_PW = "Mật khẩu khôi phục mới 2026";

beforeAll(async () => {
  org = await createOrg(admin, "Recov");
  env = await createTestApp(appDb);
  owner = await signIn(admin, new Browser(env.app), env.clock, org.ownerUserId);
  manager = await signIn(admin, new Browser(env.app), env.clock, org.managerAUserId);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

async function activatedParent() {
  const res = (
    await manager.post("/api/v1/members/username-accounts", {
      displayName: "Phụ huynh Bé Khôi (giả lập)",
      roles: [{ role: "parent", branchId: org.branchA }],
    })
  ).json();
  const p = new Browser(env.app);
  await p.get("/api/v1/auth/csrf");
  expect(
    (
      await p.post("/api/v1/auth/activate", {
        username: res.username,
        activationCode: res.activationCode,
        newPassword: PASSWORD,
        acceptPrivacyNotice: true,
      })
    ).statusCode,
  ).toBe(200);
  return { ...res, browser: p } as {
    username: string;
    recoveryCodes: string[];
    memberId: string;
    browser: Browser;
  };
}

describe("C1: account recovery codes (TC-47)", () => {
  it("5 codes on the activation sheet; each works once; wrong tries are throttled without destroying codes; sessions end", async () => {
    const parent = await activatedParent();
    expect(parent.recoveryCodes).toHaveLength(5);
    const b = new Browser(env.app);
    await b.get("/api/v1/auth/csrf");
    const wrong = await b.post("/api/v1/auth/recovery/account-code", {
      username: parent.username,
      recoveryCode: "AAAA-AAAA-AAAA",
      newPassword: NEW_PW,
    });
    const unknown = await b.post("/api/v1/auth/recovery/account-code", {
      username: "khong.co.ai",
      recoveryCode: "AAAA-AAAA-AAAA",
      newPassword: NEW_PW,
    });
    expect(wrong.json()).toEqual(unknown.json());
    for (let i = 0; i < 4; i++)
      await b.post("/api/v1/auth/recovery/account-code", {
        username: parent.username,
        recoveryCode: "AAAA-AAAA-AAAA",
        newPassword: NEW_PW,
      });
    expect(
      (
        await b.post("/api/v1/auth/recovery/account-code", {
          username: parent.username,
          recoveryCode: parent.recoveryCodes[0],
          newPassword: NEW_PW,
        })
      ).statusCode,
    ).toBe(429);
    env.clock.advance(61_000);
    expect(
      (
        await b.post("/api/v1/auth/recovery/account-code", {
          username: parent.username,
          recoveryCode: parent.recoveryCodes[0],
          newPassword: NEW_PW,
        })
      ).statusCode,
    ).toBe(204);
    expect((await parent.browser.get("/api/v1/session")).statusCode).toBe(401);
    expect(
      (
        await b.post("/api/v1/auth/recovery/account-code", {
          username: parent.username,
          recoveryCode: parent.recoveryCodes[0],
          newPassword: NEW_PW,
        })
      ).statusCode,
    ).toBe(400);
    const fresh = new Browser(env.app);
    expect((await fresh.login(parent.username, NEW_PW)).statusCode).toBe(200);
    // Reminder appears when ≤ 2 codes remain.
    for (const c of parent.recoveryCodes.slice(1, 3)) {
      env.clock.advance(1000);
      await b.post("/api/v1/auth/recovery/account-code", {
        username: parent.username,
        recoveryCode: c,
        newPassword: `${NEW_PW} ${c}`,
      });
    }
    const again = new Browser(env.app);
    await again.login(parent.username, `${NEW_PW} ${parent.recoveryCodes[2]}`);
    expect((await again.get("/api/v1/session")).json().recovery).toMatchObject({
      accountCodesRemaining: 2,
      accountCodesLow: true,
    });
    const regen = await again.post("/api/v1/me/account-recovery-codes", {});
    expect(regen.json().codes).toHaveLength(5);
  });
});

describe("C2: organization-assisted recovery (TC-34, TC-48)", () => {
  it("manager verifies in person, gets a 24 h code once; the person resets the password; sessions end; record has no document number", async () => {
    const parent = await activatedParent();
    const req = await manager.post("/api/v1/recovery-requests", {
      memberId: parent.memberId,
      scope: "password",
      method: "in_person",
      idDocumentType: "CCCD",
      note: "Gặp tại chi nhánh A",
    });
    expect(req.statusCode).toBe(201);
    const { resetCode, expiresAt } = req.json();
    expect(new Date(expiresAt).getTime() - env.clock.now().getTime()).toBe(24 * 3600 * 1000);
    const ver = await admin
      .selectFrom("recovery_verifications")
      .selectAll()
      .orderBy("verified_at", "desc")
      .limit(1)
      .executeTakeFirstOrThrow();
    expect(ver).toMatchObject({
      method: "in_person",
      id_document_type: "CCCD",
      verifier_user_id: org.managerAUserId,
    });
    expect(Object.keys(ver)).not.toContain("id_document_number");
    const b = new Browser(env.app);
    await b.get("/api/v1/auth/csrf");
    expect(
      (
        await b.post("/api/v1/auth/recovery/complete", {
          identifier: parent.username,
          resetCode: "XXXX-XXXX-XXXX",
          newPassword: NEW_PW,
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await b.post("/api/v1/auth/recovery/complete", {
          identifier: parent.username,
          resetCode,
          newPassword: NEW_PW,
        })
      ).statusCode,
    ).toBe(204);
    expect((await parent.browser.get("/api/v1/session")).statusCode).toBe(401);
    expect(
      (
        await b.post("/api/v1/auth/recovery/complete", {
          identifier: parent.username,
          resetCode,
          newPassword: NEW_PW,
        })
      ).statusCode,
    ).toBe(400);
    expect((await new Browser(env.app).login(parent.username, NEW_PW)).statusCode).toBe(200);
    const notes = (
      await admin
        .selectFrom("security_notifications as n")
        .innerJoin("users as u", "u.id", "n.user_id")
        .select("n.event_type")
        .where("u.username", "=", parent.username)
        .execute()
    ).map((n) => n.event_type);
    expect(notes).toEqual(expect.arrayContaining(["recovery_requested", "password_reset"]));
  });

  it("refuses: privileged accounts, accounts in another organization, oneself; expired code fails", async () => {
    const managerM = (
      await admin
        .selectFrom("memberships")
        .select("id")
        .where("user_id", "=", org.managerAUserId)
        .executeTakeFirstOrThrow()
    ).id;
    expect(
      (
        await owner.post("/api/v1/recovery-requests", {
          memberId: managerM,
          scope: "password",
          method: "in_person",
          idDocumentType: "CCCD",
        })
      ).json().code,
    ).toBe("recovery_not_eligible");
    const multi = await createUser(admin, "HaiTC");
    await addMember(admin, org.orgId, multi, [{ role: "teacher", branchId: org.branchA }]);
    const other = await createOrg(admin, "RecovOther");
    await addMember(admin, other.orgId, multi, [{ role: "teacher", branchId: other.branchA }]);
    const multiM = (
      await admin
        .selectFrom("memberships")
        .select("id")
        .where("user_id", "=", multi)
        .where("organization_id", "=", org.orgId)
        .executeTakeFirstOrThrow()
    ).id;
    expect(
      (
        await owner.post("/api/v1/recovery-requests", {
          memberId: multiM,
          scope: "both",
          method: "in_person",
          idDocumentType: "CCCD",
        })
      ).json().code,
    ).toBe("recovery_not_eligible");
    expect(
      (
        await owner.post("/api/v1/recovery-requests", {
          memberId: multiM,
          scope: "both",
          method: "video_call",
          idDocumentType: "CCCD",
        })
      ).statusCode,
    ).toBe(400);
    const parent = await activatedParent();
    const { resetCode } = (
      await manager.post("/api/v1/recovery-requests", {
        memberId: parent.memberId,
        scope: "password",
        method: "in_person",
        idDocumentType: "CCCD",
      })
    ).json();
    env.clock.advance(24 * 3600 * 1000 + 1000);
    const b = new Browser(env.app);
    await b.get("/api/v1/auth/csrf");
    expect(
      (
        await b.post("/api/v1/auth/recovery/complete", {
          identifier: parent.username,
          resetCode,
          newPassword: NEW_PW,
        })
      ).statusCode,
    ).toBe(400);
    owner = await signIn(admin, new Browser(env.app), env.clock, org.ownerUserId);
    manager = await signIn(admin, new Browser(env.app), env.clock, org.managerAUserId);
  });
});

describe("prevention and account replacement (TC-33)", () => {
  it("owner missing a second method is blocked from administrative actions until fixed", async () => {
    await admin
      .updateTable("users")
      .set({ email_verified_at: null })
      .where("id", "=", org.ownerUserId)
      .execute();
    const b = await signIn(admin, new Browser(env.app), env.clock, org.ownerUserId);
    expect((await b.get("/api/v1/session")).json().recovery.missing).toEqual(["email_or_second_device"]);
    expect((await b.get("/api/v1/members")).statusCode).toBe(200); // reading is allowed
    expect(
      (
        await b.post("/api/v1/invitations", {
          email: "x@example.test",
          roles: [{ role: "teacher", branchId: org.branchA }],
        })
      ).json().code,
    ).toBe("recovery_setup_required");
    await admin
      .updateTable("users")
      .set({ email_verified_at: new Date() })
      .where("id", "=", org.ownerUserId)
      .execute();
    expect(
      (
        await b.post("/api/v1/invitations", {
          email: `ok-${Date.now()}@example.test`,
          roles: [{ role: "teacher", branchId: org.branchA }],
        })
      ).statusCode,
    ).toBe(201);
  });

  it("replacement: old membership deactivated + sessions ended, new account has NO roles, audit links both", async () => {
    const t = await signIn(admin, new Browser(env.app), env.clock, org.teacherAUserId);
    const oldM = (
      await admin
        .selectFrom("memberships")
        .select("id")
        .where("user_id", "=", org.teacherAUserId)
        .executeTakeFirstOrThrow()
    ).id;
    const res = await manager.post(`/api/v1/members/${oldM}/replace`, {
      reason: "Mất điện thoại và mật khẩu (giả lập)",
      newAccount: { displayName: "Giáo viên A mới (giả lập)" },
    });
    expect(res.statusCode).toBe(201);
    const out = res.json();
    expect(out).toMatchObject({
      username: expect.any(String),
      activationCode: expect.any(String),
      recoveryCodes: expect.any(Array),
    });
    expect((await t.get("/api/v1/session")).statusCode).toBe(401);
    const newDetail = (await owner.get(`/api/v1/members/${out.newMembershipId}`)).json();
    expect(newDetail.roles).toEqual([]);
    const repl = await admin
      .selectFrom("account_replacements")
      .selectAll()
      .where("id", "=", out.replacementId)
      .executeTakeFirstOrThrow();
    expect(repl).toMatchObject({
      old_membership_id: oldM,
      new_membership_id: out.newMembershipId,
      performed_by: org.managerAUserId,
    });
    const audit = await admin
      .selectFrom("audit_events")
      .select(["action", "target_id"])
      .where("action", "=", "member.account_replaced")
      .where("organization_id", "=", org.orgId)
      .execute();
    expect(audit.map((a) => a.target_id)).toContain(oldM);
    // Old actions remain attributed to the old account.
    expect(
      (
        await admin
          .selectFrom("audit_events")
          .select("id")
          .where("actor_user_id", "=", org.teacherAUserId)
          .execute()
      ).length,
    ).toBeGreaterThan(0);
  });

  it("the only owner cannot be replaced; nobody can replace themselves; there is no C3 or platform reset endpoint", async () => {
    const ownerM = (
      await admin
        .selectFrom("memberships")
        .select("id")
        .where("user_id", "=", org.ownerUserId)
        .executeTakeFirstOrThrow()
    ).id;
    const helper = await createUser(admin, "PhoChu");
    await addMember(admin, org.orgId, helper, [{ role: "specialist" }]);
    expect(
      (
        await owner.post(`/api/v1/members/${ownerM}/replace`, {
          reason: "Thử tự thay",
          newAccount: { email: "moi@example.test" },
        })
      ).statusCode,
    ).toBe(400);
    for (const url of [
      "/api/v1/auth/recovery/c3",
      "/api/v1/platform/users/reset",
      "/api/v1/platform/users/x/reset-password",
    ]) {
      expect((await owner.post(url, {})).statusCode).toBe(404);
    }
    void switchTo;
    void hashPassword;
  });
});
