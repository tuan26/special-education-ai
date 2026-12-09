import { createHash } from "node:crypto";
import type { Transaction } from "kysely";
import { sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { AppError, NotFoundError, ValidationError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit } from "../../audit/index.ts";
import type { TenantContext } from "../../authz/index.ts";
import { getDataControls } from "../../consent/index.ts";
import { enqueueSystemTenantJob, enqueueTenantJob, neutralize, storeUpload } from "../../platform/index.ts";
import {
  type BatchMapping,
  FIELD_LABEL_VI,
  IMPORT_FIELDS,
  type ImportField,
  isS2Field,
  S2_FIELDS,
} from "../domain/fields.ts";
import { checkMapping, suggestMapping } from "../domain/mapping.ts";
import { MESSAGES } from "../domain/validate.ts";
import { ReadError, spreadsheetReader, type ImportFormat } from "../infra/xlsx-reader.ts";
import { assertCan, InvalidStateError, inImportTx, RealDataLockedError } from "./context.ts";
import {
  type BatchRow,
  CANCEL_REQUESTED,
  cellsOf,
  type DuplicateRef,
  loadBatch,
  readBatchSheet,
  readSource,
  refreshCounts,
  releaseLocks,
  revalidateRow,
  type StagedRow,
  todayOf,
  type RejectedField,
} from "./pipeline.ts";
import { precheckUpload, UPLOAD_REJECTION_VI, UploadRejectedError } from "./upload-check.ts";

/**
 * Batch service (T131, FR-056 → FR-063a, contracts/api-v1.md §8). Request-side operations; the heavy work runs in
 * the imports.* jobs (jobs.ts). A batch is visible only to its creator or the owner (RLS `batch_access`); every
 * other caller — including another organization — gets 404. Audit entries carry ids, statuses and counts only.
 */
type Deps = Pick<ServiceDeps, "db" | "clock" | "jobs" | "files">;
type Meta = { ip: string; requestId: string };

export const INSPECT_JOB = "imports.inspect";
export const VALIDATE_JOB = "imports.validate";
export const APPLY_JOB = "imports.apply";
export const UNDO_JOB = "imports.undo";
export const PURGE_JOB = "imports.purge";
export const IMPORTS_MAINTENANCE_ACTOR = "system:imports-maintenance";
export const ERROR_REPORT_TTL_MS = 24 * 60 * 60 * 1000;
export const UNDO_WINDOW_MS = 48 * 60 * 60 * 1000;

const FAILURE_VI: Record<string, string> = {
  ...UPLOAD_REJECTION_VI,
  malware: "Tệp không an toàn (phát hiện mã độc) nên đã bị loại bỏ.",
  scan_failed: "Chưa xác nhận được tệp an toàn. Vui lòng tải lại tệp sau.",
  too_many_rows: "Tệp có quá 5.000 dòng dữ liệu. Hãy chia thành nhiều tệp.",
  no_header: "Không tìm thấy dòng tiêu đề trong trang tính đã chọn.",
  sheet_not_found: "Không tìm thấy trang tính đã chọn.",
  real_data_locked: "Trung tâm chưa được bật dữ liệu thật; chỉ nhập được dữ liệu giả lập.",
  cancelled_by_user: "Lô đã dừng theo yêu cầu; các dòng đã nhập được giữ lại và có thể hoàn tác.",
};

const audit = (
  ctx: TenantContext,
  meta: Meta,
  action: string,
  batchId: string,
  after: Record<string, unknown>,
) => ({
  organizationId: ctx.organizationId,
  actorType: "user" as const,
  actorUserId: ctx.userId,
  action,
  targetType: "import_batch",
  targetId: batchId,
  outcome: "success" as const,
  after,
  ipAddress: meta.ip,
  requestId: meta.requestId,
});

const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);

async function requireBatch(trx: Transaction<DB>, id: string): Promise<BatchRow> {
  const b = await loadBatch(trx, id);
  if (!b) throw NotFoundError();
  return b;
}

function enqueue(deps: Deps, ctx: TenantContext, name: string, payload: object, key: string) {
  return enqueueTenantJob(deps.jobs.queue, deps.jobs.ring, ctx, name, payload, { idempotencyKey: key });
}

/** Opportunistic daily purge of the organization (FR-061) whenever someone uses imports. */
async function enqueueDailyPurge(deps: Deps, ctx: TenantContext) {
  const day = todayOf(deps.clock.now());
  await enqueueSystemTenantJob(
    deps.jobs.queue,
    deps.jobs.ring,
    IMPORTS_MAINTENANCE_ACTOR,
    ctx.organizationId,
    PURGE_JOB,
    { day },
    { idempotencyKey: `${PURGE_JOB}:${ctx.organizationId}:${day}` },
  ).catch(() => undefined);
}

// ---------------------------------------------------------------------------------------------------------------
// Views

