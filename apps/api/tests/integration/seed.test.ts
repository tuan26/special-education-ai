import { afterAll, describe, expect, it } from "vitest";
import { createMigratorDb } from "../../src/db/migrator.ts";
import type { Kysely } from "kysely";
import type { DB } from "../../src/db/types.ts";
import { seedSynthetic, DEMO_PASSWORD } from "../../src/db/seed/synthetic.ts";
import { inject } from "vitest";
import { TEST_PASSWORDS } from "../support/db-info.ts";
import { dbAs } from "../support/db.ts";
import { Browser, createTestApp, TEST_MFA_RING } from "../support/http.ts";

// TC-40 (FR-038): synthetic seed is flagged, marked, idempotent, refused in production, and usable for login.
const info = inject("db");
const owner = createMigratorDb({
  host: info.host,
  port: info.port,
  database: info.database,
  user: "app_migrator",
  password: TEST_PASSWORDS.migrator,
}) as unknown as Kysely<DB>;
const admin = dbAs("admin");
const appDb = dbAs("app_user");
afterAll(async () => {
  await owner.destroy();
  await admin.destroy();
  await appDb.destroy();
});

describe("synthetic seed", () => {
  it("refuses to run in production", async () => {
    await expect(seedSynthetic(owner, { appEnv: "production", mfaRing: TEST_MFA_RING })).rejects.toThrow(
      /production/,
    );
  });

  it("creates flagged organizations and clearly synthetic accounts, idempotently", async () => {
    const first = await seedSynthetic(owner, { appEnv: "test", mfaRing: TEST_MFA_RING });
    await seedSynthetic(owner, { appEnv: "test", mfaRing: TEST_MFA_RING });
    const orgs = await admin
      .selectFrom("organizations")
      .select(["name", "is_synthetic"])
      .where("name", "in", first.organizations)
      .execute();
    expect(orgs).toHaveLength(2);
    expect(orgs.every((o) => o.is_synthetic)).toBe(true);
    const users = await admin
      .selectFrom("users")
      .select(["display_name", "email"])
      .where("display_name", "like", "%(giả lập)")
      .execute();
    expect(users.length).toBeGreaterThanOrEqual(9);
    expect(users.every((u) => !u.email || u.email.endsWith("@example.test"))).toBe(true);
    expect(first.accounts.map((a) => a.role)).toEqual(
      expect.arrayContaining([
        "platform_admin",
        "owner",
        "branch_manager",
        "specialist",
        "teacher",
        "parent",
        "admin_staff",
      ]),
    );
  });

  it("a seeded teacher can sign in with the demo password", async () => {
    const { app } = await createTestApp(appDb);
    const b = new Browser(app);
    expect((await b.login("GV.Demo01", DEMO_PASSWORD)).statusCode).toBe(200);
    expect((await b.get("/api/v1/session")).json()).toMatchObject({ activeRole: "teacher" });
  });
});
