import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashPassword } from "../../src/modules/identity/index.ts";
import { enrolMfa, PASSWORD } from "../support/auth.ts";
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
