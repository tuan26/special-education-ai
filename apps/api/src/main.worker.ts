import { Kysely, PostgresDialect } from "kysely";
import { connectionFor, loadConfig } from "./config/index.ts";
import { newPool } from "./db/pool.ts";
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
  SCAN_JOB,
  EXPORT_CLEANUP_JOB,
} from "./modules/platform/index.ts";
import { createLogger } from "./shared/logger.ts";
import { enqueueDueDsrRemindersForAllOrgs } from "./modules/consent/index.ts";
import { PURGE_DRAFTS_DAILY_JOB, TRANSFERS_DAILY_JOB } from "./modules/students/index.ts";
import { registerFeature002 } from "./startup.ts";

/**
 * Background worker entry point (T006, T030). Connects as app_job only. Every job goes through runJob, which
 * verifies the HMAC envelope and re-checks organization/actor before running in a tenant transaction.
 * Rejections are final (no retry); handler errors are retried by pg-boss.
 */
const config = loadConfig();
const log = createLogger();
const conn = connectionFor(config, "app_job");
const db = new Kysely<DB>({
  dialect: new PostgresDialect({
    pool: newPool({ ...conn, max: 5 }, (code) => log.warn({ code }, "db idle client error")),
  }),
});
const reporter = createDbErrorReporter(db);
const ring = keyRings(config).job;
const email = smtpEmailSender({ host: config.SMTP_HOST, port: config.SMTP_PORT, from: config.SMTP_FROM });
registerIdentityJobs({ email, appOrigin: config.APP_ORIGIN, now: () => new Date() });
registerTenancyJobs({ email, appOrigin: config.APP_ORIGIN, now: () => new Date() });
const storage = localFileStorage(config.FILE_STORAGE_DIR);
registerExportJobs({ storage, now: () => new Date() });
registerAuditJobs({ now: () => new Date() });
registerErrorAlertJob({ email, to: config.OPS_ALERT_EMAIL ?? null, now: () => new Date() });
registerTenancyExporter();
registerAuditExporter();
const boss = createPgBoss(conn);
const queue = pgBossQueue(boss);
// 002: student access provider + real ConsentSubjectDirectory (consent gate), student_photo purpose (M3 checkpoint),
// files.scan / files.normalize_image (ClamdScanner from CLAMD_*; fake scanner only in development/test), export.bundle.
registerFeature002({ db, storage, queue, ring, config, now: () => new Date() });

boss.on("error", (err) => void reporter.capture(err, { source: "worker" }).catch(() => undefined));
await boss.start();
for (const name of registeredJobNames()) {
  await ensureQueue(boss, name);
  // files.scan runs with the same local concurrency as the in-process scanner limit (CLAMD_MAX_CONCURRENCY).
  const options = name === SCAN_JOB ? { localConcurrency: config.CLAMD_MAX_CONCURRENCY, batchSize: 1 } : {};
  await boss.work(name, options, async (jobs) => {
    for (const job of jobs) {
      const outcome = await runJob({ db, ring }, job.data);
      if (outcome.status === "rejected") log.warn({ job: name, reason: outcome.reason }, "job rejected");
    }
  });
}
log.info({ queues: registeredJobNames().length }, "worker started");

// Periodic platform jobs (pg-boss scheduling is disabled because runtime roles have no DDL rights).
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
// 002 T050 / FR-082a: expired server drafts of every organization (platform job, migration 0022).
schedule(PURGE_DRAFTS_DAILY_JOB, "day");
// 002 T147 / FR-078: pending transfers expire after 14 days, accepted transfers apply on their date (migration 0026).
schedule(TRANSFERS_DAILY_JOB, "day");
// D-35: expired export files (001 + 002) are deleted from storage and marked expired (platform job, migration 0026).
schedule(EXPORT_CLEANUP_JOB, "day");
// 002 T078 / FR-018a: data-request due reminders, per organization with due requests (migration 0023, IDs only).
const dsrReminders = () =>
  void enqueueDueDsrRemindersForAllOrgs(db, queue, ring, new Date().toISOString().slice(0, 10)).catch((err) =>
    log.error({ err }, "dsr reminder fan-out failed"),
  );
dsrReminders();
setInterval(dsrReminders, HOUR).unref();

const shutdown = async () => {
  await boss.stop({ graceful: true });
  await db.destroy();
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
