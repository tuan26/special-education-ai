import { execFile } from "node:child_process";
import { Writable } from "node:stream";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { keyRings } from "../../src/config/keys.ts";
import { createMigratorDb } from "../../src/db/migrator.ts";
import type { DB } from "../../src/db/types.ts";
import { hashPassword, mfaKeyUsage, reencryptMfaSecrets } from "../../src/modules/identity/index.ts";
import { enrolMfa, PASSWORD, totp } from "../support/auth.ts";
import { dbAs, poolConfig } from "../support/db.ts";
import { TEST_PASSWORDS } from "../support/db-info.ts";
import { createOrg, type OrgFixture } from "../support/fixtures.ts";
import { Browser, createTestApp, TEST_MFA_RING } from "../support/http.ts";
import type { Kysely } from "kysely";

// CHK043 (FR-035b): MFA key rotation drill with synthetic keys — data under the old key, new data under the new
// key, re-encryption, rollback, and no key value in logs or CLI output.
// Key 1 is the shared test key, so factors created by other test files in the same database stay readable;
// afterAll re-encrypts everything back to key 1.
const K1 = TEST_MFA_RING.keys[1]!;
const K2 = "drill-key-two-0123456789abcdef0123456789";
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let owner: Kysely<DB>;
let org: OrgFixture;
const logs: string[] = [];
// Each verification runs at a later TOTP step so codes are never replays.
let step = 3_600_000;
const sink = new Writable({
  write(chunk, _e, cb) {
    logs.push(String(chunk));
    cb();
  },
});

beforeAll(async () => {
  org = await createOrg(admin, "Rotate");
  owner = createMigratorDb(poolConfig("app_migrator")) as unknown as Kysely<DB>;
  await admin
    .updateTable("users")
    .set({ password_hash: await hashPassword(PASSWORD) })
    .where("id", "in", [org.teacherAUserId, org.managerAUserId])
    .execute();
});
afterAll(async () => {
  await reencryptMfaSecrets(owner, { current: 1, keys: { 1: K1, 2: K2 } });
  await owner.destroy();
  await admin.destroy();
  await appDb.destroy();
});

const emailOf = async (id: string) =>
  (await admin.selectFrom("users").select("email").where("id", "=", id).executeTakeFirstOrThrow()).email!;
const versionOf = async (id: string) =>
  (
    await admin
      .selectFrom("mfa_factors")
      .select("key_version")
      .where("user_id", "=", id)
      .executeTakeFirstOrThrow()
  ).key_version;
async function verifyWith(
  ring: { current: number; keys: Record<number, string> },
  userId: string,
  secret: string,
) {
  const env = await createTestApp(appDb, new Date(Date.now() + (step += 120_000)), {
    mfaRing: ring,
    logDestination: sink,
  });
  const b = new Browser(env.app);
  await b.login(await emailOf(userId), PASSWORD);
  return (await b.post("/api/v1/auth/mfa/verify", { code: totp(secret, env.clock.now()) })).statusCode;
}

