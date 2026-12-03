import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashPassword } from "../../src/modules/identity/index.ts";
import { enrolMfa, PASSWORD, signIn } from "../support/auth.ts";
import { dbAs } from "../support/db.ts";
import { createOrg, type OrgFixture } from "../support/fixtures.ts";
import { Browser, createTestApp } from "../support/http.ts";

// Security review H1: limits on secret guessing must hold under parallel requests, not only sequential ones.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let org: OrgFixture;
let email: string;

beforeAll(async () => {
  org = await createOrg(admin, "Race");
  await admin
    .updateTable("users")
    .set({ password_hash: await hashPassword(PASSWORD) })
    .where("id", "in", [org.ownerUserId, org.teacherAUserId])
    .execute();
  email = (
    await admin
      .selectFrom("users")
      .select("email")
      .where("id", "=", org.ownerUserId)
      .executeTakeFirstOrThrow()
  ).email!;
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("throttle under concurrency (H1)", () => {
  it("40 parallel wrong MFA codes × 5 sessions: at most 10 codes are checked per account per hour", async () => {
    const { app, clock } = await createTestApp(appDb);
    const b = new Browser(app);
    await b.login(email, PASSWORD);
    await enrolMfa(b, clock);
    let checked = 0;
    for (let round = 0; round < 5; round++) {
      const c = new Browser(app);
      c.autoRefresh = false;
      await c.login(email, PASSWORD);
      const res = await Promise.all(
        Array.from({ length: 40 }, (_, i) =>
          c.post("/api/v1/auth/mfa/verify", { code: String(100000 + round * 1000 + i) }),
        ),
      );
      checked += res.filter((r) => r.statusCode === 400).length;
      // No session may see more than 5 checked codes.
      expect(res.filter((r) => r.statusCode === 400).length).toBeLessThanOrEqual(5);
    }
    expect(checked).toBeLessThanOrEqual(10);
  });

  it("parallel wrong passwords from one source: no more than the pair limit are evaluated", async () => {
    const { app } = await createTestApp(appDb);
    const teacherEmail = (
      await admin
        .selectFrom("users")
        .select("email")
        .where("id", "=", org.teacherAUserId)
        .executeTakeFirstOrThrow()
    ).email!;
    const c = new Browser(app);
    await c.get("/api/v1/auth/csrf");
    const res = await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        c.post("/api/v1/auth/login", {
          identifier: teacherEmail,
          password: `sai mật khẩu số ${i}`,
          rememberDevice: false,
        }),
      ),
    );
    const evaluated = res.filter((r) => r.statusCode === 401).length;
    expect(evaluated).toBeLessThanOrEqual(5);
    expect(res.filter((r) => r.statusCode === 429).length).toBeGreaterThanOrEqual(25);
  });
  it("re-review N1: 40 parallel wrong current passwords on password change — at most 5 are checked", async () => {
    const { app } = await createTestApp(appDb);
    const teacherEmail = (
      await admin
        .selectFrom("users")
        .select("email")
        .where("id", "=", org.teacherAUserId)
        .executeTakeFirstOrThrow()
    ).email!;
    const c = new Browser(app);
    c.autoRefresh = false;
    expect((await c.login(teacherEmail, PASSWORD)).statusCode).toBe(200);
    const res = await Promise.all(
      Array.from({ length: 40 }, (_, i) =>
        c.post("/api/v1/auth/password/change", {
          currentPassword: `sai mật khẩu số ${i}`,
          newPassword: "Mật khẩu mới giả lập 2026!",
        }),
      ),
    );
    expect(res.filter((r) => r.statusCode === 400).length).toBeLessThanOrEqual(5);
    expect(res.filter((r) => r.statusCode === 429).length).toBeGreaterThanOrEqual(35);
    // Once locked, even the right password is refused.
    const right = await c.post("/api/v1/auth/password/change", {
      currentPassword: PASSWORD,
      newPassword: "Mật khẩu mới giả lập 2026!",
    });
    expect(right.statusCode).toBe(429);
  });
});

