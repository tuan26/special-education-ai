import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashPassword } from "../../src/modules/identity/index.ts";
import { PASSWORD } from "../support/auth.ts";
import { dbAs } from "../support/db.ts";
import { createOrg, type OrgFixture } from "../support/fixtures.ts";
import { Browser, createTestApp } from "../support/http.ts";

// Security review M2: truly concurrent refreshes of one token. Another device → reuse (session family revoked);
// the same device (two tabs) → race answer, the person stays signed in.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let org: OrgFixture;
let email: string;

beforeAll(async () => {
  org = await createOrg(admin, "Refresh");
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

const reuseCount = async () =>
  (
    await admin
      .selectFrom("sessions")
      .select("id")
      .where("user_id", "=", org.teacherAUserId)
      .where("revoked_reason", "=", "token_reuse")
      .execute()
  ).length;

describe("concurrent refresh (M2)", () => {
  it("stolen token used at the same moment from another device is detected as reuse every time", async () => {
    const { app } = await createTestApp(appDb);
    for (let i = 0; i < 5; i++) {
      const before = await reuseCount();
      const victim = new Browser(app);
      victim.autoRefresh = false;
      expect((await victim.login(email, PASSWORD)).statusCode).toBe(200);
      const attacker = new Browser(app);
      attacker.autoRefresh = false;
      for (const [k, v] of victim.jar) if (k !== "__Host-did") attacker.jar.set(k, { ...v });
      const [a, v] = await Promise.all([
        attacker.rawRequest({ method: "POST", url: "/api/v1/auth/refresh" }),
        victim.rawRequest({ method: "POST", url: "/api/v1/auth/refresh" }),
      ]);
      expect([a.statusCode, v.statusCode].filter((c) => c === 204)).toHaveLength(1);
      expect(await reuseCount()).toBe(before + 1);
    }
  });

  it("two tabs on the same device refreshing together: one rotates, the other gets the race answer", async () => {
    const { app } = await createTestApp(appDb);
    const tab = new Browser(app);
    tab.autoRefresh = false;
    expect((await tab.login(email, PASSWORD)).statusCode).toBe(200);
    const twin = new Browser(app);
    twin.autoRefresh = false;
    for (const [k, v] of tab.jar) twin.jar.set(k, { ...v });
    const before = await reuseCount();
    const res = await Promise.all([
      tab.rawRequest({ method: "POST", url: "/api/v1/auth/refresh" }),
      twin.rawRequest({ method: "POST", url: "/api/v1/auth/refresh" }),
    ]);
    expect(res.map((r) => r.statusCode).sort()).toEqual([204, 409]);
    expect(await reuseCount()).toBe(before);
  });
});