describe("MFA key rotation drill (CHK043)", () => {
  const v1 = { current: 1, keys: { 1: K1 } };
  const both2 = { current: 2, keys: { 1: K1, 2: K2 } };
  const only2 = { current: 2, keys: { 2: K2 } };
  const back1 = { current: 1, keys: { 1: K1, 2: K2 } };
  let oldSecret = "";
  let newSecret = "";

  it("old data (key 1) stays readable after switching to key 2; new data is written with key 2", async () => {
    const env1 = await createTestApp(appDb, new Date(), { mfaRing: v1, logDestination: sink });
    const a = new Browser(env1.app);
    await a.login(await emailOf(org.teacherAUserId), PASSWORD);
    oldSecret = (await enrolMfa(a, env1.clock)).secret;
    expect(await versionOf(org.teacherAUserId)).toBe(1);

    expect(await verifyWith(both2, org.teacherAUserId, oldSecret)).toBe(200);
    const env2 = await createTestApp(appDb, new Date(), { mfaRing: both2, logDestination: sink });
    const m = new Browser(env2.app);
    await m.login(await emailOf(org.managerAUserId), PASSWORD);
    newSecret = (await enrolMfa(m, env2.clock)).secret;
    expect(await versionOf(org.managerAUserId)).toBe(2);
  });

  it("re-encryption moves every secret to key 2; then key 1 can be removed", async () => {
    expect((await mfaKeyUsage(owner))[1]).toBeGreaterThan(0);
    const out = await reencryptMfaSecrets(owner, both2);
    expect(out.unreadable).toBe(0);
    expect(out.updated).toBeGreaterThan(0);
    expect((await mfaKeyUsage(owner))[1]).toBeUndefined();
    expect(await reencryptMfaSecrets(owner, both2)).toEqual({ updated: 0, unreadable: 0 }); // idempotent
    expect(await verifyWith(only2, org.teacherAUserId, oldSecret)).toBe(200);
    expect(await verifyWith(only2, org.managerAUserId, newSecret)).toBe(200);
  });

  it("rollback: going back to key 1 as current keeps key-2 data readable while key 2 is configured", async () => {
    expect(await verifyWith(back1, org.teacherAUserId, oldSecret)).toBe(200);
    // Removing a key that data still uses fails closed: the code is refused, nobody is signed in.
    expect(await verifyWith(v1, org.teacherAUserId, oldSecret)).not.toBe(200);
    // Re-encrypting back to key 1 is the way to roll back fully.
    expect((await reencryptMfaSecrets(owner, back1)).unreadable).toBe(0);
    expect(await verifyWith(v1, org.teacherAUserId, oldSecret)).toBe(200);
  });

  it("configuration refuses a CURRENT version without its key and names only the setting", () => {
    const base = {
      MFA_ENC_KEY_V1: K1,
      JOB_SIGNING_KEY_V1: K1,
      JOB_SIGNING_KEY_CURRENT: "v1" as const,
      FILE_SIGNING_KEY_V1: K1,
    };
    expect(() => keyRings({ ...base, MFA_ENC_KEY_CURRENT: 2 })).toThrow(
      /^Invalid configuration: MFA_ENC_KEY_CURRENT$/,
    );
    expect(keyRings({ ...base, MFA_ENC_KEY_V2: K2, MFA_ENC_KEY_CURRENT: 2 }).mfa.current).toBe(2);
  });

  it("the CLI reports usage and re-encrypts without printing key values; no key appears in the API logs", async () => {
    const info = inject("db");
    const env = {
      ...process.env,
      DATABASE_HOST: info.host,
      DATABASE_PORT: String(info.port),
      DATABASE_NAME: info.database,
      DB_MIGRATOR_PASSWORD: TEST_PASSWORDS.migrator,
      DB_APP_USER_PASSWORD: TEST_PASSWORDS.appUser,
      DB_APP_JOB_PASSWORD: TEST_PASSWORDS.appJob,
      DB_APP_PLATFORM_PASSWORD: TEST_PASSWORDS.appPlatform,
      MFA_ENC_KEY_V1: K1,
      MFA_ENC_KEY_V2: K2,
      MFA_ENC_KEY_CURRENT: "2",
      JOB_SIGNING_KEY_V1: K1,
      FILE_SIGNING_KEY_V1: K1,
    };
    const run = promisify(execFile);
    const script = "src/modules/identity/cli/reencrypt-mfa.ts";
    const check = await run("npx", ["tsx", script, "--", "--check"], { env });
    expect(check.stdout).toMatch(/Phiên bản khóa hiện hành: 2/);
    const done = await run("npx", ["tsx", script], { env });
    expect(done.stdout).toMatch(/Đã mã hóa lại \d+ thiết bị MFA sang khóa phiên bản 2/);
    expect((await mfaKeyUsage(owner))[1]).toBeUndefined();
    const audit = await admin
      .selectFrom("audit_events")
      .select(["outcome", "after"])
      .where("action", "=", "ops.mfa_keys_reencrypted")
      .execute();
    expect(audit.at(-1)?.outcome).toBe("success");
    const all = [
      check.stdout,
      check.stderr,
      done.stdout,
      done.stderr,
      logs.join(""),
      JSON.stringify(audit),
    ].join("\n");
    for (const k of [K1, K2]) expect(all).not.toContain(k);
  });
});
