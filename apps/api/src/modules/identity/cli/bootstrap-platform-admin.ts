/**
 * One-time platform administrator bootstrap (T044, SR-2, FR-025a). There is no default account:
 *   pnpm --filter @sea/api platform:add-admin -- --email admin@example.test --name "Quản trị viên"
 * Prints a one-time link (30 minutes) to set the password; MFA setup is then mandatory at first sign-in.
 * Uses the migrator connection (owner role) for the grant and the app_platform connection for the audit event.
 */
import { parseArgs } from "node:util";
import { Kysely, PostgresDialect, sql } from "kysely";
import pg from "pg";
import { createMigratorDb } from "../../../db/migrator.ts";
import type { DB } from "../../../db/types.ts";
import { newId } from "../../../shared/ids.ts";
import { operatorName } from "./operator.ts";
import { hashToken, newToken } from "../domain/tokens.ts";

const { values } = parseArgs({
  // pnpm forwards a literal "--" before script arguments.
  args: process.argv.slice(2).filter((a) => a !== "--"),
  options: { email: { type: "string" }, name: { type: "string" } },
});
if (
  !values.email ||
  !values.name ||
  !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim()) ||
  values.name.trim().length < 2
) {
  console.error("Usage: --email <email> --name <display name>");
  process.exit(2);
}
const email = values.email.trim().toLowerCase();
const env = process.env;
const conn = {
  host: env.DATABASE_HOST ?? "127.0.0.1",
  port: Number(env.DATABASE_PORT ?? 5432),
  database: env.DATABASE_NAME ?? "sea",
};
const owner = createMigratorDb({
  ...conn,
  user: "app_migrator",
  password: env.DB_MIGRATOR_PASSWORD,
}) as unknown as Kysely<DB>;
const platform = new Kysely<DB>({
  dialect: new PostgresDialect({
    pool: new pg.Pool({ ...conn, user: "app_platform", password: env.DB_APP_PLATFORM_PASSWORD, max: 1 }),
  }),
});

try {
  const token = newToken();
  const userId = await owner.transaction().execute(async (trx) => {
    const existing = await trx.selectFrom("users").select("id").where("email", "=", email).executeTakeFirst();
    const id = existing?.id ?? newId();
    if (!existing)
      await trx
        .insertInto("users")
        .values({
          id,
          email,
          username: null,
          display_name: values.name!,
          password_hash: null,
          password_changed_at: null,
          email_verified_at: null,
        })
        .execute();
    await trx
      .insertInto("platform_admins")
      .values({ user_id: id, created_by: null })
      .onConflict((oc) => oc.doNothing())
      .execute();
    await trx
      .insertInto("credential_tokens")
      .values({
        id: newId(),
        user_id: id,
        kind: "email_reset",
        token_hash: hashToken(token),
        issued_in_organization_id: null,
        created_by: null,
        expires_at: new Date(Date.now() + 30 * 60_000),
        used_at: null,
      })
      .execute();
    return id;
  });
  await sql`select audit_append(${newId()}::uuid, null, null, 'platform_admin', null, 'platform.admin_added', 'user', ${userId}::uuid, 'success', null, ${JSON.stringify({ operator: operatorName() })}::jsonb, 'cli_bootstrap', null, 'cli', null)`.execute(
    platform,
  );
  console.log(`Đã cấp quyền Quản trị viên hệ thống cho ${email}.`);
  console.log(
    `Liên kết đặt mật khẩu (dùng một lần, 30 phút): ${env.APP_ORIGIN ?? "http://localhost:3000"}/dat-lai-mat-khau?token=${token}`,
  );
} finally {
  await owner.destroy();
  await platform.destroy();
}