export async function batchView(trx: Transaction<DB>, ctx: TenantContext, id: string) {
  // canUndo uses the database clock, like imports_undo_request (FR-086a: one time source per flow).
  const b = await trx
    .selectFrom("import_batches")
    .selectAll()
    .select(sql<boolean>`coalesce(undo_deadline >= now(), false)`.as("undo_open"))
    .where("id", "=", id)
    .executeTakeFirst();
  if (!b) throw NotFoundError();
  const previous = await trx
    .selectFrom("import_batches")
    .select(["id", "completed_at"])
    .where("file_sha256", "=", b.file_sha256)
    .where("id", "<>", b.id)
    .where("status", "in", ["completed", "partially_completed"])
    .orderBy("completed_at", "desc")
    .executeTakeFirst();
  const counts = (b.counts ?? {}) as Record<string, number>;
  const undoDeadline = b.undo_deadline ? new Date(b.undo_deadline) : null;
  const mayUndo = ctx.activeRole === "owner" || b.created_by === ctx.userId;
  const failure = b.failure_code && b.failure_code !== CANCEL_REQUESTED ? b.failure_code : null;
  return {
    id: b.id,
    status: b.status as never,
    fileFormat: b.file_format as ImportFormat,
    sheetName: b.sheet_name,
    csvEncoding: b.csv_encoding as never,
    csvDelimiter: b.csv_delimiter as never,
    rowCount: b.row_count,
    counts: {
      valid: counts.valid ?? 0,
      warning: counts.warning ?? 0,
      error: counts.error ?? 0,
      duplicate: counts.duplicate ?? 0,
      created: counts.created ?? 0,
      filled: counts.filled ?? 0,
      skipped: counts.skipped ?? 0,
      failed: counts.failed ?? 0,
      rejectedFields: counts.rejectedFields ?? 0,
    },
    failureCode: (failure === "cancelled_by_user" ? null : failure) as never,
    failureMessage: failure ? (FAILURE_VI[failure] ?? FAILURE_VI.unreadable!) : null,
    mappingConfirmed: b.mapping_confirmed_at !== null,
    hasExternalLinks: (b.mapping as { hasExternalLinks?: boolean } | null)?.hasExternalLinks === true,
    previousImport: previous?.completed_at
      ? { batchId: previous.id, completedAt: new Date(previous.completed_at).toISOString() }
      : null,
    createdAt: new Date(b.created_at).toISOString(),
    confirmedAt: iso(b.confirmed_at),
    completedAt: iso(b.completed_at),
    undoDeadline: iso(undoDeadline),
    undoneAt: iso(b.undone_at),
    canUndo:
      mayUndo &&
      (b.status === "completed" || b.status === "partially_completed") &&
      b.undone_at === null &&
      b.undo_requested_at === null &&
      b.undo_open,
    createdByMe: b.created_by === ctx.userId,
    version: b.version,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Upload

export async function createBatch(
  deps: Deps,
  ctx: TenantContext,
  input: { bytes: Buffer; declaredName?: string },
  meta: Meta,
) {
  assertCan(ctx, "import.run");
  let checked: Awaited<ReturnType<typeof precheckUpload>>;
  try {
    checked = await precheckUpload(input.bytes);
  } catch (e) {
    if (e instanceof UploadRejectedError)
      throw new AppError(422, "file_rejected", UPLOAD_REJECTION_VI[e.code], [
        { path: "file", message: e.code },
      ]);
    throw e;
  }
  const id = newId();
  await inImportTx(deps.db, ctx, async (trx) => {
    // US7-6: a non-synthetic organization without the platform switch cannot import (FR-069).
    const org = await trx
      .selectFrom("organizations")
      .select("is_synthetic")
      .where("id", "=", ctx.organizationId)
      .executeTakeFirst();
    if (!org?.is_synthetic) {
      const controls = await getDataControls(deps.db, ctx);
      if (!controls.realDataEnabled) throw RealDataLockedError();
    }
    const file = await storeUpload(
      deps,
      ctx,
      {
        purpose: "import_source",
        bytes: input.bytes,
        ...(input.declaredName ? { declaredName: input.declaredName } : {}),
      },
      { trx },
    );
    await trx
      .insertInto("import_batches")
      .values({
        id,
        organization_id: ctx.organizationId,
        created_by: ctx.userId,
        source_file_id: file.id,
        file_sha256: createHash("sha256").update(input.bytes).digest(),
        file_format: checked.format,
        status: "checking",
        mapping: checked.hasExternalLinks ? JSON.stringify({ hasExternalLinks: true }) : null,
        counts: "{}",
        // purge_after: column default now() + 7 days. It must come from the DATABASE clock, the clock
        // `imports_job_purge()` compares it with (an application-clock value purged fresh batches under skew).
      })
      .execute();
    await recordAudit(
      trx,
      audit(ctx, meta, "import.batch_created", id, { status: "checking", fileId: file.id }),
    );
  });
  await enqueue(deps, ctx, INSPECT_JOB, { batchId: id, attempt: 1 }, `${INSPECT_JOB}:${id}:1`);
  await enqueueDailyPurge(deps, ctx);
  return { batchId: id, status: "checking" as const };
}

/** POST /imports/{bid}/replace-file (FR-063a): same batch, new file, everything re-checked. */
export async function replaceFile(
  deps: Deps,
  ctx: TenantContext,
  batchId: string,
  input: { bytes: Buffer; declaredName?: string },
  meta: Meta,
) {
  assertCan(ctx, "import.run");
  await inImportTx(deps.db, ctx, async (trx) => {
    const b = await requireBatch(trx, batchId);
    if (b.status !== "ready_for_review" && b.status !== "failed") throw InvalidStateError();
  });
  let checked: Awaited<ReturnType<typeof precheckUpload>>;
  try {
    checked = await precheckUpload(input.bytes);
  } catch (e) {
    if (e instanceof UploadRejectedError)
      throw new AppError(422, "file_rejected", UPLOAD_REJECTION_VI[e.code], [
        { path: "file", message: e.code },
      ]);
    throw e;
  }
  const version = await inImportTx(deps.db, ctx, async (trx) => {
    const b = await requireBatch(trx, batchId);
    if (b.status !== "ready_for_review" && b.status !== "failed") throw InvalidStateError();
    const file = await storeUpload(
      deps,
      ctx,
      {
        purpose: "import_source",
        bytes: input.bytes,
        ...(input.declaredName ? { declaredName: input.declaredName } : {}),
      },
      { trx },
    );
    if (b.source_file_id) await deleteSourceFile(deps, trx, b.source_file_id);
    const mapping = b.mapping as (BatchMapping & { hasExternalLinks?: boolean }) | null;
    const keepMapping = mapping?.columns ? { ...mapping, hasExternalLinks: checked.hasExternalLinks } : null;
    const r = await trx
      .updateTable("import_batches")
      .set({
        source_file_id: file.id,
        file_sha256: createHash("sha256").update(input.bytes).digest(),
        file_format: checked.format,
        csv_encoding: null,
        csv_delimiter: null,
        sheet_name: null,
        status: "checking",
        failure_code: null,
        mapping_confirmed_at: null,
        mapping: keepMapping
          ? JSON.stringify(keepMapping)
          : checked.hasExternalLinks
            ? JSON.stringify({ hasExternalLinks: true })
            : null,
        version: sql`version + 1`,
      })
      .where("id", "=", batchId)
      .returning("version")
      .executeTakeFirstOrThrow();
    await recordAudit(
      trx,
      audit(ctx, meta, "import.file_replaced", batchId, { status: "checking", fileId: file.id }),
    );
    return r.version;
  });
  await enqueue(
    deps,
    ctx,
    INSPECT_JOB,
    { batchId, attempt: version },
    `${INSPECT_JOB}:${batchId}:${version}`,
  );
  return { batchId, status: "checking" as const };
}

async function deleteSourceFile(deps: Pick<Deps, "files">, trx: Transaction<DB>, fileId: string) {
  const f = await trx
    .selectFrom("file_objects")
    .select(["storage_key"])
    .where("id", "=", fileId)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (!f) return;
  await deps.files.storage.remove(f.storage_key);
  await trx.updateTable("file_objects").set({ deleted_at: new Date() }).where("id", "=", fileId).execute();
}

// ---------------------------------------------------------------------------------------------------------------
// Read

export async function listBatches(deps: Deps, ctx: TenantContext) {
  assertCan(ctx, "import.run");
  await enqueueDailyPurge(deps, ctx);
  return inImportTx(deps.db, ctx, async (trx) => {
    const ids = await trx
      .selectFrom("import_batches")
      .select("id")
      .orderBy("created_at", "desc")
      .limit(50)
      .execute();
    const items = [];
    for (const { id } of ids) items.push(await batchView(trx, ctx, id));
    return { items };
  });
}

export async function getBatch(deps: Deps, ctx: TenantContext, id: string) {
  assertCan(ctx, "import.run");
  return inImportTx(deps.db, ctx, (trx) => batchView(trx, ctx, id));
}

/** The batch's source file is gone (purged after 7 days, cancelled, or never stored): a controlled 409, never 500. */
const SourceMissingError = () =>
  InvalidStateError(
    "Không còn tệp gốc của lô nhập này (đã hết hạn lưu hoặc đã bị xóa). Hãy tải tệp lên lại.",
  );

/** Runs a read of the source file for a request: missing file → 409, unreadable content → 400 (Lane H, g). */
async function fromSource<T>(b: { source_file_id: string | null }, read: () => Promise<T>): Promise<T> {
  if (!b.source_file_id) throw SourceMissingError();
  try {
    return await read();
  } catch (e) {
    if (e instanceof AppError && e.status === 404) throw SourceMissingError();
    if (e instanceof ReadError)
      throw ValidationError([{ path: "file", message: FAILURE_VI[e.code] ?? FAILURE_VI.unreadable! }]);
    throw e;
  }
}

export async function listSheets(deps: Deps, ctx: TenantContext, id: string) {
  assertCan(ctx, "import.run");
  return inImportTx(deps.db, ctx, async (trx) => {
    const b = await requireBatch(trx, id);
    if (b.status !== "ready_for_review") throw InvalidStateError();
    const sheets = await fromSource(b, async () =>
      spreadsheetReader.listSheets(
        await readSource(trx, deps.files.storage, b),
        b.file_format as ImportFormat,
      ),
    );
    return {
      sheets,
      selected: b.sheet_name,
      csvEncoding: b.csv_encoding as never,
      csvDelimiter: b.csv_delimiter as never,
    };
  });
}

export async function selectSheet(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  body: { sheetName: string; csvEncoding?: string | undefined; csvDelimiter?: string | undefined },
) {
  assertCan(ctx, "import.run");
  return inImportTx(deps.db, ctx, async (trx) => {
    const b = await requireBatch(trx, id);
    if (b.status !== "ready_for_review") throw InvalidStateError();
    const isCsv = b.file_format === "csv";
    let sheet;
    if (!b.source_file_id) throw SourceMissingError();
    try {
      sheet = await readBatchSheet(trx, deps.files.storage, b, {
        ...(isCsv ? {} : { sheetName: body.sheetName }),
        ...(body.csvEncoding ? { csvEncoding: body.csvEncoding } : {}),
        ...(body.csvDelimiter ? { csvDelimiter: body.csvDelimiter } : {}),
      });
    } catch (e) {
      if (e instanceof ReadError)
        throw ValidationError([{ path: "sheetName", message: FAILURE_VI[e.code] ?? FAILURE_VI.unreadable! }]);
      if (e instanceof AppError && e.status === 404) throw SourceMissingError();
      throw e;
    }
    const prev = b.mapping as { hasExternalLinks?: boolean } | null;
    await trx
      .updateTable("import_batches")
      .set({
        sheet_name: isCsv ? null : body.sheetName,
        csv_encoding: isCsv ? (sheet.encoding ?? null) : null,
        csv_delimiter: isCsv ? (sheet.delimiter ?? null) : null,
        row_count: sheet.rows.length,
        mapping: prev?.hasExternalLinks ? JSON.stringify({ hasExternalLinks: true }) : null,
        mapping_confirmed_at: null,
        version: sql`version + 1`,
      })
      .where("id", "=", id)
      .execute();
    return batchView(trx, ctx, id);
  });
}

const s2Allowed = (ctx: TenantContext) => ctx.activeRole !== "admin_staff";

export async function mappingSuggestion(deps: Deps, ctx: TenantContext, id: string, templateId?: string) {
  assertCan(ctx, "import.run");
  return inImportTx(deps.db, ctx, async (trx) => {
    const b = await requireBatch(trx, id);
    if (b.status !== "ready_for_review") throw InvalidStateError();
    const sheet = await fromSource(b, () => readBatchSheet(trx, deps.files.storage, b));
    const suggestion = suggestMapping(sheet.header);
    const templates = await trx
      .selectFrom("import_mapping_templates")
      .select(["id", "name", "mapping"])
      .orderBy("name")
      .execute();
    const current = b.mapping as Partial<BatchMapping> | null;
    const tpl = templateId ? templates.find((t) => t.id === templateId) : undefined;
    const tplMap = tpl
      ? new Map(
          ((tpl.mapping as { columns?: { header: string; field: ImportField | null }[] }).columns ?? []).map(
            (c) => [c.header, c.field],
          ),
        )
      : null;
    const columns = suggestion.columns.map((c) => {
      let field: ImportField | null = c.field;
      if (current?.columns) field = current.columns.find((x) => x.index === c.index)?.field ?? null;
      if (tplMap?.has(c.header)) field = tplMap.get(c.header) ?? null;
      if (c.forbidden || (field && isS2Field(field) && !s2Allowed(ctx))) field = null;
      return { index: c.index, header: c.header, field, forbidden: c.forbidden, suggested: c.field };
    });
    return {
      columns,
      dateFormat: (current?.dateFormat ??
        (tpl?.mapping as BatchMapping | undefined)?.dateFormat ??
        "dmy") as never,
      fields: IMPORT_FIELDS.map((f) => ({
        field: f,
        label: FIELD_LABEL_VI[f],
        s2: isS2Field(f),
        allowed: !isS2Field(f) || s2Allowed(ctx),
      })),
      templates: templates.map((t) => ({ id: t.id, name: t.name })),
    };
  });
}

export async function confirmMapping(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  body: {
    mapping: { index: number; field: ImportField | null }[];
    dateFormat: BatchMapping["dateFormat"];
    s2SourceCodes: BatchMapping["s2SourceCodes"];
    templateId?: string | undefined;
    saveAsTemplate?: string | undefined;
  },
  meta: Meta,
) {
  assertCan(ctx, "import.run");
  const version = await inImportTx(deps.db, ctx, async (trx) => {
    const b = await requireBatch(trx, id);
    if (b.status !== "ready_for_review") throw InvalidStateError();
    const sheet = await fromSource(b, () => readBatchSheet(trx, deps.files.storage, b));
    const forbidden = new Set(
      suggestMapping(sheet.header)
        .columns.filter((c) => c.forbidden)
        .map((c) => c.index),
    );
    const errors: { path: string; message: string }[] = [];
    const columns = sheet.header.map((header, index) => {
      const field = body.mapping.find((m) => m.index === index)?.field ?? null;
      return { index, header, field: forbidden.has(index) ? null : field };
    });
    for (const m of body.mapping) {
      if (m.index >= sheet.header.length)
        errors.push({ path: "mapping", message: "Cột không tồn tại trong tệp" });
      if (m.field && forbidden.has(m.index))
        errors.push({
          path: "mapping",
          message: "Cột chẩn đoán/hồ sơ khám không thể nhập; cột này sẽ bị bỏ qua",
        });
    }
    for (const msg of checkMapping(columns, sheet.header)) errors.push({ path: "mapping", message: msg });
    for (const c of columns) {
      if (!c.field || !isS2Field(c.field)) continue;
      if (!s2Allowed(ctx))
        errors.push({ path: "mapping", message: MESSAGES.not_permitted!(c.field as ImportField) });
      else if (!body.s2SourceCodes[c.field])
        errors.push({ path: "s2SourceCodes", message: `Chọn nguồn cho cột ${FIELD_LABEL_VI[c.field]}` });
    }
    if (errors.length) throw ValidationError(errors);
    const s2SourceCodes = Object.fromEntries(
      S2_FIELDS.filter((f) => columns.some((c) => c.field === f)).map((f) => [f, body.s2SourceCodes[f]]),
    );
    const prev = b.mapping as { hasExternalLinks?: boolean } | null;
    const mapping: BatchMapping & { hasExternalLinks?: boolean } = {
      columns,
      dateFormat: body.dateFormat,
      s2SourceCodes,
      ...(prev?.hasExternalLinks ? { hasExternalLinks: true } : {}),
    };
    let templateId = body.templateId ?? null;
    if (templateId) {
      const t = await trx
        .selectFrom("import_mapping_templates")
        .select("id")
        .where("id", "=", templateId)
        .executeTakeFirst();
      if (!t) throw ValidationError([{ path: "templateId", message: "Không tìm thấy mẫu ánh xạ" }]);
    }
    if (body.saveAsTemplate) {
      const exists = await trx
        .selectFrom("import_mapping_templates")
        .select("id")
        .where("name", "=", body.saveAsTemplate)
        .executeTakeFirst();
      if (exists) throw new AppError(409, "conflict", "Đã có mẫu ánh xạ trùng tên");
      templateId = newId();
      await trx
        .insertInto("import_mapping_templates")
        .values({
          id: templateId,
          organization_id: ctx.organizationId,
          name: body.saveAsTemplate,
          mapping: JSON.stringify({
            columns: columns.map((c) => ({ header: c.header, field: c.field })),
            dateFormat: body.dateFormat,
            s2SourceCodes,
          }),
          created_by: ctx.userId,
        })
        .execute();
    }
    const r = await trx
      .updateTable("import_batches")
      .set({
        mapping: JSON.stringify(mapping),
        mapping_template_id: templateId,
        mapping_confirmed_at: deps.clock.now(),
        status: "checking",
        version: sql`version + 1`,
      })
      .where("id", "=", id)
      .returning("version")
      .executeTakeFirstOrThrow();
    await recordAudit(trx, audit(ctx, meta, "import.mapping_confirmed", id, { status: "checking" }));
    return r.version;
  });
  await enqueue(deps, ctx, VALIDATE_JOB, { batchId: id, version }, `${VALIDATE_JOB}:${id}:${version}`);
  return { batchId: id, status: "checking" as const };
}

// ---------------------------------------------------------------------------------------------------------------
// Rows

const headerOf = (mapping: BatchMapping | null, column: number | null) =>
  column === null ? null : (mapping?.columns?.find((c) => c.index === column)?.header ?? null);

export async function listRows(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  q: { status?: string | undefined; cursor?: number | undefined; limit: number },
) {
  assertCan(ctx, "import.run");
  return inImportTx(deps.db, ctx, async (trx) => {
    const b = await requireBatch(trx, id);
    const mapping = b.mapping as BatchMapping | null;
    let query = trx
      .selectFrom("import_rows")
      .selectAll()
      .where("batch_id", "=", id)
      .where(sql<boolean>`not (issues @> '[{"code":"row_removed"}]'::jsonb)`)
      .orderBy("row_number")
      .limit(q.limit + 1);
    if (q.status) query = query.where("status", "=", q.status);
    if (q.cursor !== undefined) query = query.where("row_number", ">", q.cursor);
    const rows = await query.execute();
    const page = rows.slice(0, q.limit);
    return {
      items: page.map((r) => {
        const candidates = (r.duplicate_candidates as DuplicateRef[]) ?? [];
        return {
          rowNumber: r.row_number,
          status: r.status as never,
          cells: (r.raw as Record<string, string> | null) ?? null,
          issues: (
            (r.issues as {
              column: number | null;
              field?: ImportField;
              code: string;
              severity: "error" | "warning";
              messageVi: string;
            }[]) ?? []
          )
            .filter((i) => i.code !== "undo_manual")
            .map((i) => ({
              column: i.column,
              columnHeader: headerOf(mapping, i.column),
              ...(i.field ? { field: i.field } : {}),
              code: i.code,
              severity: i.severity,
              messageVi: i.messageVi,
            })),
          rejectedFields: ((r.rejected_fields as RejectedField[]) ?? []).map((f) => ({
            column: f.column,
            columnHeader: headerOf(mapping, f.column),
            field: f.field,
            reason: f.code,
            messageVi: MESSAGES[f.code]!(f.field),
          })),
          hasFormula: r.has_formula,
          duplicateCandidates: candidates.map(({ selected: _s, ...c }) => c),
          decision: (r.decision as never) ?? null,
          targetStudentId: candidates.find((c) => c.selected)?.studentId ?? null,
          result: (r.result as never) ?? null,
          appliedAt: iso(r.applied_at),
        };
      }),
      nextCursor: rows.length > q.limit ? String(page[page.length - 1]!.row_number) : null,
    };
  });
}

async function requireEditableRow(trx: Transaction<DB>, id: string, rowNumber: number) {
  const b = await requireBatch(trx, id);
  if (b.status !== "ready_for_review" || !(b.mapping as BatchMapping | null)?.columns)
    throw InvalidStateError();
  const row = await trx
    .selectFrom("import_rows")
    .selectAll()
    .where("batch_id", "=", id)
    .where("row_number", "=", rowNumber)
    .executeTakeFirst();
  if (!row || (row.issues as { code: string }[]).some((i) => i.code === "row_removed")) throw NotFoundError();
  return { b, row };
}

export async function editRow(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  rowNumber: number,
  values: Record<string, string>,
  meta: Meta,
) {
  assertCan(ctx, "import.run");
  await inImportTx(deps.db, ctx, async (trx) => {
    const { b, row } = await requireEditableRow(trx, id, rowNumber);
    const mapping = b.mapping as BatchMapping;
    const width = mapping.columns.length;
    const cells = { ...((row.raw as Record<string, string> | null) ?? {}) };
    for (const [k, v] of Object.entries(values)) {
      if (Number(k) >= width)
        throw ValidationError([{ path: `values.${k}`, message: "Cột không tồn tại trong tệp" }]);
      if (v.trim() === "") delete cells[k];
      else cells[k] = v;
    }
    await revalidateRow(
      { db: deps.db, storage: deps.files.storage, now: () => deps.clock.now() },
      trx,
      ctx,
      b,
      rowNumber,
      cells,
      row.has_formula,
    );
    await bumpVersion(trx, id);
    await recordAudit(trx, audit(ctx, meta, "import.row_edited", id, { rowNumber }));
  });
  return getRow(deps, ctx, id, rowNumber);
}

/** Any change to the preview invalidates a confirmation prepared on the previous version (optimistic lock). */
async function bumpVersion(trx: Transaction<DB>, id: string) {
  await trx
    .updateTable("import_batches")
    .set({ version: sql`version + 1` })
    .where("id", "=", id)
    .execute();
}

async function getRow(deps: Deps, ctx: TenantContext, id: string, rowNumber: number) {
  const page = await listRows(deps, ctx, id, { cursor: rowNumber - 1, limit: 1 });
  const r = page.items[0];
  if (!r || r.rowNumber !== rowNumber) throw NotFoundError();
  return r;
}

export async function decideRow(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  rowNumber: number,
  body: { decision: "skip" | "fill_empty" | "create_new"; targetStudentId?: string | undefined },
) {
  assertCan(ctx, "import.run");
  await inImportTx(deps.db, ctx, async (trx) => {
    const { row } = await requireEditableRow(trx, id, rowNumber);
    if (row.status !== "duplicate")
      throw ValidationError([{ path: "decision", message: "Chỉ chọn cách xử lý cho dòng có thể trùng" }]);
    const candidates = ((row.duplicate_candidates as DuplicateRef[]) ?? []).map(
      ({ selected: _s, ...c }) => c as DuplicateRef,
    );
    if (body.decision === "fill_empty") {
      const target = candidates.find(
        (c) => c.kind === "existing" && c.inScope && c.studentId && c.studentId === body.targetStudentId,
      );
      if (!target)
        throw ValidationError([
          {
            path: "targetStudentId",
            message: "Chọn hồ sơ đã có (trong phạm vi của bạn) để bổ sung trường trống",
          },
        ]);
      target.selected = true;
    }
    await trx
      .updateTable("import_rows")
      .set({ decision: body.decision, duplicate_candidates: JSON.stringify(candidates) })
      .where("id", "=", row.id)
      .execute();
    await bumpVersion(trx, id);
  });
  return getRow(deps, ctx, id, rowNumber);
}

// ---------------------------------------------------------------------------------------------------------------
// Confirm / cancel / undo

export async function confirmBatch(deps: Deps, ctx: TenantContext, id: string, version: number, meta: Meta) {
  assertCan(ctx, "import.run");
  await inImportTx(deps.db, ctx, async (trx) => {
    const b = await requireBatch(trx, id);
    if (b.status !== "ready_for_review" || !(b.mapping as BatchMapping | null)?.columns)
      throw InvalidStateError();
    if (b.version !== version)
      throw new AppError(409, "version_conflict", "Lô vừa thay đổi, vui lòng tải lại trước khi xác nhận");
    const rows = await trx
      .selectFrom("import_rows")
      .select(["normalized", "status", "decision"])
      .where("batch_id", "=", id)
      .where("applied_at", "is", null)
      .where("status", "in", ["valid", "warning", "duplicate"])
      .execute();
    const branches = new Set<string>();
    for (const r of rows) {
      if (r.status === "duplicate" && (r.decision ?? "skip") === "skip") continue;
      const n = r.normalized as StagedRow | null;
      if (n) branches.add(n.enrollment.branchId);
    }
    for (const branchId of branches) {
      // FR-063a: at most one running import per branch (PK on branch_id).
      const held = await trx
        .selectFrom("import_branch_locks")
        .select("batch_id")
        .where("branch_id", "=", branchId)
        .executeTakeFirst();
      if (held && held.batch_id !== id)
        throw new AppError(
          409,
          "branch_locked",
          "Chi nhánh đang có một lô nhập khác đang chạy. Vui lòng thử lại sau.",
        );
      if (!held)
        await trx
          .insertInto("import_branch_locks")
          .values({ branch_id: branchId, organization_id: ctx.organizationId, batch_id: id })
          .execute()
          .catch((e: { code?: string }) => {
            if (e.code === "23505")
              throw new AppError(
                409,
                "branch_locked",
                "Chi nhánh đang có một lô nhập khác đang chạy. Vui lòng thử lại sau.",
              );
            throw e;
          });
    }
    await trx
      .updateTable("import_batches")
      .set({
        status: "importing",
        confirmed_at: deps.clock.now(),
        failure_code: null,
        version: sql`version + 1`,
      })
      .where("id", "=", id)
      .execute();
    await recordAudit(
      trx,
      audit(ctx, meta, "import.confirmed", id, { status: "importing", rowCount: rows.length }),
    );
  });
  await enqueue(deps, ctx, APPLY_JOB, { batchId: id, chunk: 0 }, `${APPLY_JOB}:${id}:0`);
  return getBatch(deps, ctx, id);
}

export async function cancelBatch(deps: Deps, ctx: TenantContext, id: string, meta: Meta) {
  assertCan(ctx, "import.run");
  await inImportTx(deps.db, ctx, async (trx) => {
    const b = await requireBatch(trx, id);
    if (b.status === "importing") {
      // FR-063a: stops after the row being processed (checked between chunks); applied rows stay undoable.
      await trx
        .updateTable("import_batches")
        .set({ failure_code: CANCEL_REQUESTED })
        .where("id", "=", id)
        .execute();
      await recordAudit(
        trx,
        audit(ctx, meta, "import.cancelled", id, { status: "importing", stage: "running" }),
      );
      return;
    }
    if (b.status !== "checking" && b.status !== "ready_for_review" && b.status !== "failed")
      throw InvalidStateError();
    // Before importing: nothing was created; source file and staging values are removed now (FR-061, FR-063a).
    if (b.source_file_id) await deleteSourceFile(deps, trx, b.source_file_id);
    await trx
      .updateTable("import_rows")
      .set({ raw: null, normalized: null, filled_fields: null, duplicate_candidates: "[]" })
      .where("batch_id", "=", id)
      .execute();
    await trx
      .updateTable("import_batches")
      .set({
        status: "cancelled",
        source_file_id: null,
        mapping: null,
        purged_at: deps.clock.now(),
        version: sql`version + 1`,
      })
      .where("id", "=", id)
      .execute();
    await releaseLocks(trx, id);
    await recordAudit(trx, audit(ctx, meta, "import.cancelled", id, { status: "cancelled" }));
  });
  return getBatch(deps, ctx, id);
}

/**
 * Undo request (FR-063, FR-063b). The 48-hour window, the batch state, the role rule and "one request per batch" are
 * decided by `imports_undo_request` in the database with the DATABASE clock (migration 0036), whoever calls this
 * service; the undo job checks again when it starts and before it commits (pipeline.runUndo).
 */
export async function undoBatch(deps: Deps, ctx: TenantContext, id: string, meta: Meta) {
  await inImportTx(deps.db, ctx, async (trx) => {
    const b = await trx
      .selectFrom("import_batches")
      .select(["status", "created_by"])
      .where("id", "=", id)
      .executeTakeFirst();
    if (!b) throw NotFoundError();
    assertCan(ctx, "import.undo", { ownerUserId: b.created_by });
    await sql`select imports_undo_request(${id}::uuid)`.execute(trx);
    await recordAudit(trx, audit(ctx, meta, "import.undone", id, { status: "requested" }));
  });
  await enqueue(deps, ctx, UNDO_JOB, { batchId: id }, `${UNDO_JOB}:${id}`);
  return { batchId: id, status: "accepted" as const };
}

// ---------------------------------------------------------------------------------------------------------------
// Result report and error report

export async function batchResult(deps: Deps, ctx: TenantContext, id: string) {
  assertCan(ctx, "import.run");
  return inImportTx(deps.db, ctx, async (trx) => {
    const view = await batchView(trx, ctx, id);
    const b = await requireBatch(trx, id);
    const mapping = b.mapping as BatchMapping | null;
    const rows = await trx
      .selectFrom("import_rows")
      .select(["row_number", "rejected_fields", "result", "issues", "result_refs"])
      .where("batch_id", "=", id)
      .where((eb) =>
        eb.or([
          eb(sql`jsonb_array_length(rejected_fields)`, ">", 0),
          eb("result", "=", "failed"),
          eb(sql`issues @> '[{"code":"undo_manual"}]'::jsonb`, "=", true),
        ]),
      )
      .orderBy("row_number")
      .execute();
    const rejectedFields = rows.flatMap((r) =>
      ((r.rejected_fields as RejectedField[]) ?? []).map((f) => ({
        rowNumber: r.row_number,
        column: f.column,
        columnHeader: headerOf(mapping, f.column),
        field: f.field,
        reason: f.code,
      })),
    );
    const failedRows = rows
      .filter((r) => r.result === "failed")
      .map((r) => ({ rowNumber: r.row_number, messageVi: MESSAGES.row_failed!() }));
    const manualUndo = rows.flatMap((r) =>
      ((r.issues as { code: string; reasons?: string[] }[]) ?? [])
        .filter((i) => i.code === "undo_manual")
        .map((i) => ({
          rowNumber: r.row_number,
          studentId: (r.result_refs as { studentId?: string } | null)?.studentId ?? null,
          reasons: i.reasons ?? [],
        })),
    );
    const guidanceVi: string[] = [];
    if (rejectedFields.length)
      guidanceVi.push(
        `${rejectedFields.length} trường điểm mạnh/sở thích/nhu cầu hỗ trợ chưa được nhập vì trẻ chưa có đồng ý lưu hồ sơ giáo dục. Sau khi ghi nhận đồng ý, nhập lại cùng tệp và chọn “Bổ sung trường trống” cho các dòng trùng — hệ thống không tạo mục trùng.`,
      );
    if (view.counts.error || failedRows.length)
      guidanceVi.push("Tải báo cáo lỗi (trong 24 giờ), sửa các dòng lỗi trong tệp rồi nhập lại.");
    if (view.canUndo) guidanceVi.push("Bạn có thể hoàn tác cả lô trong 48 giờ sau khi nhập.");
    if (manualUndo.length)
      guidanceVi.push(
        "Một số hồ sơ do lô tạo ra chưa được gỡ tự động; danh sách bên dưới cần người quản lý xử lý theo hướng dẫn vận hành.",
      );
    return {
      batchId: id,
      status: view.status,
      counts: view.counts,
      rejectedFields,
      failedRows,
      manualUndo,
      undoDeadline: view.undoDeadline,
      guidanceVi,
    };
  });
}

/**
 * Error report (FR-058, FR-061): CSV with row, column, reason and the value of the erroneous cell only; formula
 * injection neutralized (001/FR-039). Fields rejected for lack of a processing basis appear with row/column/reason
 * code only, never a value (FQ-3). Generated on request (nothing stored) and offered for 24 hours after the last
 * validation.
 */
export async function errorReport(deps: Deps, ctx: TenantContext, id: string, meta: Meta): Promise<Buffer> {
  assertCan(ctx, "import.run");
  return inImportTx(deps.db, ctx, async (trx) => {
    const b = await trx
      .selectFrom("import_batches")
      .select(["mapping", "mapping_confirmed_at", "purged_at"])
      .where("id", "=", id)
      .executeTakeFirst();
    if (!b || !b.mapping_confirmed_at || b.purged_at) throw NotFoundError();
    if (deps.clock.now().getTime() - new Date(b.mapping_confirmed_at).getTime() > ERROR_REPORT_TTL_MS)
      throw NotFoundError();
    const mapping = b.mapping as BatchMapping;
    const rows = await trx
      .selectFrom("import_rows")
      .select(["row_number", "raw", "issues", "rejected_fields"])
      .where("batch_id", "=", id)
      .orderBy("row_number")
      .execute();
    const lines: string[][] = [["Dòng", "Cột", "Mã lý do", "Lý do", "Giá trị ô lỗi"]];
    for (const r of rows) {
      const raw = (r.raw as Record<string, string> | null) ?? {};
      for (const i of (r.issues as {
        column: number | null;
        field?: string;
        code: string;
        severity: string;
        messageVi: string;
      }[]) ?? []) {
        if (i.code === "row_removed" || i.code === "undo_manual") continue;
        if (i.severity !== "error" && i.code !== "formula") continue;
        const showValue = i.severity === "error" && i.column !== null && !(i.field && isS2Field(i.field));
        lines.push([
          String(r.row_number),
          headerOf(mapping, i.column) ?? "",
          i.code,
          i.messageVi,
          showValue ? (raw[String(i.column)] ?? "") : "",
        ]);
      }
      for (const f of (r.rejected_fields as RejectedField[]) ?? [])
        lines.push([
          String(r.row_number),
          headerOf(mapping, f.column) ?? "",
          f.code,
          MESSAGES[f.code]!(f.field),
          "",
        ]);
    }
    await recordAudit(
      trx,
      audit(ctx, meta, "import.error_report_downloaded", id, { rowCount: lines.length - 1 }),
    );
    const cell = (v: string) => {
      const n = neutralize(v);
      return /[",\r\n]/.test(n) ? `"${n.replace(/"/g, '""')}"` : n;
    };
    const body = lines.map((l) => l.map(cell).join(",")).join("\r\n") + "\r\n";
    return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(body, "utf8")]);
  });
}

export { refreshCounts, cellsOf };
