import { sql } from "kysely";
import { z } from "zod";
import { recordAudit } from "../../audit/index.ts";
import type { FileStorage } from "../files/storage.ts";
import { registerJob } from "../jobs/jobs.ts";

/**
 * Expired export cleanup (001 + 002 exports; founder D-35 "dọn tệp export hết hạn"). Export files are downloadable
 * for 24 h (EXPORT_TTL_MS); after that the stored content must not linger. Daily PLATFORM job (actor "scheduler",
 * no organization) working only through two narrow SECURITY DEFINER functions (migration 0026):
 *   1. `platform_expired_export_files(limit)` → (file_id, storage_key) of ready exports past `expires_at`;
 *   2. the content is removed from storage here (idempotent: a missing object is fine);
 *   3. `platform_mark_exports_expired(ids)` → exports `expired`, file objects `deleted_at`.
 * A crash between 2 and 3 only repeats step 2 next run. Audit: one platform event with the count (no IDs, no names).
 */
export const EXPORT_CLEANUP_JOB = "export.cleanup_expired_daily";
const BATCH = 200;

export function registerExportCleanupJob(deps: { storage: FileStorage | null }) {
  registerJob({
    name: EXPORT_CLEANUP_JOB,
    tenantScoped: false,
    systemActors: ["scheduler"],
    payload: z.object({}).strict(),
    async handler(ctx) {
      if (!deps.storage) throw new Error("file storage not configured");
      let total = 0;
      for (let round = 0; round < 50; round++) {
        const { rows } = await sql<{ file_id: string; storage_key: string }>`
          select file_id, storage_key from platform_expired_export_files(${BATCH})`.execute(ctx.trx);
        if (rows.length === 0) break;
        for (const r of rows) await deps.storage.remove(r.storage_key);
        const { rows: marked } = await sql<{ n: number }>`
          select platform_mark_exports_expired(${rows.map((r) => r.file_id)}::uuid[]) as n`.execute(ctx.trx);
        total += Number(marked[0]?.n ?? 0);
        if (rows.length < BATCH) break;
      }
      if (total > 0)
        await recordAudit(ctx.trx, {
          organizationId: null,
          actorType: "system",
          action: "export.expired_cleanup",
          outcome: "success",
          reason: `count:${total}`,
        });
    },
  });
}
