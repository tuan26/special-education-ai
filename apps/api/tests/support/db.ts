import { Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import { inject } from "vitest";
import type { DB } from "../../src/db/types.ts";
import { TEST_PASSWORDS } from "./db-info.ts";

type Role = "app_user" | "app_job" | "app_platform" | "admin" | "app_migrator";

const passwordFor: Record<Exclude<Role, "admin">, string> = {
  app_user: TEST_PASSWORDS.appUser,
  app_job: TEST_PASSWORDS.appJob,
  app_platform: TEST_PASSWORDS.appPlatform,
  app_migrator: TEST_PASSWORDS.migrator,
};

export function poolConfig(role: Role): pg.PoolConfig {
  const info = inject("db");
  const base = { host: info.host, port: info.port, database: info.database, max: 4 };
  if (role === "admin") return { ...base, user: info.adminUser, password: info.adminPassword };
  return { ...base, user: role, password: passwordFor[role] };
}

/** Kysely bound to a database role. `admin` (superuser) is for fixtures and assertions only. */
export function dbAs(role: Role): Kysely<DB> {
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool: new pg.Pool(poolConfig(role)) }) });
}
