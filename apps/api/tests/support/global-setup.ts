import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type { TestProject } from "vitest/node";
import { bootstrapRoles } from "../../src/db/bootstrap.ts";
import { assertMigrationResult, createMigrator, createMigratorDb } from "../../src/db/migrator.ts";
import { TEST_PASSWORDS, type DbInfo } from "./db-info.ts";

let container: StartedPostgreSqlContainer | undefined;

export default async function setup(project: TestProject) {
  container = await new PostgreSqlContainer("postgres:16-alpine").withDatabase("sea_test").start();
  const info: DbInfo = {
    host: container.getHost(),
    port: container.getPort(),
    database: "sea_test",
    adminUser: container.getUsername(),
    adminPassword: container.getPassword(),
  };
  await bootstrapRoles(
    {
      host: info.host,
      port: info.port,
      database: info.database,
      user: info.adminUser,
      password: info.adminPassword,
    },
    info.database,
    TEST_PASSWORDS,
  );
  const db = createMigratorDb({
    host: info.host,
    port: info.port,
    database: info.database,
    user: "app_migrator",
    password: TEST_PASSWORDS.migrator,
  });
  try {
    assertMigrationResult(await createMigrator(db).migrateToLatest());
  } finally {
    await db.destroy();
  }
  project.provide("db", info);
  return async () => {
    await container?.stop();
  };
}
