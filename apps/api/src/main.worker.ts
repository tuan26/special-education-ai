import { Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import { connectionFor, loadConfig } from "./config/index.ts";
import type { DB } from "./db/types.ts";
import { keyRings } from "./config/keys.ts";
import { registerIdentityJobs } from "./modules/identity/index.ts";
import { registerTenancyExporter, registerTenancyJobs } from "./modules/tenancy/index.ts";
import {
  createDbErrorReporter,
  smtpEmailSender,
  localFileStorage,
  registerAuditExporter,
  registerAuditJobs,
  registerErrorAlertJob,
  registerExportJobs,
  enqueuePlatformJob,
  pgBossQueue,
  createPgBoss,
  ensureQueue,
  registeredJobNames,
  runJob,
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
const ring = keyRings(config).job;
const email = smtpEmailSender({ host: config.SMTP_HOST, port: config.SMTP_PORT, from: config.SMTP_FROM });
registerIdentityJobs({ email, appOrigin: config.APP_ORIGIN, now: () => new Date() });
registerTenancyJobs({ email, appOrigin: config.APP_ORIGIN, now: () => new Date() });
registerExportJobs({ storage: localFileStorage(config.FILE_STORAGE_DIR), now: () => new Date() });
registerAuditJobs({ now: () => new Date() });
registerErrorAlertJob({ email, to: config.OPS_ALERT_EMAIL ?? null, now: () => new Date() });
registerTenancyExporter();
registerAuditExporter();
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

// Periodic platform jobs (pg-boss scheduling is disabled because runtime roles have no DDL rights).
const queue = pgBossQueue(boss);
const HOUR = 3600 * 1000;
/** Enqueues `name` every hour; the idempotency key makes it run once per period (day or hour) across workers. */
const schedule = (name: string, period: "day" | "hour") => {
  const run = () => {
    const iso = new Date().toISOString();
    const key = `${name}:${period === "day" ? iso.slice(0, 10) : iso.slice(0, 13)}`;
    void enqueuePlatformJob(queue, ring, "scheduler", name, {}, { idempotencyKey: key }).catch((err) =>
      log.error({ err }, "schedule failed"),
    );
  };
  run();
  setInterval(run, HOUR).unref();
};
schedule("audit.verify_chain", "day");
schedule("ops.error_alert", "hour");

const shutdown = async () => {
  await boss.stop({ graceful: true });
  await db.destroy();
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
