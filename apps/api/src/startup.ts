import type { Kysely } from "kysely";
import type { AppConfig } from "./config/index.ts";
import type { DB } from "./db/types.ts";
import {
  ClamdScanner,
  fakeScanner,
  registerBundleJobs,
  registerFileJobs,
  type FileStorage,
  type JobKeyRing,
  type JobQueue,
  type MalwareScanner,
} from "./modules/platform/index.ts";
import { registerConsentJobs } from "./modules/consent/index.ts";
import { registerImportJobs } from "./modules/imports/index.ts";
import { registerStudentExporters, registerStudentsModule } from "./modules/students/index.ts";

/**
 * Feature 002 startup wiring shared by the API and the worker entry points (implementation-status "Việc nối còn
 * treo"). The API registers the same job definitions so payloads are validated before enqueueing; only the worker
 * runs the handlers.
 */
export type StartupConfig = Pick<
  AppConfig,
  "APP_ENV" | "MALWARE_SCANNER" | "CLAMD_HOST" | "CLAMD_PORT" | "CLAMD_MAX_CONCURRENCY" | "CLAMD_TIMEOUT_MS"
>;

/** ClamdScanner from CLAMD_*; the fake scanner (EICAR only) is accepted in development/test only (FR-051a). */
export function scannerFromConfig(config: StartupConfig): MalwareScanner {
  if (config.MALWARE_SCANNER === "fake") {
    if (config.APP_ENV !== "development" && config.APP_ENV !== "test")
      throw new Error("MALWARE_SCANNER=fake is allowed only in development/test");
    return fakeScanner();
  }
  return new ClamdScanner({ host: config.CLAMD_HOST, port: config.CLAMD_PORT });
}

export function registerFeature002(deps: {
  db: Kysely<DB>;
  storage: FileStorage | null;
  queue: JobQueue;
  ring: JobKeyRing;
  config: StartupConfig;
  now: () => Date;
}): void {
  registerStudentsModule({ db: deps.db });
  registerFileJobs({
    storage: deps.storage,
    scanner: scannerFromConfig(deps.config),
    queue: deps.queue,
    ring: deps.ring,
    maxConcurrency: deps.config.CLAMD_MAX_CONCURRENCY,
    scanTimeoutMs: deps.config.CLAMD_TIMEOUT_MS,
    appEnv: deps.config.APP_ENV,
    now: deps.now,
  });
  registerBundleJobs({ storage: deps.storage, now: deps.now });
  registerStudentExporters({ storage: deps.storage, now: deps.now }); // US11 (Lane E)
  registerConsentJobs(); // US3 T078: consent.dsr_due_reminders
  // US7 T132: import_source file purpose + imports.inspect/validate/apply/undo/purge.
  registerImportJobs({
    db: deps.db,
    storage: deps.storage,
    queue: deps.queue,
    ring: deps.ring,
    now: deps.now,
  });
}
