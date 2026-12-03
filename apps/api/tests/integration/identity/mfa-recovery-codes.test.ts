import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashPassword } from "../../../src/modules/identity/index.ts";
import { enrolMfa, PASSWORD, totp } from "../../support/auth.ts";
import { dbAs } from "../../support/db.ts";
import { createOrg, type OrgFixture } from "../../support/fixtures.ts";
import { Browser, createTestApp } from "../../support/http.ts";

// CHK015 (FR-013a(c)): reminder at ≤ 2 MFA recovery codes; when none are left but the authenticator still works,
// re-authenticate (password + authenticator code, never a recovery code) and issue a new set; every old code
// stops working; audit + security notification. MFA is never skipped.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let org: OrgFixture;
let env: Awaited<ReturnType<typeof createTestApp>>;
let email: string;

beforeAll(async () => {
  org = await createOrg(admin, "MfaCodes");
  env = await createTestApp(appDb);
  await admin
    .updateTable("users")
    .set({ password_hash: await hashPassword(PASSWORD) })
    .where("id", "=", org.teacherAUserId)
    .execute();
  email = (
    await admin
      .selectFrom("users")
      .select("email")
      .where("id", "=", org.teacherAUserId)
      .executeTakeFirstOrThrow()
  ).email!;
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const markUsed = (n: number) =>
  admin
    .updateTable("mfa_recovery_codes")
    .set({ used_at: new Date() })
    .where(
      "id",
      "in",
      admin
        .selectFrom("mfa_recovery_codes")
        .select("id")
        .where("user_id", "=", org.teacherAUserId)
        .where("used_at", "is", null)
        .limit(n),
    )
    .execute();

describe("MFA recovery codes (CHK015)", () => {
  let secret = "";
  let first: string[] = [];

  it("reminds when 2 or fewer codes are left", async () => {
    const b = new Browser(env.app);
    await b.login(email, PASSWORD);
    ({ secret, recoveryCodes: first } = await enrolMfa(b, env.clock));
    expect((await b.get("/api/v1/session")).json().recovery).toMatchObject({
      mfaCodesRemaining: 10,
      mfaCodesLow: false,
    });
    await markUsed(7);
    expect((await b.get("/api/v1/session")).json().recovery).toMatchObject({
      mfaCodesRemaining: 3,
      mfaCodesLow: false,
    });
    await markUsed(1);
    expect((await b.get("/api/v1/session")).json().recovery).toMatchObject({
      mfaCodesRemaining: 2,
      mfaCodesLow: true,
    });
  });

  it("no codes left: the authenticator still signs in; a new set needs password + authenticator code", async () => {
    await markUsed(10);
    const b = new Browser(env.app);
    await b.login(email, PASSWORD);
    expect((await b.post("/api/v1/auth/mfa/verify", { recoveryCode: first[9] })).statusCode).toBe(400);
    expect(
      (await b.post("/api/v1/auth/mfa/verify", { code: totp(secret, env.clock.now()) })).statusCode,
    ).toBe(200);
    expect((await b.get("/api/v1/session")).json().recovery).toMatchObject({
      mfaCodesRemaining: 0,
      mfaCodesLow: true,
    });
    env.clock.advance(16 * 60_000);
    expect((await b.post("/api/v1/auth/mfa/recovery-codes", {})).json().code).toBe("reauth_required");
    // MFA is not skipped: password alone, or password + an old recovery code, is not enough.
    expect((await b.post("/api/v1/auth/reauth", { password: PASSWORD })).statusCode).toBe(400);
    expect((await b.post("/api/v1/auth/reauth", { password: PASSWORD, code: first[0] })).statusCode).toBe(
      400,
    );
    env.clock.advance(31_000);
    expect(
      (await b.post("/api/v1/auth/reauth", { password: PASSWORD, code: totp(secret, env.clock.now()) }))
        .statusCode,
    ).toBe(204);
    const fresh = (await b.post("/api/v1/auth/mfa/recovery-codes", {})).json().recoveryCodes as string[];
    expect(fresh).toHaveLength(10);
    expect((await b.get("/api/v1/session")).json().recovery).toMatchObject({
      mfaCodesRemaining: 10,
      mfaCodesLow: false,
    });

    // Regenerating again invalidates every code of the previous set, even unused ones.
    const again = (await b.post("/api/v1/auth/mfa/recovery-codes", {})).json().recoveryCodes as string[];
    const c = new Browser(env.app);
    await c.login(email, PASSWORD);
    expect((await c.post("/api/v1/auth/mfa/verify", { recoveryCode: fresh[0] })).statusCode).toBe(400);
    expect((await c.post("/api/v1/auth/mfa/verify", { recoveryCode: again[0] })).json()).toEqual({
      recoveryCodesRemaining: 9,
    });

    const audit = await admin
      .selectFrom("audit_events")
      .select("action")
      .where("actor_user_id", "=", org.teacherAUserId)
      .where("action", "=", "auth.mfa.recovery_regenerated")
      .execute();
    expect(audit).toHaveLength(2);
    const notes = await admin
      .selectFrom("security_notifications")
      .select("event_type")
      .where("user_id", "=", org.teacherAUserId)
      .where("event_type", "=", "mfa_recovery_regenerated")
      .execute();
    expect(notes).toHaveLength(2);
  });
});
