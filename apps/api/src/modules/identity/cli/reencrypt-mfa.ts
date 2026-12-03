/**
 * MFA key rotation (FR-035b, CHK043). Re-encrypts every TOTP secret under MFA_ENC_KEY_CURRENT:
 *   pnpm --filter @sea/api ops:reencrypt-mfa -- --check     (rows per key version, changes nothing)
 *   pnpm --filter @sea/api ops:reencrypt-mfa                (re-encrypt, audited)
 * Remove an old key only after --check shows no rows for it. Key values are never printed.
 */
import { parseArgs } from "node:util";
import { Kysely, PostgresDialect, sql } from "kysely";
import pg from "pg";
import { loadConfig } from "../../../config/index.ts";
import { keyRings } from "../../../config/keys.ts";
import { createMigratorDb } from "../../../db/migrator.ts";
import type { DB } from "../../../db/types.ts";
import { newId } from "../../../shared/ids.ts";
import { operatorName } from "./operator.ts";
import { mfaKeyUsage, reencryptMfaSecrets } from "../application/mfa/rotate.ts";

const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== "--"),
  options: { check: { type: "boolean" } },
});
const config = loadConfig();
const ring = keyRings(config).mfa;
const conn = { host: config.DATABASE_HOST, port: config.DATABASE_PORT, database: config.DATABASE_NAME };
const owner = createMigratorDb({
  ...conn,
  user: "app_migrator",
  password: config.DB_MIGRATOR_PASSWORD,
}) as unknown as Kysely<DB>;
const platform = new Kysely<DB>({
  dialect: new PostgresDialect({
    pool: new pg.Pool({ ...conn, user: "app_platform", password: config.DB_APP_PLATFORM_PASSWORD, max: 1 }),
  }),
});
try {
  if (values.check) {
    console.log(
      `Phiên bản khóa hiện hành: ${ring.current}. Số thiết bị MFA theo phiên bản khóa: ${JSON.stringify(await mfaKeyUsage(owner))}`,
    );
  } else {
    const out = await reencryptMfaSecrets(owner, ring);
    await sql`select audit_append(${newId()}::uuid, null, null, 'platform_admin', null, 'ops.mfa_keys_reencrypted', 'system', null, ${out.unreadable ? "failure" : "success"}, null, ${JSON.stringify({ current: ring.current, ...out, operator: operatorName() })}::jsonb, 'cli_key_rotation', null, 'cli', null)`.execute(
      platform,
    );
    console.log(
      `Đã mã hóa lại ${out.updated} thiết bị MFA sang khóa phiên bản ${ring.current}. Không đọc được: ${out.unreadable}.`,
    );
    if (out.unreadable) process.exitCode = 1;
  }
} finally {
  await owner.destroy();
  await platform.destroy();
}
