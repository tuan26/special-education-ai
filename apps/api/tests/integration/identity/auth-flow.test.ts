import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashPassword } from "../../../src/modules/identity/index.ts";
import { dbAs } from "../../support/db.ts";
import { addMember, createOrg, createUser } from "../../support/fixtures.ts";
import { Browser, createTestApp } from "../../support/http.ts";

// TC-51 (FR-017, R-05): login, access/refresh tokens, rotation, reuse detection, logout, expiry.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
const PASSWORD = "Mật khẩu thử nghiệm 2026";
let teacherEmail = "";
let ownerEmail = "";
let teacherId = "";
let ownerId = "";

/** These tests observe token expiry directly, so the browser must not refresh on its own. */
const manual = (b: Browser) => Object.assign(b, { autoRefresh: false });
const SECOND = 1000,
  MINUTE = 60 * SECOND,
  HOUR = 60 * MINUTE;

async function setPassword(userId: string) {
  await admin
    .updateTable("users")
    .set({ password_hash: await hashPassword(PASSWORD) })
    .where("id", "=", userId)
    .execute();
  return (await admin.selectFrom("users").select("email").where("id", "=", userId).executeTakeFirstOrThrow())
    .email!;
}

beforeAll(async () => {
  const org = await createOrg(admin, "AuthFlow");
  teacherId = org.teacherAUserId;
  teacherEmail = await setPassword(org.teacherAUserId);
  ownerId = org.ownerUserId;
  ownerEmail = await setPassword(org.ownerUserId);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("login", () => {
  it("sets HttpOnly token cookies with the right scope and returns no organization data before MFA", async () => {
    const { app } = await createTestApp(appDb);
    const b = manual(new Browser(app));
    const res = await b.login(teacherEmail, PASSWORD);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ mfaRequired: false, mfaSetupRequired: false });
    const cookies = Object.fromEntries((res.cookies as { name: string }[]).map((c) => [c.name, c])) as Record<
      string,
      Record<string, unknown>
    >;
    expect(cookies["__Host-at"]).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax", path: "/" });
    expect(cookies["__Secure-rt"]).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "Strict",
      path: "/api/v1/auth/refresh",
    });
    expect(cookies["__Host-did"]).toMatchObject({ httpOnly: true, secure: true, path: "/" });
    const audit = await admin
      .selectFrom("audit_events")
      .select(["action", "outcome"])
      .where("actor_user_id", "=", teacherId)
      .where("action", "=", "auth.login.succeeded")
      .execute();
    expect(audit.length).toBeGreaterThan(0);
  });

  it("owner without MFA must set it up; session does not expose roles yet", async () => {
    const { app } = await createTestApp(appDb);
    const b = manual(new Browser(app));
    expect((await b.login(ownerEmail, PASSWORD)).json()).toEqual({
      mfaRequired: false,
      mfaSetupRequired: true,
    });
    const session = await b.get("/api/v1/session");
    expect(session.statusCode).toBe(200);
    expect(session.json()).toMatchObject({ mfaPending: true, roles: [] });
  });

  it("wrong password and unknown account get the same generic 401", async () => {
    const { app } = await createTestApp(appDb);
    const wrong = await manual(new Browser(app)).login(teacherEmail, "sai mật khẩu rồi nhé");
    const unknown = await manual(new Browser(app)).login(
      "khong-ton-tai@example.test",
      "sai mật khẩu rồi nhé",
    );
    expect(wrong.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(wrong.json()).toEqual(unknown.json());
    expect(wrong.cookies.find((c: { name: string }) => c.name === "__Host-at")).toBeUndefined();
  });
});

