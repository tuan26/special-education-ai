/**
 * Incident tool (T106, FR-035a): revoke every session of one account or one organization, with audit.
 *   pnpm --filter @sea/api ops:revoke-sessions -- --org <uuid> --reason "mô tả sự cố"
 *   pnpm --filter @sea/api ops:revoke-sessions -- --user <uuid> --reason "mô tả sự cố"
 */
import { parseArgs } from "node:util";
import { Kysely, PostgresDialect, sql } from "kysely";
import pg from "pg";
import { createMigratorDb } from "../../../db/migrator.ts";
import type { DB } from "../../../db/types.ts";
import { newId } from "../../../shared/ids.ts";
import { operatorName } from "./operator.ts";

const { values } = parseArgs({
  // pnpm forwards a literal "--" before script arguments.
  args: process.argv.slice(2).filter((a) => a !== "--"),
  options: { org: { type: "string" }, user: { type: "string" }, reason: { type: "string" } },
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
if (
  (!values.org && !values.user) ||
  (values.org && values.user) ||
  ![values.org, values.user].filter(Boolean).every((v) => UUID.test(v!)) ||
  !values.reason ||
  values.reason.trim().length < 3
) {
  console.error('Usage: --org <uuid> | --user <uuid>  --reason "<lý do>"');
  process.exit(2);
}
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
  let q = owner
    .updateTable("sessions")
    .set({ revoked_at: new Date(), revoked_reason: "incident" })
    .where("revoked_at", "is", null);
  // --org: every session working in the organization AND every session of its members (security review L7),
  // so a member cannot switch back into the organization from a session left in another context.
  q = values.org
    ? q.where((eb) =>
        eb.or([
          eb("active_organization_id", "=", values.org!),
          eb(
            "user_id",
            "in",
            owner.selectFrom("memberships").select("user_id").where("organization_id", "=", values.org!),
          ),
        ]),
      )
    : q.where("user_id", "=", values.user!);
  const n = Number((await q.executeTakeFirst()).numUpdatedRows);
  await sql`select audit_append(${newId()}::uuid, null, null, 'platform_admin', null, 'ops.sessions_revoked', ${values.org ? "organization" : "user"}, ${(values.org ?? values.user)!}::uuid, 'success', null, ${JSON.stringify({ operator: operatorName() })}::jsonb, ${values.reason.trim()}, null, 'cli', null)`.execute(
    platform,
  );
  console.log(`Đã thu hồi ${n} phiên.`);
} finally {
  await owner.destroy();
  await platform.destroy();
}
