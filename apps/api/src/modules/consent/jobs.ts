import { type Kysely, sql } from "kysely";
import type { DB } from "../../db/types.ts";
import { z } from "zod";
import {
  enqueueSystemTenantJob,
  notifyUser,
  registerJob,
  type JobKeyRing,
  type JobQueue,
} from "../platform/index.ts";

/**
 * Consent background jobs (T078, FR-018a; contracts/internal-interfaces.md §5). `consent.dsr_due_reminders` is a
 * SYSTEM tenant job (actor `system:consent-reminders`, no role): it sees no child rows and works only through
 * `consent_job_due_requests()` (data-model §3.3), which returns IDs of open requests due within the warning window
 * (or overdue). Each assignee gets a fixed-template in-app notification (no child data). Idempotent per org and day.
 */
export const DSR_DUE_REMINDERS_JOB = "consent.dsr_due_reminders";
export const CONSENT_REMINDER_ACTOR = "system:consent-reminders";

export function registerConsentJobs(): void {
  registerJob({
    name: DSR_DUE_REMINDERS_JOB,
    tenantScoped: true,
    systemActors: [CONSENT_REMINDER_ACTOR],
    payload: z.object({ day: z.iso.date() }).strict(),
    async handler(ctx) {
      const rows = (
        await sql<{
          request_id: string;
          assignee_user_id: string | null;
        }>`select request_id, assignee_user_id from consent_job_due_requests()`.execute(ctx.trx)
      ).rows;
      for (const r of rows) {
        if (!r.assignee_user_id) continue; // unassigned items show in the managers' worklist
        await notifyUser(
          ctx.trx,
          { organizationId: ctx.organizationId! },
          { userId: r.assignee_user_id, kind: "dsr.due_soon", refType: "data_request", refId: r.request_id },
        );
      }
    },
  });
}

/** Enqueues the reminders for one organization, once per day (idempotency key `orgId:date`). */
export function enqueueDsrDueReminders(
  queue: JobQueue,
  ring: JobKeyRing,
  organizationId: string,
  day: string,
) {
  return enqueueSystemTenantJob(
    queue,
    ring,
    CONSENT_REMINDER_ACTOR,
    organizationId,
    DSR_DUE_REMINDERS_JOB,
    { day },
    { idempotencyKey: `${DSR_DUE_REMINDERS_JOB}:${organizationId}:${day}` },
  );
}

/**
 * Daily fan-out run by the worker (platform context, app_job): enqueues the per-organization reminder job only for
 * organizations that have an open request due within their warning window (migration 0023 returns IDs only).
 * Idempotent per organization and day through the job idempotency key.
 */
export async function enqueueDueDsrRemindersForAllOrgs(
  db: Kysely<DB>,
  queue: JobQueue,
  ring: JobKeyRing,
  day: string,
): Promise<number> {
  const orgs = (
    await sql<{ o: string }>`select o from consent_platform_orgs_with_due_requests() as o`.execute(db)
  ).rows;
  for (const { o } of orgs) await enqueueDsrDueReminders(queue, ring, o, day);
  return orgs.length;
}
