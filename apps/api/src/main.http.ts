import { Kysely, PostgresDialect } from "kysely";
import { buildApp } from "./app.ts";
import { connectionFor, loadConfig } from "./config/index.ts";
import { newPool } from "./db/pool.ts";
import type { DB } from "./db/types.ts";
import { registerIdentityJobs } from "./modules/identity/index.ts";
import {
  createDbErrorReporter,
  createPgBoss,
  ensureQueue,
  localFileStorage,
  pgBossQueue,
  registerAuditExporter,
  registerAuditJobs,
  registerExportJobs,
  registeredJobNames,
} from "./modules/platform/index.ts";
import { registerTenancyExporter, registerTenancyJobs } from "./modules/tenancy/index.ts";
import { keyRings } from "./config/keys.ts";
import { registerFeature002 } from "./startup.ts";

/** HTTP entry point. Connects as app_user (tenant/user requests) and app_platform (platform admin) only. */
const config = loadConfig();
const pool = (role: "app_user" | "app_platform", max: number) =>
  new Kysely<DB>({
    dialect: new PostgresDialect({
      pool: newPool({ ...connectionFor(config, role), max }, (code) =>
        process.stderr.write(`${JSON.stringify({ level: "warn", msg: "db idle client error", code })}\n`),
      ),
    }),
  });
const db = pool("app_user", 10);
const platformDb = pool("app_platform", 3);
const boss = createPgBoss(connectionFor(config, "app_user"));
await boss.start();
// The API only enqueues; definitions are registered so payloads are validated before sending.
registerIdentityJobs({ email: null, appOrigin: config.APP_ORIGIN, now: () => new Date() });
registerTenancyJobs({ email: null, appOrigin: config.APP_ORIGIN, now: () => new Date() });
registerExportJobs({ storage: null, now: () => new Date() });
registerAuditJobs({ now: () => new Date() });
registerTenancyExporter();
registerAuditExporter();
const storage = localFileStorage(config.FILE_STORAGE_DIR);
const rings = keyRings(config);
const queue = pgBossQueue(boss);
// 002: student access provider, real ConsentSubjectDirectory, student_photo purpose, file + bundle job definitions.
registerFeature002({ db, storage, queue, ring: rings.job, config, now: () => new Date() });
for (const name of registeredJobNames()) await ensureQueue(boss, name);
const app = buildApp({
  db,
  platformDb,
  jobs: { queue, ring: rings.job },
  mfaRing: rings.mfa,
  files: { storage, signingKey: rings.fileSigning },
  config,
  reporter: createDbErrorReporter(db),
});

const shutdown = async () => {
  await app.close();
  await boss.stop({ graceful: true });
  await Promise.all([db.destroy(), platformDb.destroy()]);
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

await app.listen({ host: config.HTTP_HOST, port: config.HTTP_PORT });
