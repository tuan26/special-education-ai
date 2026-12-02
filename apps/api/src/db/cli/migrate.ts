/**
 * Migration CLI: `latest` | `down` | `roundtrip` (up → down to zero → up, TC-26).
 * Connection: DATABASE_HOST/PORT/NAME + app_migrator / DB_MIGRATOR_PASSWORD.
 */
import { NO_MIGRATIONS } from "kysely/migration";
import { assertMigrationResult, createMigrator, createMigratorDb } from "../migrator.ts";

const mode = process.argv[2] ?? "latest";
const db = createMigratorDb({
  host: process.env.DATABASE_HOST ?? "127.0.0.1",
  port: Number(process.env.DATABASE_PORT ?? 5432),
  database: process.env.DATABASE_NAME ?? "sea",
  user: "app_migrator",
  password: process.env.DB_MIGRATOR_PASSWORD,
});
const migrator = createMigrator(db);
try {
  if (mode === "latest") assertMigrationResult(await migrator.migrateToLatest());
  else if (mode === "down") assertMigrationResult(await migrator.migrateDown());
  else if (mode === "roundtrip") {
    assertMigrationResult(await migrator.migrateToLatest());
    assertMigrationResult(await migrator.migrateTo(NO_MIGRATIONS));
    assertMigrationResult(await migrator.migrateToLatest());
  } else throw new Error(`unknown mode ${mode}`);
  console.log(`migrate ${mode}: ok`);
} finally {
  await db.destroy();
}