// Reviewer PoC (2026-12-03): C1 account codes, C2 organization-assisted codes and activation codes sent in parallel.
// Each burst of 40 wrong codes may evaluate at most the pair limit (5); the rest are refused before any check,
// the right code is refused while locked, and it still works once the lock expires (wrong tries never destroy it).
describe("throttle under concurrency: recovery and activation codes (reviewer PoC)", () => {
  const NEW_PW = "Mật khẩu song song giả lập 2026";
  const WRONG = (i: number) => `ZZZZ-ZZZZ-${String(1000 + i).padStart(4, "0")}`;

  // One app (one fake clock) and one manager session for the group: signing in again on a fresh clock would
  // replay the same TOTP step, which the server correctly refuses.
  let shared: { env: Awaited<ReturnType<typeof createTestApp>>; manager: Browser } | undefined;
  async function setup() {
    if (!shared) {
      const env = await createTestApp(appDb);
      shared = { env, manager: await signIn(admin, new Browser(env.app), env.clock, org.managerAUserId) };
    }
    const { env, manager } = shared;
    const created = (
      await manager.post("/api/v1/members/username-accounts", {
        displayName: "Phụ huynh song song (giả lập)",
        roles: [{ role: "parent", branchId: org.branchA }],
      })
    ).json() as { username: string; activationCode: string; recoveryCodes: string[]; memberId: string };
    const anon = new Browser(env.app);
    anon.autoRefresh = false;
    await anon.get("/api/v1/auth/csrf");
    return { env, manager, created, anon };
  }

  function expectBurst(res: { statusCode: number }[]) {
    expect(res.filter((r) => r.statusCode === 400).length).toBeLessThanOrEqual(5);
    expect(res.filter((r) => r.statusCode === 429).length).toBeGreaterThanOrEqual(35);
    expect(res.every((r) => r.statusCode === 400 || r.statusCode === 429)).toBe(true);
  }

  it("activation code: 40 parallel wrong codes — at most 5 checked; the code is not invalidated", async () => {
    const { env, created, anon } = await setup();
    const body = (code: string) => ({
      username: created.username,
      activationCode: code,
      newPassword: PASSWORD,
      acceptPrivacyNotice: true,
    });
    expectBurst(
      await Promise.all(
        Array.from({ length: 40 }, (_, i) => anon.post("/api/v1/auth/activate", body(WRONG(i)))),
      ),
    );
    expect((await anon.post("/api/v1/auth/activate", body(created.activationCode))).statusCode).toBe(429);
    env.clock.advance(61_000);
    expect((await anon.post("/api/v1/auth/activate", body(created.activationCode))).statusCode).toBe(200);
  });

  it("C1 account recovery code: 40 parallel wrong codes — at most 5 checked; codes survive", async () => {
    const { env, created, anon } = await setup();
    expect(
      (
        await anon.post("/api/v1/auth/activate", {
          username: created.username,
          activationCode: created.activationCode,
          newPassword: PASSWORD,
          acceptPrivacyNotice: true,
        })
      ).statusCode,
    ).toBe(200);
    const b = new Browser(env.app);
    b.autoRefresh = false;
    await b.get("/api/v1/auth/csrf");
    const body = (code: string) => ({ username: created.username, recoveryCode: code, newPassword: NEW_PW });
    expectBurst(
      await Promise.all(
        Array.from({ length: 40 }, (_, i) => b.post("/api/v1/auth/recovery/account-code", body(WRONG(i)))),
      ),
    );
    expect(
      (await b.post("/api/v1/auth/recovery/account-code", body(created.recoveryCodes[0]!))).statusCode,
    ).toBe(429);
    env.clock.advance(61_000);
    expect(
      (await b.post("/api/v1/auth/recovery/account-code", body(created.recoveryCodes[0]!))).statusCode,
    ).toBe(204);
  });

  it("C2 organization-assisted reset code: 40 parallel wrong codes — at most 5 checked; the code survives", async () => {
    const { env, manager, created, anon } = await setup();
    expect(
      (
        await anon.post("/api/v1/auth/activate", {
          username: created.username,
          activationCode: created.activationCode,
          newPassword: PASSWORD,
          acceptPrivacyNotice: true,
        })
      ).statusCode,
    ).toBe(200);
    const req = await manager.post("/api/v1/recovery-requests", {
      memberId: created.memberId,
      scope: "password",
      method: "in_person",
      idDocumentType: "CCCD",
      note: "Kiểm thử song song (giả lập)",
    });
    expect(req.statusCode).toBe(201);
    const { resetCode } = req.json() as { resetCode: string };
    const b = new Browser(env.app);
    b.autoRefresh = false;
    await b.get("/api/v1/auth/csrf");
    const body = (code: string) => ({ identifier: created.username, resetCode: code, newPassword: NEW_PW });
    expectBurst(
      await Promise.all(
        Array.from({ length: 40 }, (_, i) => b.post("/api/v1/auth/recovery/complete", body(WRONG(i)))),
      ),
    );
    expect((await b.post("/api/v1/auth/recovery/complete", body(resetCode))).statusCode).toBe(429);
    env.clock.advance(61_000);
    expect((await b.post("/api/v1/auth/recovery/complete", body(resetCode))).statusCode).toBe(204);
  });
});
