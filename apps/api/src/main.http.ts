import { Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import { buildApp } from "./app.ts";
import { connectionFor, loadConfig } from "./config/index.ts";
import type { DB } from "./db/types.ts";
import { createDbErrorReporter } from "./modules/platform/index.ts";

/** HTTP entry point. Connects as app_user only (never owner/superuser). */
const config = loadConfig();
const db = new Kysely<DB>({
  dialect: new PostgresDialect({ pool: new pg.Pool({ ...connectionFor(config, "app_user"), max: 10 }) }),
});
const app = buildApp({ db, config, reporter: createDbErrorReporter(db) });

const shutdown = async () => {
  await app.close();
  await db.destroy();
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

await app.listen({ host: "127.0.0.1", port: config.HTTP_PORT });
