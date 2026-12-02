import type { Kysely } from "kysely";
import type { DB } from "../db/types.ts";
import type { FileStorage, JobKeyRing, JobQueue } from "../modules/platform/index.ts";
import type { Clock } from "./clock.ts";

/** Dependencies shared by application services (composition root builds them once). */
export interface ServiceDeps {
  /** app_user connection: every tenant/user request. */
  db: Kysely<DB>;
  /** app_platform connection: platform administration only (FR-025). */
  platformDb: Kysely<DB>;
  clock: Clock;
  jobs: { queue: JobQueue; ring: JobKeyRing };
  mfaRing: { current: number; keys: Record<number, string> };
  appOrigin: string;
  files: { storage: FileStorage; signingKey: string };
  appEnv: "development" | "test" | "staging" | "production";
}
