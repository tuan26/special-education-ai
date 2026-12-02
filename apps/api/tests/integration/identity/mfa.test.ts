import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashPassword } from "../../../src/modules/identity/index.ts";
import { enrolMfa, PASSWORD, totp } from "../../support/auth.ts";
import { dbAs } from "../../support/db.ts";
import { createOrg, type OrgFixture } from "../../support/fixtures.ts";
import { Browser, createTestApp } from "../../support/http.ts";

// TC-28 (US1 part), FR-014, R-06: setup, verify, replay protection, recovery codes, mandatory roles, step-up.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let org: OrgFixture;
const emailOf = async (id: string) =>
  (await admin.selectFrom("users").select("email").where("id", "=", id).executeTakeFirstOrThrow()).email!;

beforeAll(async () => {
  org = await createOrg(admin, "Mfa");
  const h = await hashPassword(PASSWORD);
  await admin
    .updateTable("users")
    .set({ password_hash: h })
    .where("id", "in", [org.ownerUserId, org.teacherAUserId, org.managerAUserId])
    .execute();
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("MFA", () => {
  it("owner: setup is mandatory, then a new login needs the code; a code cannot be replayed", async () => {
    const { app, clock } = await createTestApp(appDb);
    const ownerEmail = await emailOf(org.ownerUserId);
    const b = new Browser(app);
    await b.login(ownerEmail, PASSWORD);
    // Only MFA routes, logout and GET /session are reachable while pending.
    expect((await b.post("/api/v1/session/context", { orgId: org.orgId, role: "owner" })).json().code).toBe(
      "mfa_required",
    );
    expect((await b.get("/api/v1/me/mfa-factors")).json().code).toBe("mfa_required");
    const { secret, recoveryCodes } = await enrolMfa(b, clock);
    expect(recoveryCodes).toHaveLength(10);
    expect(new Set(recoveryCodes).size).toBe(10);
    const stored = await admin
      .selectFrom("mfa_factors")
      .select(["secret_enc"])
      .where("user_id", "=", org.ownerUserId)
      .execute();
    expect(stored[0]!.secret_enc.toString("latin1")).not.toContain(secret.replace(/ /g, ""));

    const c = new Browser(app);
    expect((await c.login(ownerEmail, PASSWORD)).json()).toEqual({
      mfaRequired: true,
      mfaSetupRequired: false,
    });
    const code = totp(secret, clock.now());
    expect((await c.post("/api/v1/auth/mfa/verify", { code })).statusCode).toBe(200);
    expect((await c.get("/api/v1/session")).json()).toMatchObject({ mfaPending: false, activeRole: "owner" });

    // Same code, another pending session → refused (replay within the same step).
    const d = new Browser(app);
    await d.login(ownerEmail, PASSWORD);
    expect((await d.post("/api/v1/auth/mfa/verify", { code })).statusCode).toBe(400);

    // Recovery code: single use.
    const rc = recoveryCodes[0]!;
    expect((await d.post("/api/v1/auth/mfa/verify", { recoveryCode: rc.toLowerCase() })).json()).toEqual({
      recoveryCodesRemaining: 9,
    });
    const e = new Browser(app);
    await e.login(ownerEmail, PASSWORD);
    expect((await e.post("/api/v1/auth/mfa/verify", { recoveryCode: rc })).statusCode).toBe(400);
    const notes = (
      await admin
        .selectFrom("security_notifications")
        .select("event_type")
        .where("user_id", "=", org.ownerUserId)
        .execute()
    ).map((n) => n.event_type);
    expect(notes).toEqual(expect.arrayContaining(["mfa_enabled", "mfa_recovery_code_used"]));
  });

  it("5 wrong codes end the pending session; MFA cannot be disabled for a mandatory role", async () => {
    const { app, clock } = await createTestApp(appDb);
    const managerEmail = await emailOf(org.managerAUserId);
    const b = new Browser(app);
    await b.login(managerEmail, PASSWORD);
    const { secret } = await enrolMfa(b, clock);

    const c = new Browser(app);
    await c.login(managerEmail, PASSWORD);
    for (let i = 0; i < 4; i++)
      expect((await c.post("/api/v1/auth/mfa/verify", { code: "000000" })).statusCode).toBe(400);
    expect((await c.post("/api/v1/auth/mfa/verify", { code: "000001" })).statusCode).toBe(429);
    expect((await c.get("/api/v1/session")).statusCode).toBe(401);

    // Step-up then try to disable: refused because branch_manager requires MFA.
    clock.advance(31_000);
    const disable = await b.post("/api/v1/auth/mfa/disable", { code: totp(secret, clock.now()) });
    expect(disable.statusCode).toBe(409);
  });

  it("teacher may enable and disable MFA; sensitive actions need recent authentication", async () => {
    const { app, clock } = await createTestApp(appDb);
    const b = new Browser(app);
    await b.login(await emailOf(org.teacherAUserId), PASSWORD);
    const { secret } = await enrolMfa(b, clock);
    clock.advance(16 * 60 * 1000);
    expect((await b.post("/api/v1/auth/mfa/disable", { code: totp(secret, clock.now()) })).json().code).toBe(
      "reauth_required",
    );
    expect((await b.post("/api/v1/auth/reauth", { password: PASSWORD })).statusCode).toBe(400); // code required when MFA is on
    expect(
      (await b.post("/api/v1/auth/reauth", { password: PASSWORD, code: totp(secret, clock.now()) }))
        .statusCode,
    ).toBe(204);
    clock.advance(31_000);
    expect((await b.post("/api/v1/auth/mfa/disable", { code: totp(secret, clock.now()) })).statusCode).toBe(
      204,
    );
    expect((await b.get("/api/v1/session")).json().mfa.enabled).toBe(false);
  });

  it("supports a second device (max 2) and refuses removing the last one for a mandatory role", async () => {
    const { app, clock } = await createTestApp(appDb);
    const ownerEmail = await emailOf(org.ownerUserId);
    const b = new Browser(app);
    await b.login(ownerEmail, PASSWORD);
    const factors = await admin
      .selectFrom("mfa_factors")
      .select("id")
      .where("user_id", "=", org.ownerUserId)
      .where("confirmed_at", "is not", null)
      .where("deleted_at", "is", null)
      .execute();
    expect(factors.length).toBe(1);
    // Log in with a recovery code is not available here; set the session as verified for this device-management test.
    await admin
      .updateTable("sessions")
      .set({ mfa_verified_at: clock.now(), last_auth_at: clock.now() })
      .where("user_id", "=", org.ownerUserId)
      .where("revoked_at", "is", null)
      .execute();
    const start = await b.post("/api/v1/me/mfa-factors", { label: "Máy tính bảng" });
    expect(start.statusCode).toBe(200);
    const { factorId, secretDisplay } = start.json();
    expect(
      (await b.post("/api/v1/me/mfa-factors/confirm", { factorId, code: totp(secretDisplay, clock.now()) }))
        .statusCode,
    ).toBe(204);
    expect((await b.get("/api/v1/me/mfa-factors")).json()).toHaveLength(2);
    expect((await b.post("/api/v1/me/mfa-factors", { label: "Thứ ba" })).statusCode).toBe(409);
    expect((await b.delete(`/api/v1/me/mfa-factors/${factorId}`)).statusCode).toBe(204);
    const [last] = (await b.get("/api/v1/me/mfa-factors")).json();
    expect((await b.delete(`/api/v1/me/mfa-factors/${last.id}`)).statusCode).toBe(409);
  });
});
