import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PASSWORD, signIn, switchTo } from "../../support/auth.ts";
import { dbAs } from "../../support/db.ts";
import { addMember, createOrg, createUser, type OrgFixture } from "../../support/fixtures.ts";
import { Browser, createTestApp, linkToken } from "../../support/http.ts";
import { hashPassword } from "../../../src/modules/identity/index.ts";

// US4: TC-08 (password reset), TC-09/TC-50 (lockout + unlock), TC-29/TC-51 (session policy by org/role),
// TC-32/TC-49 (security notifications, new device), TC-35 (own sessions).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let org: OrgFixture;
let env: Awaited<ReturnType<typeof createTestApp>>;
const emailOf = async (id: string) =>
  (await admin.selectFrom("users").select("email").where("id", "=", id).executeTakeFirstOrThrow()).email!;
const notes = async (userId: string) =>
  (
    await admin
      .selectFrom("security_notifications")
      .select("event_type")
      .where("user_id", "=", userId)
      .execute()
  ).map((n) => n.event_type);

beforeAll(async () => {
  org = await createOrg(admin, "Life");
  env = await createTestApp(appDb);
  await admin
    .updateTable("users")
    .set({ password_hash: await hashPassword(PASSWORD) })
    .where("id", "=", org.teacherAUserId)
    .execute();
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("password reset by e-mail (TC-08)", () => {
  it("answers identically for known and unknown addresses; link is single-use, 30 min, ends all sessions", async () => {
    const email = await emailOf(org.teacherAUserId);
    const live = await signIn(admin, new Browser(env.app), env.clock, org.teacherAUserId);
    const b = new Browser(env.app);
    await b.get("/api/v1/auth/csrf");
    const known = await b.post("/api/v1/auth/password/forgot", { email });
    const unknown = await b.post("/api/v1/auth/password/forgot", { email: "khong-co@example.test" });
    expect([known.statusCode, unknown.statusCode]).toEqual([202, 202]);
    expect(known.body).toBe(unknown.body);
    await env.drain();
    const token = linkToken(env.email.outbox, email);
    expect(env.email.outbox.filter((m) => m.to === "khong-co@example.test")).toHaveLength(0);

    const newPassword = "Một mật khẩu mới hoàn toàn 2026";
    expect(
      (await b.post("/api/v1/auth/password/reset", { token, newPassword: "matkhau123" })).json().errors[0]
        .path,
    ).toBe("newPassword");
    expect((await b.post("/api/v1/auth/password/reset", { token, newPassword })).statusCode).toBe(204);
    expect((await b.post("/api/v1/auth/password/reset", { token, newPassword })).statusCode).toBe(400);
    expect((await live.get("/api/v1/session")).statusCode).toBe(401);
    expect((await new Browser(env.app).login(email, newPassword)).statusCode).toBe(200);
    expect(await notes(org.teacherAUserId)).toContain("password_reset");
    await admin
      .updateTable("users")
      .set({ password_hash: await hashPassword(PASSWORD) })
      .where("id", "=", org.teacherAUserId)
      .execute();
  });

  it("links expire after 30 minutes", async () => {
    const email = await emailOf(org.teacherAUserId);
    const b = new Browser(env.app);
    await b.get("/api/v1/auth/csrf");
    env.clock.advance(61 * 60_000); // new throttle window
    await b.post("/api/v1/auth/password/forgot", { email });
    await env.drain();
    const token = linkToken(env.email.outbox, email);
    env.clock.advance(31 * 60_000);
    expect(
      (await b.post("/api/v1/auth/password/reset", { token, newPassword: "Một mật khẩu mới hoàn toàn 2026" }))
        .statusCode,
    ).toBe(400);
  });
});

describe("distributed lockout and e-mail unlock (TC-09, TC-50)", () => {
  it("locks after 3 failing sources, e-mails an unlock link, unlocks from a brand-new device", async () => {
    const userId = await createUser(admin, "Khoa");
    await admin
      .updateTable("users")
      .set({ password_hash: await hashPassword(PASSWORD) })
      .where("id", "=", userId)
      .execute();
    await addMember(admin, org.orgId, userId, [{ role: "teacher", branchId: org.branchA }]);
    const email = await emailOf(userId);
    for (let i = 0; i < 3; i++) await new Browser(env.app).login(email, "sai mật khẩu nhé");
    expect((await new Browser(env.app).login(email, PASSWORD)).statusCode).toBe(429);
    expect(await notes(userId)).toContain("account_locked");
    await env.drain();
    const token = linkToken(env.email.outbox, email);
    expect(env.email.outbox.some((m) => m.to === email && m.subject.includes("Thông báo bảo mật"))).toBe(
      true,
    );
    const b = new Browser(env.app);
    await b.get("/api/v1/auth/csrf");
    expect((await b.post("/api/v1/auth/unlock", { token })).statusCode).toBe(204);
    expect((await b.post("/api/v1/auth/unlock", { token })).statusCode).toBe(400);
    expect((await new Browser(env.app).login(email, PASSWORD)).statusCode).toBe(200);
  });
});

describe("session lifetime by organization and role (TC-29, TC-51)", () => {
  it("strictest role of the CHOSEN organization; org may disable remember-device and only shorten", async () => {
    const userId = await createUser(admin, "NhieuTC");
    await admin
      .updateTable("users")
      .set({ password_hash: await hashPassword(PASSWORD) })
      .where("id", "=", userId)
      .execute();
    const strict = await createOrg(admin, "Strict");
    await admin
      .updateTable("organizations")
      .set({ session_policy: JSON.stringify({ allowRememberDevice: false, maxIdleSeconds: 3600 }) })
      .where("id", "=", strict.orgId)
      .execute();
    await addMember(admin, org.orgId, userId, [{ role: "teacher", branchId: org.branchA }]);
    await addMember(admin, strict.orgId, userId, [{ role: "teacher", branchId: strict.branchA }]);
    const b = new Browser(env.app);
    await b.login(await emailOf(userId), PASSWORD, true);
    const session = async () =>
      admin
        .selectFrom("sessions")
        .select(["idle_timeout_seconds", "remember_device", "access_token_hash"])
        .where("user_id", "=", userId)
        .where("revoked_at", "is", null)
        .executeTakeFirstOrThrow();
    expect((await session()).remember_device).toBe(true);
    expect((await b.get("/api/v1/session")).json()).toMatchObject({
      activeOrg: null,
      roles: [expect.anything(), expect.anything()],
    });
    const before = await session();
    expect((await switchTo(b, org.orgId, "teacher")).statusCode).toBe(200);
    expect((await session()).idle_timeout_seconds).toBe(7 * 86400);
    expect((await session()).access_token_hash.equals(before.access_token_hash)).toBe(false);
    expect((await switchTo(b, strict.orgId, "teacher")).statusCode).toBe(200);
    const s = await session();
    expect(s).toMatchObject({ idle_timeout_seconds: 3600, remember_device: false });
  });
});

describe("security notifications and devices (TC-32, TC-49) and own sessions (TC-35)", () => {
  it("first device: audited, no alert; second device: alert + e-mail; list/read notifications; revoke sessions", async () => {
    const userId = await createUser(admin, "ThietBi");
    await admin
      .updateTable("users")
      .set({ password_hash: await hashPassword(PASSWORD) })
      .where("id", "=", userId)
      .execute();
    await addMember(admin, org.orgId, userId, [{ role: "teacher", branchId: org.branchA }]);
    const email = await emailOf(userId);
    const first = new Browser(env.app);
    await first.login(email, PASSWORD);
    expect(await notes(userId)).not.toContain("new_device_login");
    const audit = (
      await admin.selectFrom("audit_events").select("action").where("actor_user_id", "=", userId).execute()
    ).map((a) => a.action);
    expect(audit).toContain("auth.device.first_registered");

    const second = new Browser(env.app);
    await second.login(email, PASSWORD);
    expect(await notes(userId)).toContain("new_device_login");
    await env.drain();
    expect(env.email.outbox.some((m) => m.to === email && m.subject.includes("thiết bị mới"))).toBe(true);
    expect(
      env.email.outbox
        .filter((m) => m.to === email)
        .every(
          (m) =>
            !/mật khẩu:|password|token=/.test(m.text) ||
            m.subject.includes("Mở khóa") ||
            m.subject.includes("Đặt lại"),
        ),
    ).toBe(true);

    const list = (await second.get("/api/v1/me/security-notifications")).json();
    expect(list.items[0]).toMatchObject({ eventType: "new_device_login", readAt: null });
    expect(
      (await second.post(`/api/v1/me/security-notifications/${list.items[0].id}/read`, {})).statusCode,
    ).toBe(204);

    const sessions = (await second.get("/api/v1/me/sessions")).json();
    expect(sessions).toHaveLength(2);
    expect(sessions.filter((s: { current: boolean }) => s.current)).toHaveLength(1);
    const other = sessions.find((s: { current: boolean }) => !s.current);
    expect((await second.delete(`/api/v1/me/sessions/${other.id}`)).statusCode).toBe(204);
    expect((await first.get("/api/v1/session")).statusCode).toBe(401);
    // A third login then "sign out all others".
    const third = new Browser(env.app);
    await third.login(email, PASSWORD);
    expect((await third.delete("/api/v1/me/sessions?others=true")).statusCode).toBe(204);
    expect((await second.get("/api/v1/session")).statusCode).toBe(401);
    expect((await third.get("/api/v1/session")).statusCode).toBe(200);
    // Another user's session id cannot be revoked (404).
    const foreign = (
      await admin
        .selectFrom("sessions")
        .select("id")
        .where("user_id", "!=", userId)
        .limit(1)
        .executeTakeFirstOrThrow()
    ).id;
    expect((await third.delete(`/api/v1/me/sessions/${foreign}`)).statusCode).toBe(404);
  });

  it("password change ends other sessions and notifies", async () => {
    const userId = await createUser(admin, "DoiMk");
    await admin
      .updateTable("users")
      .set({ password_hash: await hashPassword(PASSWORD) })
      .where("id", "=", userId)
      .execute();
    await addMember(admin, org.orgId, userId, [{ role: "teacher", branchId: org.branchA }]);
    const email = await emailOf(userId);
    const a = new Browser(env.app);
    await a.login(email, PASSWORD);
    const b = new Browser(env.app);
    await b.login(email, PASSWORD);
    expect(
      (
        await b.post("/api/v1/auth/password/change", {
          currentPassword: "sai",
          newPassword: "Mật khẩu đổi mới 2026",
        })
      ).json().errors[0].path,
    ).toBe("currentPassword");
    expect(
      (
        await b.post("/api/v1/auth/password/change", {
          currentPassword: PASSWORD,
          newPassword: "Mật khẩu đổi mới 2026",
        })
      ).statusCode,
    ).toBe(204);
    expect((await a.get("/api/v1/session")).statusCode).toBe(401);
    expect((await b.get("/api/v1/session")).statusCode).toBe(200);
    expect(await notes(userId)).toContain("password_changed");
  });
});
