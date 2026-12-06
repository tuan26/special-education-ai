import { type Kysely, sql } from "kysely";
import { z } from "zod";
import type { DB } from "../../db/types.ts";
import type { TenantContext } from "../authz/index.ts";
import {
  enqueueTenantJob,
  type FileStorage,
  type JobKeyRing,
  type JobQueue,
  registerFilePurpose,
  registerJob,
} from "../platform/index.ts";
import {
  APPLY_JOB,
  IMPORTS_MAINTENANCE_ACTOR,
  INSPECT_JOB,
  PURGE_JOB,
  UNDO_JOB,
  VALIDATE_JOB,
} from "./application/batch-service.ts";
import { jobTenantContext } from "./application/context.ts";
import {
  failBatch,
  loadBatch,
  readSource,
  runApplyChunk,
  runUndo,
  runValidate,
} from "./application/pipeline.ts";
import { IMPORT_MAX_BYTES } from "./application/upload-check.ts";
import { looksLikeText } from "./infra/csv.ts";
import { detectFormat, ReadError, spreadsheetReader, type ImportFormat } from "./infra/xlsx-reader.ts";

/**
 * Import jobs (T132, contracts/internal-interfaces.md §5). User-initiated jobs run with the importer's signed
 * active role (`requireActiveRole`), re-read the branch scopes, and only ever read a `clean` source file through the
 * platform read gate (FR-051a). Idempotency keys: `imports.<stage>:<batchId>:<n>`.
 *
 * - imports.inspect: waits for the scan verdict (throws while `pending` so the queue retries with backoff), then
 *   re-checks the format and ZIP limits WITH the real byte counter, counts rows (≤ 5,000) → ready_for_review.
 *   Infected / scan failed / unreadable / over the limits → `failed` with a code; the source file is deleted.
 *   No row is staged here: values are staged only by validate, after the S2 consent filter (FQ-3).
 * - imports.validate: mapping applied, rows staged (pipeline.runValidate).
 * - imports.apply: one chunk of 100 rows per job, next chunk enqueued until done; notifies the importer at the end.
 * - imports.undo: FR-063 (pipeline.runUndo).
 * - imports.purge (system actor `system:imports-maintenance`): `imports_job_purge()` clears staged values of
 *   batches past `purge_after` (7 days) and returns their source files, whose content is deleted here.
 */
export interface ImportJobDeps {
  db: Kysely<DB>;
  storage: FileStorage | null;
  queue: JobQueue;
  ring: JobKeyRing;
  now: () => Date;
}

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

let purposeRegistered = false;
/** File purpose `import_source` (FR-056a): ≤ 10 MB, XLSX or CSV by content, scanned; readable only by its uploader. */
export function registerImportSourcePurpose(): void {
  if (purposeRegistered) return;
  registerFilePurpose("import_source", {
    maxBytes: IMPORT_MAX_BYTES,
    contentTypes: [XLSX, "text/csv"],
    detectTextType: (data) => (looksLikeText(data) ? "text/csv" : undefined),
    scan: true,
    auditDownload: false,
    async canRead(_trx, ctx, file) {
      return file.organization_id === ctx.organizationId && file.created_by === ctx.userId;
    },
  });
  purposeRegistered = true;
}

