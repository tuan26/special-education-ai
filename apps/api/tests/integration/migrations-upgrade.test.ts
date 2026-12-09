import { Kysely, PostgresDialect, sql } from "kysely";
import { type Migration, Migrator } from "kysely/migration";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { bootstrapRoles } from "../../src/db/bootstrap.ts";
import { assertMigrationResult, createMigratorDb, migrations as HEAD } from "../../src/db/migrator.ts";
import * as d0014 from "../fixtures/migrations-d9768e0/0014_platform_student_extensions.ts";
import * as d0017 from "../fixtures/migrations-d9768e0/0017_consent.ts";
import * as d0019 from "../fixtures/migrations-d9768e0/0019_student_access_policies.ts";
import { TEST_PASSWORDS } from "../support/db-info.ts";

// Founder 2026-12-04 / plan "Ghi chú triển khai": upgrade paths to HEAD.
// - From 001 as released (bb6e44f = migrations 0001–0013, unchanged since) → HEAD: schema identical to a fresh HEAD
//   database, 001 data kept.
// - From the 002 checkpoint d9768e0 (0014–0020 applied, 0014/0017/0019 later edited in place): migrateToLatest alone
//   would NOT pick up the edits (Kysely tracks names) — proven below — so the only supported path for such a
//   development database is down to 0013 with the checkpoint's own migrations, then up with HEAD. 0014–0020 were never
//   released to any environment that must keep its history (no staging/production yet).
// - Roundtrip HEAD → 0013 → HEAD gives the same schema.
const info = inject("db");
const admin = new pg.Client({
  host: info.host,
  port: info.port,
  database: info.database,
  user: info.adminUser,
  password: info.adminPassword,
});
const CHECKPOINT_D9768E0: Record<string, Migration> = {
  ...HEAD,
  "0014_platform_student_extensions": d0014,
  "0017_consent": d0017,
  "0019_student_access_policies": d0019,
};
const upTo = (set: Record<string, Migration>, last: string) =>
  Object.fromEntries(Object.entries(set).filter(([name]) => name <= last));
const migrator = (db: Kysely<unknown>, set: Record<string, Migration>) =>
  new Migrator({ db, provider: { getMigrations: async () => set } });

