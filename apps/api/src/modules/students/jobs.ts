import { sql } from "kysely";
import { z } from "zod";
import { recordAudit } from "../audit/index.ts";
import { enqueueSystemTenantJob, registerJob, type JobKeyRing, type JobQueue } from "../platform/index.ts";

/**
 * Students background jobs (T050).
 *
 * - `students.purge_drafts_daily` is a PLATFORM job (no organization, actor "scheduler") that the worker enqueues
 *   once a day. It works only through `students_platform_purge_drafts()` (migration 0022), which iterates
 *   organizations and deletes drafts unchanged for 7 days (FR-082a), returning a count only.
 * - `students.purge_drafts` is the per-organization SYSTEM tenant job (actor "scheduler", no role): system jobs see no
 *   child rows, so it works only through `students_job_purge_drafts()` (data-model §3.3). Kept for on-demand runs.
 */
export const PURGE_DRAFTS_JOB = "students.purge_drafts";
export const PURGE_DRAFTS_DAILY_JOB = "students.purge_drafts_daily";
/**
 * US10 (T147, FR-078/FR-079): daily PLATFORM job — pending transfers older than 14 days expire, accepted transfers
 * whose effective date has come are applied (`students_platform_transfers_daily()`, migration 0026). Each handled
 * transfer is audited (system actor; IDs / statuses only).
 */
export const TRANSFERS_DAILY_JOB = "students.transfers_daily";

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
  registerJob({
    name: PURGE_DRAFTS_DAILY_JOB,
    tenantScoped: false,
    systemActors: ["scheduler"],
    payload: z.object({}).strict(),
    async handler(ctx) {
      await sql`select students_platform_purge_drafts()`.execute(ctx.trx);
    },
  });
  registerJob({
    name: TRANSFERS_DAILY_JOB,
    tenantScoped: false,
    systemActors: ["scheduler"],
    payload: z.object({}).strict(),
    async handler(ctx) {
      const { rows } = await sql<{
        organization_id: string;
        transfer_id: string;
        student_id: string;
        outcome: string;
        parent_role_missing: number;
      }>`select organization_id, transfer_id, student_id, outcome, parent_role_missing
         from students_platform_transfers_daily()`.execute(ctx.trx);
      // Audit rows belong to the transfer's organization: the transaction-local tenant context is narrowed to that
      // organization for the audit insert only (audit_append checks it), then cleared again.
      for (const r of rows) {
        await sql`select set_config('app.org_id', ${r.organization_id}, true)`.execute(ctx.trx);
        await recordAudit(ctx.trx, {
          organizationId: r.organization_id,
          actorType: "system",
          action:
            r.outcome === "applied"
              ? "transfer.applied"
              : r.outcome === "expired"
                ? "transfer.expired"
                : "transfer.cancelled",
          targetType: "student",
          targetId: r.student_id,
          outcome: "success",
          after: { transferId: r.transfer_id, status: r.outcome, count: r.parent_role_missing },
        });
        await sql`select set_config('app.org_id', '', true)`.execute(ctx.trx);
      }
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