export function registerImportJobs(deps: ImportJobDeps): void {
  registerImportSourcePurpose();
  const storage = () => {
    if (!deps.storage) throw new Error("file storage not configured");
    return deps.storage;
  };
  const pdeps = () => ({ db: deps.db, storage: storage(), now: deps.now });
  const next = (ctx: TenantContext, name: string, payload: object, key: string) =>
    enqueueTenantJob(deps.queue, deps.ring, ctx, name, payload, { idempotencyKey: key });

  registerJob({
    name: INSPECT_JOB,
    tenantScoped: true,
    requireActiveRole: true,
    payload: z.object({ batchId: z.uuid(), attempt: z.number().int().min(1).max(10_000) }).strict(),
    async handler(job, p) {
      const ctx = await jobTenantContext(job, `job:${INSPECT_JOB}`);
      const batch = await loadBatch(job.trx, p.batchId);
      if (!ctx || !batch || batch.status !== "checking" || batch.mapping_confirmed_at) return;
      const file = batch.source_file_id
        ? await job.trx
            .selectFrom("file_objects")
            .select(["scan_status", "storage_key"])
            .where("id", "=", batch.source_file_id)
            .executeTakeFirst()
        : undefined;
      if (!file) return void (await failBatch(job.trx, batch.id, "unreadable"));
      if (file.scan_status === "pending") throw new Error("scan_pending"); // retried by the queue
      if (file.scan_status === "infected") return void (await failBatch(job.trx, batch.id, "malware"));
      if (file.scan_status !== "clean") return void (await failBatch(job.trx, batch.id, "scan_failed"));
      const fail = async (code: string) => {
        await storage().remove(file.storage_key);
        await job.trx
          .updateTable("file_objects")
          .set({ deleted_at: deps.now() })
          .where("id", "=", batch.source_file_id!)
          .execute();
        await failBatch(job.trx, batch.id, code);
      };
      try {
        const buf = await readSource(job.trx, storage(), batch);
        const { format } = await detectFormat(buf);
        if (format !== batch.file_format) return void (await fail("file_rejected_format"));
        const sheets = await spreadsheetReader.listSheets(buf, format as ImportFormat);
        const sheet = await spreadsheetReader.readSheet(buf, format as ImportFormat, {
          sheetName: sheets[0] ?? null,
        });
        await job.trx
          .updateTable("import_batches")
          .set({
            status: "ready_for_review",
            sheet_name: format === "csv" ? null : (sheets[0] ?? null),
            csv_encoding: sheet.encoding ?? null,
            csv_delimiter: sheet.delimiter ?? null,
            row_count: sheet.rows.length,
            version: sql`version + 1`,
          })
          .where("id", "=", batch.id)
          .execute();
      } catch (e) {
        if (e instanceof ReadError) return void (await fail(e.code));
        throw e;
      }
    },
  });

  registerJob({
    name: VALIDATE_JOB,
    tenantScoped: true,
    requireActiveRole: true,
    payload: z.object({ batchId: z.uuid(), version: z.number().int().min(1) }).strict(),
    async handler(job, p) {
      const ctx = await jobTenantContext(job, `job:${VALIDATE_JOB}`);
      const batch = await loadBatch(job.trx, p.batchId);
      if (
        !ctx ||
        !batch ||
        batch.status !== "checking" ||
        !batch.mapping_confirmed_at ||
        batch.version !== p.version
      )
        return;
      await runValidate(pdeps(), job.trx, ctx, batch);
    },
  });

  registerJob({
    name: APPLY_JOB,
    tenantScoped: true,
    requireActiveRole: true,
    payload: z.object({ batchId: z.uuid(), chunk: z.number().int().min(0).max(100) }).strict(),
    async handler(job, p) {
      const ctx = await jobTenantContext(job, `job:${APPLY_JOB}`);
      const batch = await loadBatch(job.trx, p.batchId);
      if (!ctx || !batch || batch.status !== "importing") return;
      const more = await runApplyChunk(
        pdeps(),
        job.trx,
        ctx,
        batch,
        `job:${APPLY_JOB}:${p.batchId}:${p.chunk}`,
      );
      if (more)
        await next(
          ctx,
          APPLY_JOB,
          { batchId: p.batchId, chunk: p.chunk + 1 },
          `${APPLY_JOB}:${p.batchId}:${p.chunk + 1}`,
        );
    },
  });

  registerJob({
    name: UNDO_JOB,
    tenantScoped: true,
    requireActiveRole: true,
    payload: z.object({ batchId: z.uuid() }).strict(),
    async handler(job, p) {
      const ctx = await jobTenantContext(job, `job:${UNDO_JOB}`);
      const batch = await loadBatch(job.trx, p.batchId);
      if (!ctx || !batch || (batch.status !== "completed" && batch.status !== "partially_completed")) return;
      await runUndo(pdeps(), job.trx, ctx, batch, `job:${UNDO_JOB}:${p.batchId}`);
    },
  });

  registerJob({
    name: PURGE_JOB,
    tenantScoped: true,
    systemActors: [IMPORTS_MAINTENANCE_ACTOR],
    payload: z.object({ day: z.iso.date() }).strict(),
    async handler(job) {
      const purged = await sql<{ batch_id: string; source_file_id: string | null }>`
        select * from imports_job_purge()`.execute(job.trx);
      for (const r of purged.rows) {
        if (!r.source_file_id) continue;
        const f = await job.trx
          .selectFrom("file_objects")
          .select("storage_key")
          .where("id", "=", r.source_file_id)
          .where("deleted_at", "is", null)
          .executeTakeFirst();
        if (!f) continue;
        await storage().remove(f.storage_key);
        await job.trx
          .updateTable("file_objects")
          .set({ deleted_at: deps.now() })
          .where("id", "=", r.source_file_id)
          .execute();
      }
    },
  });
}