const opened: Kysely<unknown>[] = [];
async function freshDatabase(name: string) {
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${name}`);
  const conn = { host: info.host, port: info.port, database: name };
  await bootstrapRoles({ ...conn, user: info.adminUser, password: info.adminPassword }, name, TEST_PASSWORDS);
  const db = createMigratorDb({ ...conn, user: "app_migrator", password: TEST_PASSWORDS.migrator });
  const superuser = new Kysely<unknown>({
    dialect: new PostgresDialect({
      pool: new pg.Pool({ ...conn, user: info.adminUser, password: info.adminPassword, max: 1 }),
    }),
  });
  opened.push(db, superuser);
  return { db, superuser };
}

/** Normalized catalog of the public schema: columns, constraints, indexes, functions, policies, triggers, RLS flags. */
async function schemaOf(db: Kysely<unknown>): Promise<string> {
  const q = async (text: ReturnType<typeof sql<{ x: string }>>) =>
    (await text.execute(db)).rows.map((r) => r.x).sort();
  return JSON.stringify({
    columns:
      await q(sql`select table_name || '.' || column_name || ':' || data_type || ':' || is_nullable || ':' ||
      coalesce(column_default, '') as x from information_schema.columns where table_schema = 'public'`),
    constraints:
      await q(sql`select conrelid::regclass::text || ':' || conname || ':' || pg_get_constraintdef(oid) as x
      from pg_constraint where connamespace = 'public'::regnamespace`),
    indexes: await q(sql`select indexdef as x from pg_indexes where schemaname = 'public'`),
    functions: await q(
      sql`select pg_get_functiondef(p.oid) as x from pg_proc p where pronamespace = 'public'::regnamespace`,
    ),
    policies:
      await q(sql`select tablename || ':' || policyname || ':' || cmd || ':' || array_to_string(roles, ',') || ':' ||
      coalesce(qual, '') || ':' || coalesce(with_check, '') as x from pg_policies where schemaname = 'public'`),
    triggers: await q(sql`select pg_get_triggerdef(oid) as x from pg_trigger where not tgisinternal`),
    rls: await q(sql`select relname || ':' || relrowsecurity || ':' || relforcerowsecurity as x from pg_class
      where relnamespace = 'public'::regnamespace and relkind = 'r'`),
    grants: await q(sql`select table_name || ':' || grantee || ':' || privilege_type as x
      from information_schema.role_table_grants where table_schema = 'public'`),
  });
}

let reference: string;
beforeAll(async () => {
  await admin.connect();
  const { db } = await freshDatabase("upg_reference");
  assertMigrationResult(await migrator(db, HEAD).migrateToLatest());
  reference = await schemaOf(db);
}, 300_000);
afterAll(async () => {
  await Promise.all(opened.map((d) => d.destroy()));
  for (const n of ["upg_reference", "upg_from_001", "upg_from_d9768e0"])
    await admin.query(`DROP DATABASE IF EXISTS ${n} WITH (FORCE)`);
  await admin.end();
});

describe("migration upgrade paths", () => {
  it("001 (bb6e44f, 0001–0013) → HEAD: same schema as a fresh database; 001 data kept; roundtrip stable", async () => {
    const { db, superuser } = await freshDatabase("upg_from_001");
    assertMigrationResult(await migrator(db, upTo(HEAD, "0013_review_hardening")).migrateToLatest());
    await sql`insert into organizations (id, name, display_name, is_synthetic, session_policy, settings)
      values ('0190b5a0-0000-7000-8000-000000000001', 'Tổ chức 001 (giả lập)', 'Tổ chức 001 (giả lập)', true, '{}', '{}')`.execute(
      superuser,
    );
    // 002 T191 (FR-078a): existing branches get CN001… per organization in creation order (migration 0032).
    await sql`insert into organizations (id, name, display_name, is_synthetic, session_policy, settings)
      values ('0190b5a0-0000-7000-8000-000000000002', 'Tổ chức 001 B (giả lập)', 'Tổ chức 001 B (giả lập)', true, '{}', '{}')`.execute(
      superuser,
    );
    await sql`insert into branches (id, organization_id, name, created_at) values
      ('0190b5a0-0000-7000-8000-0000000000b1', '0190b5a0-0000-7000-8000-000000000001', 'CN Mới (giả lập)', '2026-03-01'),
      ('0190b5a0-0000-7000-8000-0000000000b2', '0190b5a0-0000-7000-8000-000000000001', 'CN Cũ (giả lập)', '2026-01-01'),
      ('0190b5a0-0000-7000-8000-0000000000b3', '0190b5a0-0000-7000-8000-000000000001', 'CN Giữa (giả lập)', '2026-02-01'),
      ('0190b5a0-0000-7000-8000-0000000000b4', '0190b5a0-0000-7000-8000-000000000002', 'CN Khác (giả lập)', '2026-05-01')`.execute(
      superuser,
    );
    assertMigrationResult(await migrator(db, HEAD).migrateToLatest());
    expect(await schemaOf(db)).toBe(reference);
    const codes = await sql<{
      name: string;
      code: string;
    }>`select name, code from branches order by name`.execute(superuser);
    expect(Object.fromEntries(codes.rows.map((r) => [r.name, r.code]))).toEqual({
      "CN Cũ (giả lập)": "CN001",
      "CN Giữa (giả lập)": "CN002",
      "CN Mới (giả lập)": "CN003",
      "CN Khác (giả lập)": "CN001",
    });
    const kept = await sql<{
      n: number;
    }>`select count(*)::int as n from organizations where name = 'Tổ chức 001 (giả lập)'`.execute(superuser);
    expect(kept.rows[0]!.n).toBe(1);
    // Roundtrip: down to 0013 and up again.
    assertMigrationResult(await migrator(db, HEAD).migrateTo("0013_review_hardening"));
    assertMigrationResult(await migrator(db, HEAD).migrateToLatest());
    expect(await schemaOf(db)).toBe(reference);
  }, 300_000);

  it("002 checkpoint d9768e0 → HEAD: in-place edits are not picked up by migrateToLatest; down-to-0013 + up is exact", async () => {
    const { db } = await freshDatabase("upg_from_d9768e0");
    assertMigrationResult(await migrator(db, CHECKPOINT_D9768E0).migrateToLatest());
    const checkpoint = await schemaOf(db);
    expect(checkpoint).not.toBe(reference);
    const r = await migrator(db, HEAD).migrateToLatest();
    assertMigrationResult(r);
    expect(r.results ?? []).toHaveLength(0); // nothing to run: the edited 0014/0017/0019 are considered applied
    expect(await schemaOf(db)).toBe(checkpoint); // → such a database must be reset, never kept
    assertMigrationResult(await migrator(db, CHECKPOINT_D9768E0).migrateTo("0013_review_hardening"));
    assertMigrationResult(await migrator(db, HEAD).migrateToLatest());
    expect(await schemaOf(db)).toBe(reference);
  }, 300_000);
});
