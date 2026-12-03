import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashPassword } from "../../../src/modules/identity/index.ts";
import { dbAs } from "../../support/db.ts";
import { createOrg } from "../../support/fixtures.ts";
import { Browser, createTestApp } from "../../support/http.ts";

// TC-50 core (FR-018, R-16): pair lock, source limit, spraying, distributed account lock, known-device bypass.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
const PASSWORD = "Mật khẩu thử nghiệm 2026";
const WRONG = "không đúng mật khẩu";
const MINUTE = 60_000;
let emails: string[] = [];

beforeAll(async () => {
  const org = await createOrg(admin, "Throttle");
  const h = await hashPassword(PASSWORD);
  for (const id of [org.teacherAUserId, org.managerAUserId])
    await admin.updateTable("users").set({ password_hash: h }).where("id", "=", id).execute();
  emails = (
    await admin
      .selectFrom("users")
      .select("email")
      .where("id", "in", [org.teacherAUserId, org.managerAUserId])
      .execute()
  ).map((r) => r.email!);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("login throttling", () => {
  it("locks the (account, source) pair after 5 failures; other sources are unaffected", async () => {
    const { app, clock } = await createTestApp(appDb);
    const attacker = new Browser(app, "198.51.100.20");
    for (let i = 0; i < 5; i++) expect((await attacker.login(emails[0]!, WRONG)).statusCode).toBe(401);
    const locked = await attacker.login(emails[0]!, PASSWORD);
    expect(locked.statusCode).toBe(429);
    expect(locked.json().code).toBe("rate_limited");

    expect((await new Browser(app, "203.0.113.21").login(emails[0]!, PASSWORD)).statusCode).toBe(200);
    clock.advance(MINUTE + 1000);
    expect((await attacker.login(emails[0]!, PASSWORD)).statusCode).toBe(200);
  });

  it("blocks a source that sprays failures across more than 10 accounts in 10 minutes", async () => {
    const { app } = await createTestApp(appDb);
    const sprayer = new Browser(app, "198.51.100.30");
    for (let i = 0; i <= 10; i++) await sprayer.login(`spray-${i}@example.test`, WRONG);
    expect((await sprayer.login(emails[1]!, PASSWORD)).statusCode).toBe(429);
  });

  it("locks the account when 3 distinct sources fail, but a known device can still sign in", async () => {
    const { app } = await createTestApp(appDb, new Date("2026-12-03T05:00:00Z"));
    const owner = new Browser(app, "203.0.113.40");
    expect((await owner.login(emails[1]!, PASSWORD)).statusCode).toBe(200);
    await owner.post("/api/v1/auth/logout");

    for (const ip of ["192.0.2.1", "192.0.3.1", "192.0.4.1"])
      await new Browser(app, ip).login(emails[1]!, WRONG);
    expect((await new Browser(app, "192.0.5.1").login(emails[1]!, PASSWORD)).statusCode).toBe(429);

    owner.ip = "203.0.113.41";
    expect((await owner.login(emails[1]!, PASSWORD)).statusCode).toBe(200);
  });

  it("stores only hashes of identifiers and sources", async () => {
    const rows = (await admin
      .selectFrom("auth_throttles" as never)
      .selectAll()
      .execute()) as Record<string, unknown>[];
    expect(rows.length).toBeGreaterThan(0);
    const dump = JSON.stringify(rows);
    expect(dump).not.toContain("example.test");
    expect(dump).not.toContain("198.51.100");
  });
});
