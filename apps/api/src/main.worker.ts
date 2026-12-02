import { Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import { connectionFor, loadConfig } from "./config/index.ts";
import type { DB } from "./db/types.ts";
import {
  createDbErrorReporter,
  createPgBoss,
  ensureQueue,
  registeredJobNames,
  runJob,
  type JobKeyRing,
} from "./modules/platform/index.ts";
import { createLogger } from "./shared/logger.ts";

/**
 * Background worker entry point (T006, T030). Connects as app_job only. Every job goes through runJob, which
 * verifies the HMAC envelope and re-checks organization/actor before running in a tenant transaction.
 * Rejections are final (no retry); handler errors are retried by pg-boss.
 */
const config = loadConfig();
const log = createLogger();
const conn = connectionFor(config, "app_job");
const db = new Kysely<DB>({ dialect: new PostgresDialect({ pool: new pg.Pool({ ...conn, max: 5 }) }) });
const reporter = createDbErrorReporter(db);
const ring: JobKeyRing = { current: "v1", keys: { v1: config.JOB_SIGNING_KEY_V1 } };
const boss = createPgBoss(conn);

boss.on("error", (err) => void reporter.capture(err, { source: "worker" }).catch(() => undefined));
await boss.start();
for (const name of registeredJobNames()) {
  await ensureQueue(boss, name);
  await boss.work(name, async (jobs) => {
    for (const job of jobs) {
      const outcome = await runJob({ db, ring }, job.data);
      if (outcome.status === "rejected") log.warn({ job: name, reason: outcome.reason }, "job rejected");
    }
  });
}
log.info({ queues: registeredJobNames().length }, "worker started");

const shutdown = async () => {
  await boss.stop({ graceful: true });
  await db.destroy();
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
