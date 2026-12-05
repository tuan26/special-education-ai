import { sql } from "kysely";
import { z } from "zod";
import { enqueueSystemTenantJob, registerJob, type JobKeyRing, type JobQueue } from "../platform/index.ts";

/**
 * Students background jobs (T050). `students.purge_drafts` is a SYSTEM tenant job (actor "scheduler", no role):
 * system jobs see no child rows, so it works only through `students_job_purge_drafts()` (data-model §3.3), which
 * deletes the organization's drafts unchanged for 7 days (FR-082a) and returns a count only.
 */
export const PURGE_DRAFTS_JOB = "students.purge_drafts";

export function registerStudentsJobs(): void {
  registerJob({
    name: PURGE_DRAFTS_JOB,
    tenantScoped: true,
    systemActors: ["scheduler"],
    payload: z.object({ day: z.iso.date() }).strict(),
    async handler(ctx) {
      await sql`select students_job_purge_drafts()`.execute(ctx.trx);
    },
  });
}

/** Enqueues the purge for one organization, once per day (idempotency key). */
export function enqueueDraftPurge(queue: JobQueue, ring: JobKeyRing, organizationId: string, day: string) {
  return enqueueSystemTenantJob(
    queue,
    ring,
    "scheduler",
    organizationId,
    PURGE_DRAFTS_JOB,
    { day },
    {
      idempotencyKey: `${PURGE_DRAFTS_JOB}:${organizationId}:${day}`,
    },
  );
}