describe("access and refresh tokens", () => {
  it("access token expires after 15 minutes; refresh rotates both tokens", async () => {
    const { app, clock } = await createTestApp(appDb);
    const b = manual(new Browser(app));
    await b.login(teacherEmail, PASSWORD);
    expect((await b.get("/api/v1/session")).json()).toMatchObject({
      user: { id: teacherId },
      mfaPending: false,
    });
    const at1 = b.jar.get("__Host-at")!.value;
    const rt1 = b.jar.get("__Secure-rt")!.value;

    clock.advance(15 * MINUTE + SECOND);
    const expired = await b.get("/api/v1/session");
    expect(expired.statusCode).toBe(401);
    expect(expired.json().code).toBe("access_token_expired");

    const refreshed = await b.post("/api/v1/auth/refresh");
    expect(refreshed.statusCode).toBe(204);
    expect(b.jar.get("__Host-at")!.value).not.toBe(at1);
    expect(b.jar.get("__Secure-rt")!.value).not.toBe(rt1);
    expect((await b.get("/api/v1/session")).statusCode).toBe(200);
  });

  it("reusing a used refresh token revokes the whole session and notifies the owner", async () => {
    const { app, clock } = await createTestApp(appDb);
    const victim = manual(new Browser(app));
    await victim.login(teacherEmail, PASSWORD);
    const stolenRt = victim.jar.get("__Secure-rt")!.value;
    expect((await victim.post("/api/v1/auth/refresh")).statusCode).toBe(204);

    clock.advance(30 * SECOND);
    const attacker = manual(new Browser(app));
    await attacker.get("/api/v1/auth/csrf");
    attacker.jar.set("__Secure-rt", { value: stolenRt, path: "/api/v1/auth/refresh" });
    const reuse = await attacker.post("/api/v1/auth/refresh");
    expect(reuse.statusCode).toBe(401);

    expect((await victim.get("/api/v1/session")).statusCode).toBe(401);
    expect((await victim.post("/api/v1/auth/refresh")).statusCode).toBe(401);
    const notes = await admin
      .selectFrom("security_notifications")
      .select("event_type")
      .where("user_id", "=", teacherId)
      .where("event_type", "=", "token_reuse")
      .execute();
    expect(notes.length).toBeGreaterThan(0);
    const audit = await admin
      .selectFrom("audit_events")
      .select("action")
      .where("actor_user_id", "=", teacherId)
      .where("action", "=", "auth.token_reuse_detected")
      .execute();
    expect(audit.length).toBeGreaterThan(0);
  });

  it("a concurrent refresh from the same device within 10 seconds is a race, not reuse", async () => {
    const { app, clock } = await createTestApp(appDb);
    const b = manual(new Browser(app));
    await b.login(teacherEmail, PASSWORD);
    const rt1 = b.jar.get("__Secure-rt")!.value;
    expect((await b.post("/api/v1/auth/refresh")).statusCode).toBe(204);
    const fresh = { at: b.jar.get("__Host-at")!.value, rt: b.jar.get("__Secure-rt")!.value };

    clock.advance(3 * SECOND);
    const tab2 = manual(new Browser(app));
    tab2.jar.set("__Host-csrf", b.jar.get("__Host-csrf")!);
    tab2.jar.set("__Host-did", b.jar.get("__Host-did")!);
    tab2.jar.set("__Secure-rt", { value: rt1, path: "/api/v1/auth/refresh" });
    const race = await tab2.post("/api/v1/auth/refresh");
    expect(race.statusCode).toBe(409);
    expect(race.json().code).toBe("conflict");

    b.jar.set("__Host-at", { value: fresh.at, path: "/" });
    expect((await b.get("/api/v1/session")).statusCode).toBe(200);
    expect(fresh.rt).toBeTruthy();
  });

  it("idle timeout ends the session (12h normal session)", async () => {
    const { app, clock } = await createTestApp(appDb);
    const b = manual(new Browser(app));
    await b.login(teacherEmail, PASSWORD);
    clock.advance(12 * HOUR + MINUTE);
    expect((await b.post("/api/v1/auth/refresh")).statusCode).toBe(401);
    expect((await b.get("/api/v1/session")).json().code).toBe("unauthenticated");
  });

  it("remember device: 30-day absolute for a teacher, ignored for an owner", async () => {
    const { app } = await createTestApp(appDb);
    const t = manual(new Browser(app));
    await t.login(teacherEmail, PASSWORD, true);
    const o = manual(new Browser(app));
    await o.login(ownerEmail, PASSWORD, true);
    const start = new Date("2026-12-02T01:00:00Z").getTime();
    const view = async (userId: string) =>
      (
        await admin
          .selectFrom("sessions")
          .select(["remember_device", "idle_timeout_seconds", "absolute_expires_at"])
          .where("user_id", "=", userId)
          .execute()
      ).map((r) => ({
        remember: r.remember_device,
        idle: r.idle_timeout_seconds,
        absDays: Math.round(((r.absolute_expires_at.getTime() - start) / 86_400_000) * 2) / 2,
      }));
    expect(await view(teacherId)).toContainEqual({ remember: true, idle: 7 * 86400, absDays: 30 });
    const owner = await view(ownerId);
    expect(owner.length).toBeGreaterThan(0);
    expect(owner.every((r) => !r.remember && r.idle === 12 * 3600 && r.absDays === 0.5)).toBe(true);
  });
});

describe("logout", () => {
  it("revokes the session and clears the token cookies", async () => {
    const { app } = await createTestApp(appDb);
    const b = manual(new Browser(app));
    await b.login(teacherEmail, PASSWORD);
    const at = b.jar.get("__Host-at")!.value;
    const res = await b.post("/api/v1/auth/logout");
    expect(res.statusCode).toBe(204);
    expect(b.jar.has("__Host-at")).toBe(false);
    expect(b.jar.has("__Secure-rt")).toBe(false);
    b.jar.set("__Host-at", { value: at, path: "/" });
    expect((await b.get("/api/v1/session")).statusCode).toBe(401);
    const revoked = await admin
      .selectFrom("sessions")
      .select("revoked_reason")
      .where("user_id", "=", teacherId)
      .where("revoked_reason", "=", "logout")
      .execute();
    expect(revoked.length).toBeGreaterThan(0);
  });
});

describe("parent account (username login)", () => {
  it("logs in with a username", async () => {
    const parentId = await createUser(admin, "PhuHuynh");
    await admin
      .updateTable("users")
      .set({ email: null, username: `ph.${parentId.slice(-6)}`, password_hash: await hashPassword(PASSWORD) })
      .where("id", "=", parentId)
      .execute();
    const org = await createOrg(admin, "AuthParent");
    await addMember(admin, org.orgId, parentId, [{ role: "parent" }]);
    const { app } = await createTestApp(appDb);
    const res = await manual(new Browser(app)).login(`PH.${parentId.slice(-6)}`, PASSWORD);
    expect(res.statusCode).toBe(200);
  });
});
