import { type Kysely, type Transaction, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit } from "../../audit/index.ts";
import { can, type TenantContext } from "../../authz/index.ts";
import {
  checkProcessing,
  ConsentWithdrawnDuringJobError,
  openConsentCheckpoint,
} from "../../consent/index.ts";
import { type FileStorage, notifyUser, readFileContentTx } from "../../platform/index.ts";
import {
  importApi,
  type FilledFields,
  type ImportProfileItem,
  type ImportResultRefs,
  normalizeEmail,
  normalizePhoneVN,
  normalizeVietnameseName,
} from "../../students/index.ts";
import { type BatchMapping, isS2Field, S2_KIND, type S2Field, type S2SourceCode } from "../domain/fields.ts";
import {
  branchLookup,
  type BranchRef,
  issue,
  type NormalizedRow,
  type RowIssue,
  type S2Value,
  validateRow,
} from "../domain/validate.ts";
import { type ImportFormat, ReadError, type SheetData, spreadsheetReader } from "../infra/xlsx-reader.ts";

/**
 * Import pipeline (T130–T132): the work of the `imports.*` jobs, each inside the job's tenant transaction with the
 * importer's signed active role (RLS everywhere, never bypassed).
 *
 * FQ-3 (S2 = strengths / interests / support needs): at VALIDATE, an S2 value is kept in staging only when the row
 * matches exactly one in-scope child whose M1 is granted NOW; otherwise the value is dropped BEFORE the row is
 * written and only `{column, field, code}` is stored in `rejected_fields`. At APPLY, M1 is re-checked right before
 * writing (openConsentCheckpoint, FR-017b); a refusal ends as `consent_withdrawn`, again without the value.
 * A newly created child never receives S2 (it cannot have M1 yet).
 */
export const CHUNK_SIZE = 100;
const ROW_REMOVED = "row_removed";

export type StagedRow = NormalizedRow & {
  profile?: {
    field: S2Field;
    column: number;
    kind: ImportProfileItem["kind"];
    content: string;
    sourceCode: string;
  }[];
};

export interface RejectedField {
  column: number;
  field: S2Field;
  code: "consent_missing" | "consent_withdrawn";
}

export interface DuplicateRef {
  kind: "existing" | "in_file";
  studentId?: string;
  studentCode?: string;
  branchName?: string;
  inScope: boolean;
  rowNumber?: number;
  /** Target chosen by the person for "fill empty fields" (FR-059). */
  selected?: boolean;
}

export interface BatchRow {
  id: string;
  organization_id: string;
  created_by: string;
  source_file_id: string | null;
  file_format: string;
  csv_encoding: string | null;
  csv_delimiter: string | null;
  sheet_name: string | null;
  status: string;
  mapping: unknown;
  failure_code: string | null;
  version: number;
  row_count: number;
  purged_at: Date | null;
  mapping_confirmed_at: Date | null;
}

export interface PipelineDeps {
  db: Kysely<DB>;
  storage: FileStorage;
  now: () => Date;
}

export const todayOf = (d: Date) => d.toISOString().slice(0, 10);
const meta = (requestId: string) => ({ ip: "0.0.0.0", requestId });

export async function loadBatch(trx: Transaction<DB>, id: string): Promise<BatchRow | undefined> {
  return (await trx
    .selectFrom("import_batches")
    .select([
      "id",
      "organization_id",
      "created_by",
      "source_file_id",
      "file_format",
      "csv_encoding",
      "csv_delimiter",
      "sheet_name",
      "status",
      "mapping",
      "failure_code",
      "version",
      "row_count",
      "purged_at",
      "mapping_confirmed_at",
    ])
    .where("id", "=", id)
    .executeTakeFirst()) as BatchRow | undefined;
}

/** Source bytes; refuses anything that is not scanned clean (FR-051a) through the platform read gate. */
export async function readSource(
  trx: Transaction<DB>,
  storage: FileStorage,
  batch: BatchRow,
): Promise<Buffer> {
  if (!batch.source_file_id) throw new ReadError("unreadable");
  const { content } = await readFileContentTx(trx, storage, batch.source_file_id);
  const parts: Buffer[] = [];
  for await (const c of content) parts.push(Buffer.isBuffer(c) ? c : Buffer.from(c as Uint8Array));
  return Buffer.concat(parts);
}

export async function readBatchSheet(
  trx: Transaction<DB>,
  storage: FileStorage,
  batch: BatchRow,
  override: { sheetName?: string; csvEncoding?: string; csvDelimiter?: string } = {},
) {
  const buf = await readSource(trx, storage, batch);
  return spreadsheetReader.readSheet(buf, batch.file_format as ImportFormat, {
    sheetName: override.sheetName ?? batch.sheet_name,
    csvEncoding: (override.csvEncoding ?? batch.csv_encoding) as never,
    csvDelimiter: (override.csvDelimiter ?? batch.csv_delimiter) as never,
  });
}

export async function loadBranches(
  trx: Transaction<DB>,
  ctx: TenantContext,
): Promise<Map<string, BranchRef>> {
  const rows = await trx.selectFrom("branches").select(["id", "code", "name", "status"]).execute();
  return branchLookup(
    rows.map((b) => ({
      code: b.code,
      name: b.name,
      ref: {
        id: b.id,
        active: b.status === "active",
        inScope: can(ctx, "import.run", { branchId: b.id }).allowed,
      },
    })),
  );
}

const lookups = (branches: Map<string, BranchRef>, today: string) => ({
  branches,
  today,
  normalizePhone: normalizePhoneVN,
  normalizeEmail,
  normalizeName: normalizeVietnameseName,
});

export const dupKey = (n: Pick<NormalizedRow, "student">) =>
  `${normalizeVietnameseName(n.student.fullName)}|${n.student.dateOfBirth}`;

interface Evaluated {
  status: "valid" | "warning" | "error" | "duplicate";
  raw: Record<string, string>;
  normalized: StagedRow | null;
  issues: RowIssue[];
  rejected: RejectedField[];
  duplicates: DuplicateRef[];
}

/**
 * Validates one row and applies the database-dependent rules: duplicates (existing children FR-005, other rows of
 * the file, guardians by phone — FR-059) and the S2 consent decision (FQ-3). `firstRowOfKey` holds the first row
 * number per child key in the file.
 */
async function evaluateRow(
  trx: Transaction<DB>,
  db: Kysely<DB>,
  ctx: TenantContext,
  mapping: BatchMapping,
  cells: Record<string, string>,
  rowNumber: number,
  hasFormula: boolean,
  env: { branches: Map<string, BranchRef>; today: string; firstRowOfKey: Map<string, number> },
): Promise<Evaluated> {
  const v = validateRow(cells, mapping, lookups(env.branches, env.today), { hasFormula });
  const issues = [...v.issues];
  const duplicates: DuplicateRef[] = [];
  if (v.normalized) {
    const key = dupKey(v.normalized);
    const first = env.firstRowOfKey.get(key);
    if (first === undefined) env.firstRowOfKey.set(key, rowNumber);
    else if (first !== rowNumber) duplicates.push({ kind: "in_file", inScope: true, rowNumber: first });
    const existing = await importApi.findDuplicates(trx, {
      fullName: v.normalized.student.fullName,
      dateOfBirth: v.normalized.student.dateOfBirth,
      guardianPhone: v.normalized.guardian?.phone,
    });
    for (const c of existing)
      duplicates.push({
        kind: "existing",
        ...(c.studentId ? { studentId: c.studentId } : {}),
        studentCode: c.studentCode,
        branchName: c.branchName,
        inScope: c.inScope,
      });
    if (existing.some((c) => !c.inScope)) issues.push(issue("duplicate_out_of_scope", "warning", null));
    if (v.normalized.guardian && (await importApi.guardianExistsOutOfScope(trx, v.normalized.guardian.phone)))
      issues.push(issue("guardian_exists_out_of_scope", "warning", null, "guardian.phone"));
  }

  // FQ-3: keep S2 only for exactly one in-scope existing child with M1 granted now.
  const rejected: RejectedField[] = [];
  let kept: S2Value[] = [];
  if (v.s2.length) {
    const targets = duplicates.filter((d) => d.kind === "existing" && d.inScope && d.studentId);
    let reason: RejectedField["code"] | null = "consent_missing";
    if (v.normalized && targets.length === 1 && !duplicates.some((d) => d.kind === "in_file")) {
      const g = await checkProcessing(db, ctx, targets[0]!.studentId!, "M1_EDUCATION_RECORD");
      reason = g.allowed ? null : g.reason === "consent_withdrawn" ? "consent_withdrawn" : "consent_missing";
    }
    if (reason) for (const s of v.s2) rejected.push({ column: s.column, field: s.field, code: reason });
    else kept = v.s2;
  }
  const raw: Record<string, string> = {};
  const rejectedCols = new Set(rejected.map((r) => String(r.column)));
  for (const [k, val] of Object.entries(cells)) if (!rejectedCols.has(k) && val !== "") raw[k] = val;

  const normalized: StagedRow | null = v.normalized
    ? {
        ...v.normalized,
        ...(kept.length
          ? {
              profile: kept.map((s) => ({
                field: s.field,
                column: s.column,
                kind: S2_KIND[s.field],
                content: s.content,
                sourceCode: mapping.s2SourceCodes[s.field] as S2SourceCode,
              })),
            }
          : {}),
      }
    : null;
  const hasError = issues.some((i) => i.severity === "error");
  if (duplicates.some((d) => d.kind === "existing" && d.inScope))
    issues.push(issue("duplicate_existing", "warning", null));
  else if (duplicates.some((d) => d.kind === "in_file"))
    issues.push(issue("duplicate_in_file", "warning", null));
  const status: Evaluated["status"] = hasError
    ? "error"
    : duplicates.length
      ? "duplicate"
      : issues.length || rejected.length
        ? "warning"
        : "valid";
  return { status, raw, normalized: hasError ? null : normalized, issues, rejected, duplicates };
}

const rowValues = (orgId: string, batchId: string, rowNumber: number, e: Evaluated) => ({
  raw: JSON.stringify(e.raw),
  normalized: e.normalized ? JSON.stringify(e.normalized) : null,
  status: e.status,
  issues: JSON.stringify(e.issues),
  rejected_fields: JSON.stringify(e.rejected),
  duplicate_candidates: JSON.stringify(e.duplicates),
  decision: e.status === "duplicate" ? "skip" : null,
  organization_id: orgId,
  batch_id: batchId,
  row_number: rowNumber,
});

export const cellsOf = (cells: readonly string[]) =>
  Object.fromEntries(cells.map((c, i) => [String(i), c]).filter(([, c]) => c !== "")) as Record<
    string,
    string
  >;

/** imports.validate: writes every staging row (S2 already filtered), duplicates, counts → ready_for_review. */
export async function runValidate(
  deps: PipelineDeps,
  trx: Transaction<DB>,
  ctx: TenantContext,
  batch: BatchRow,
): Promise<void> {
  const mapping = batch.mapping as BatchMapping;
  let sheet: SheetData;
  try {
    sheet = await readBatchSheet(trx, deps.storage, batch);
  } catch (e) {
    await failBatch(trx, batch.id, e instanceof ReadError ? e.code : "unreadable");
    return;
  }
  const env = {
    branches: await loadBranches(trx, ctx),
    today: todayOf(deps.now()),
    firstRowOfKey: new Map(),
  };
  const seen: number[] = [];
  for (const r of sheet.rows) {
    const e = await evaluateRow(trx, deps.db, ctx, mapping, cellsOf(r.cells), r.rowNumber, r.hasFormula, env);
    const values = rowValues(ctx.organizationId, batch.id, r.rowNumber, e);
    await trx
      .insertInto("import_rows")
      .values({ id: newId(), ...values, has_formula: r.hasFormula })
      .onConflict((oc) =>
        oc.columns(["batch_id", "row_number"]).doUpdateSet({
          ...values,
          has_formula: r.hasFormula,
          applied_at: null,
          result: null,
          result_refs: null,
          filled_fields: null,
        }),
      )
      .execute();
    seen.push(r.rowNumber);
  }
  // Rows of a previous version of the file that no longer exist (no DELETE grant on staging).
  let stale = trx
    .updateTable("import_rows")
    .set({
      raw: null,
      normalized: null,
      status: "error",
      decision: null,
      issues: JSON.stringify([{ column: null, code: ROW_REMOVED, severity: "warning", messageVi: "" }]),
      rejected_fields: "[]",
      duplicate_candidates: "[]",
      result: "skipped",
      applied_at: deps.now(),
    })
    .where("batch_id", "=", batch.id);
  if (seen.length) stale = stale.where("row_number", "not in", seen);
  await stale.execute();
  await trx
    .updateTable("import_batches")
    .set({ status: "ready_for_review", row_count: sheet.rows.length, version: sql`version + 1` })
    .where("id", "=", batch.id)
    .execute();
  await refreshCounts(trx, batch.id);
}

/** Re-checks one edited row (FR-063a) against the other rows of the file and the database. */
export async function revalidateRow(
  deps: PipelineDeps,
  trx: Transaction<DB>,
  ctx: TenantContext,
  batch: BatchRow,
  rowNumber: number,
  cells: Record<string, string>,
  hasFormula: boolean,
): Promise<void> {
  const mapping = batch.mapping as BatchMapping;
  const others = await trx
    .selectFrom("import_rows")
    .select(["row_number", "normalized"])
    .where("batch_id", "=", batch.id)
    .where("row_number", "<", rowNumber)
    .where("normalized", "is not", null)
    .orderBy("row_number")
    .execute();
  const firstRowOfKey = new Map<string, number>();
  for (const o of others) {
    const k = dupKey(o.normalized as StagedRow);
    if (!firstRowOfKey.has(k)) firstRowOfKey.set(k, o.row_number);
  }
  const env = { branches: await loadBranches(trx, ctx), today: todayOf(deps.now()), firstRowOfKey };
  const e = await evaluateRow(trx, deps.db, ctx, mapping, cells, rowNumber, hasFormula, env);
  const {
    organization_id: _o,
    batch_id: _b,
    row_number: _r,
    ...values
  } = rowValues(ctx.organizationId, batch.id, rowNumber, e);
  await trx
    .updateTable("import_rows")
    .set({ ...values, edited_by: ctx.userId, edited_at: deps.now() })
    .where("batch_id", "=", batch.id)
    .where("row_number", "=", rowNumber)
    .execute();
  await refreshCounts(trx, batch.id);
}

export interface Counts {
  valid: number;
  warning: number;
  error: number;
  duplicate: number;
  created: number;
  filled: number;
  skipped: number;
  failed: number;
  rejectedFields: number;
}

export async function refreshCounts(trx: Transaction<DB>, batchId: string): Promise<Counts> {
  const r = await sql<Record<keyof Counts, string>>`
    select
      count(*) filter (where status = 'valid') as valid,
      count(*) filter (where status = 'warning') as warning,
      count(*) filter (where status = 'error') as error,
      count(*) filter (where status = 'duplicate') as duplicate,
      count(*) filter (where result = 'created') as created,
      count(*) filter (where result = 'filled') as filled,
      count(*) filter (where result = 'skipped') as skipped,
      count(*) filter (where result = 'failed') as failed,
      coalesce(sum(jsonb_array_length(rejected_fields)), 0) as "rejectedFields"
    from import_rows
    where batch_id = ${batchId} and not (issues @> ${JSON.stringify([{ code: ROW_REMOVED }])}::jsonb)`.execute(
    trx,
  );
  const row = r.rows[0]!;
  const counts = Object.fromEntries(Object.entries(row).map(([k, v]) => [k, Number(v)])) as unknown as Counts;
  await trx
    .updateTable("import_batches")
    .set({ counts: JSON.stringify(counts) })
    .where("id", "=", batchId)
    .execute();
  return counts;
}

export async function failBatch(trx: Transaction<DB>, batchId: string, code: string): Promise<void> {
  await trx
    .updateTable("import_batches")
    .set({
      status: "failed",
      failure_code: code.replace(/[^a-z_]/g, "_").slice(0, 50),
      version: sql`version + 1`,
    })
    .where("id", "=", batchId)
    .execute();
  await releaseLocks(trx, batchId);
}

export async function releaseLocks(trx: Transaction<DB>, batchId: string): Promise<void> {
  await trx.deleteFrom("import_branch_locks").where("batch_id", "=", batchId).execute();
}

// ---------------------------------------------------------------------------------------------------------------
// Apply (FR-060): chunks of 100 rows, one job (= one transaction) per chunk; a row is either fully applied with its
// `applied_at`, or rolled back to its savepoint and marked `failed`. A retry only processes rows without
// `applied_at`, and `students.import_row_id` (UNIQUE) makes a re-created child impossible.

interface ApplyRow {
  id: string;
  row_number: number;
  status: string;
  decision: string | null;
  normalized: unknown;
  rejected_fields: unknown;
  duplicate_candidates: unknown;
  issues: unknown;
  raw: unknown;
}

export const CANCEL_REQUESTED = "cancel_requested";

/** Processes the next chunk; returns true when rows remain (the job enqueues the next chunk). */
export async function runApplyChunk(
  deps: PipelineDeps,
  trx: Transaction<DB>,
  ctx: TenantContext,
  batch: BatchRow,
  requestId: string,
): Promise<boolean> {
  if (batch.failure_code === CANCEL_REQUESTED) {
    await finishApply(deps, trx, ctx, batch, true);
    return false;
  }
  const rows = (await trx
    .selectFrom("import_rows")
    .select([
      "id",
      "row_number",
      "status",
      "decision",
      "normalized",
      "rejected_fields",
      "duplicate_candidates",
      "issues",
      "raw",
    ])
    .where("batch_id", "=", batch.id)
    .where("applied_at", "is", null)
    .where("status", "in", ["valid", "warning", "duplicate"])
    .orderBy("row_number")
    .limit(CHUNK_SIZE)
    .execute()) as ApplyRow[];
  const today = todayOf(deps.now());
  const m1 = await m1Checkpoint(deps, ctx, rows);
  for (const row of rows) {
    await sql`savepoint import_row`.execute(trx);
    try {
      await applyRow(deps, trx, ctx, batch.id, row, today, requestId, m1);
      await sql`release savepoint import_row`.execute(trx);
    } catch (e) {
      await sql`rollback to savepoint import_row`.execute(trx);
      const issues = [...((row.issues as RowIssue[]) ?? []), issue("row_failed", "error", null)];
      void e; // never logged: the error may carry row values
      await trx
        .updateTable("import_rows")
        .set({ result: "failed", applied_at: deps.now(), issues: JSON.stringify(issues) })
        .where("id", "=", row.id)
        .execute();
    }
  }
  const remaining = await trx
    .selectFrom("import_rows")
    .select("id")
    .where("batch_id", "=", batch.id)
    .where("applied_at", "is", null)
    .where("status", "in", ["valid", "warning", "duplicate"])
    .executeTakeFirst();
  if (remaining) {
    await refreshCounts(trx, batch.id);
    return true;
  }
  await finishApply(deps, trx, ctx, batch, false);
  return false;
}

/**
 * FR-017b / FQ-3: fresh M1 read for every child that will receive S2 values in this chunk, taken right before the
 * chunk writes anything. It runs BEFORE the chunk transaction takes the audit-chain lock: the gate opens its own
 * transaction and records `consent.gate.denied`, which would otherwise wait on this job's lock (plan note).
 * No cache: each chunk (≤ 100 rows, one transaction) reads again.
 */
async function m1Checkpoint(
  deps: PipelineDeps,
  ctx: TenantContext,
  rows: ApplyRow[],
): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>();
  for (const row of rows) {
    const n = row.normalized as StagedRow | null;
    if (row.status !== "duplicate" || row.decision !== "fill_empty" || !n?.profile?.length) continue;
    const studentId = fillTarget(row);
    if (!studentId || out.has(studentId)) continue;
    try {
      const cp = await openConsentCheckpoint(deps.db, ctx, studentId, ["M1_EDUCATION_RECORD"]);
      await cp.assertStillAllowed();
      out.set(studentId, true);
    } catch (e) {
      if (!(e instanceof ConsentWithdrawnDuringJobError)) throw e;
      out.set(studentId, false);
    }
  }
  return out;
}

const fillTarget = (row: ApplyRow) =>
  (row.duplicate_candidates as DuplicateRef[]).find(
    (d) => d.kind === "existing" && d.inScope && d.selected && d.studentId,
  )?.studentId;

async function applyRow(
  deps: PipelineDeps,
  trx: Transaction<DB>,
  ctx: TenantContext,
  batchId: string,
  row: ApplyRow,
  today: string,
  requestId: string,
  m1: Map<string, boolean>,
): Promise<void> {
  const n = row.normalized as StagedRow | null;
  const rejected = [...((row.rejected_fields as RejectedField[]) ?? [])];
  const ref = { batchId, rowId: row.id, today };
  const m = meta(requestId);
  const decision = row.status === "duplicate" ? (row.decision ?? "skip") : "create_new";
  let result: "created" | "filled" | "skipped" = "skipped";
  let refs: ImportResultRefs | null = null;
  let filled: FilledFields | null = null;
  const dropProfile = (code: RejectedField["code"]) => {
    for (const p of n?.profile ?? []) rejected.push({ column: p.column, field: p.field, code });
  };
  if (!n || decision === "skip") {
    // Nothing to write: the row stays "skipped".
  } else if (decision === "create_new") {
    // A child created now has no M1: its S2 values are rejected (FQ-3).
    dropProfile("consent_missing");
    refs = await importApi.createFromImport(
      trx,
      ctx,
      { ...n.student, ...n.enrollment, guardian: n.guardian },
      ref,
      m,
    );
    result = "created";
  } else {
    const studentId = fillTarget(row);
    if (!studentId) throw new Error("fill_target_missing");
    let items: ImportProfileItem[] = [];
    if (n.profile?.length) {
      if (m1.get(studentId) === true)
        items = n.profile.map((p) => ({ kind: p.kind, content: p.content, sourceCode: p.sourceCode }));
      else dropProfile("consent_withdrawn");
    }
    const out = await importApi.fillEmptyFromImport(
      trx,
      ctx,
      studentId,
      {
        gender: n.student.gender,
        preferredName: n.student.preferredName,
        homeLanguage: n.student.homeLanguage,
        guardian: n.guardian,
      },
      items,
      ref,
      m,
    );
    refs = out.refs;
    filled = out.filled;
    result = "filled";
  }
  // Rejected S2 values leave staging entirely (raw + normalized), only {column, field, code} stays.
  const rejectedCols = new Set(rejected.map((r) => String(r.column)));
  const raw = Object.fromEntries(
    Object.entries((row.raw as Record<string, string>) ?? {}).filter(([k]) => !rejectedCols.has(k)),
  );
  const normalized = n ? { ...n, ...(rejected.length && n.profile ? { profile: [] } : {}) } : null;
  await trx
    .updateTable("import_rows")
    .set({
      applied_at: deps.now(),
      result,
      result_refs: refs ? JSON.stringify(refs) : null,
      filled_fields: filled ? JSON.stringify(filled) : null,
      rejected_fields: JSON.stringify(rejected),
      raw: JSON.stringify(raw),
      normalized: normalized ? JSON.stringify(normalized) : null,
    })
    .where("id", "=", row.id)
    .execute();
}

async function finishApply(
  deps: PipelineDeps,
  trx: Transaction<DB>,
  ctx: TenantContext,
  batch: BatchRow,
  cancelled: boolean,
): Promise<void> {
  const c = await refreshCounts(trx, batch.id);
  const done = c.created + c.filled;
  const status = cancelled
    ? done > 0
      ? "partially_completed"
      : "cancelled"
    : c.failed > 0 || c.error > 0
      ? done > 0 || c.skipped > 0
        ? "partially_completed"
        : "failed"
      : "completed";
  await trx
    .updateTable("import_batches")
    .set({
      status,
      // Database clock: undo_deadline = completed_at + 48 h is checked in the database (FR-063b, FR-086a).
      completed_at: sql<Date>`now()`,
      failure_code: cancelled ? "cancelled_by_user" : null,
      version: sql`version + 1`,
    })
    .where("id", "=", batch.id)
    .execute();
  await releaseLocks(trx, batch.id);
  await recordAudit(trx, {
    organizationId: ctx.organizationId,
    actorType: "user",
    actorUserId: ctx.userId,
    action: "import.completed",
    targetType: "import_batch",
    targetId: batch.id,
    outcome: "success",
    after: { status, rowCount: batch.row_count, validRows: done, errorRows: c.error + c.failed },
  });
  await notifyUser(trx, ctx, {
    userId: batch.created_by,
    kind: "import.finished",
    refType: "import_batch",
    refId: batch.id,
  }).catch(() => undefined);
}

// ---------------------------------------------------------------------------------------------------------------
// Undo (FR-063, FR-063b)

/**
 * Undo job body. Database clock only: `imports_undo_begin` locks the batch and refuses a run that starts after the
 * deadline (late worker, queue backlog); the work runs under a savepoint; `imports_undo_finish` marks the batch undone
 * only if the deadline has not passed by the database wall clock at that moment — otherwise the savepoint is rolled
 * back (nothing undone) and the refusal is audited. Children with data added after the import are kept and listed.
 * Returns "undone", "expired" or "skipped" (not allowed / not in an undoable state).
 */
export async function runUndo(
  deps: PipelineDeps,
  trx: Transaction<DB>,
  ctx: TenantContext,
  batch: BatchRow,
  requestId: string,
): Promise<"undone" | "expired" | "skipped"> {
  const begin = await sql<{ ok: boolean }>`select imports_undo_begin(${batch.id}::uuid) as ok`.execute(trx);
  if (!begin.rows[0]?.ok) {
    const b = await trx
      .selectFrom("import_batches")
      .select(["status", "undone_at", sql<boolean>`undo_deadline < now()`.as("expired")])
      .where("id", "=", batch.id)
      .executeTakeFirst();
    if (b?.expired && b.undone_at === null && ["completed", "partially_completed"].includes(b.status)) {
      await refuseExpiredUndo(trx, ctx, batch, batch.row_count);
      return "expired";
    }
    return "skipped";
  }
  await sql`savepoint import_undo`.execute(trx);
  const rows = await trx
    .selectFrom("import_rows")
    .select(["id", "row_number", "result", "result_refs", "filled_fields", "issues"])
    .where("batch_id", "=", batch.id)
    .where("result", "in", ["created", "filled"])
    .execute();
  const outcome = await importApi.undoImported(
    trx,
    ctx,
    rows.map((r) => ({
      rowId: r.id,
      result: r.result as "created" | "filled",
      refs: r.result_refs as ImportResultRefs,
      filled: r.filled_fields as FilledFields | null,
    })),
    meta(requestId),
    batch.id,
  );
  for (const m of outcome.manual) {
    const r = rows.find((x) => x.id === m.rowId)!;
    const issues = [
      ...((r.issues as RowIssue[]) ?? []),
      { column: null, code: "undo_manual", severity: "warning", messageVi: "", reasons: m.reasons },
    ];
    await trx
      .updateTable("import_rows")
      .set({ issues: JSON.stringify(issues) })
      .where("id", "=", m.rowId)
      .execute();
  }
  for (const id of [...outcome.reverted, ...outcome.removed])
    await trx
      .updateTable("import_rows")
      .set({
        filled_fields: null,
        result_refs: sql`coalesce(result_refs, '{}'::jsonb) || '{"undone": true}'::jsonb`,
      })
      .where("id", "=", id)
      .execute();
  const finish = await sql<{ ok: boolean }>`select imports_undo_finish(${batch.id}::uuid) as ok`.execute(trx);
  if (!finish.rows[0]?.ok) {
    // The deadline passed while the job was running: nothing of this run is kept.
    await sql`rollback to savepoint import_undo`.execute(trx);
    await refuseExpiredUndo(trx, ctx, batch, rows.length);
    return "expired";
  }
  await sql`release savepoint import_undo`.execute(trx);
  await recordAudit(trx, {
    organizationId: ctx.organizationId,
    actorType: "user",
    actorUserId: ctx.userId,
    action: "import.undone",
    targetType: "import_batch",
    targetId: batch.id,
    outcome: "success",
    after: { status: "undone", rowCount: rows.length, count: outcome.removed.length },
  });
  return "undone";
}

/** The request is released (the batch stays imported) and the refusal is audited with the reason `undo_expired`. */
async function refuseExpiredUndo(
  trx: Transaction<DB>,
  ctx: TenantContext,
  batch: BatchRow,
  rowCount: number,
) {
  await trx
    .updateTable("import_batches")
    .set({ undo_requested_at: null, undo_requested_by: null })
    .where("id", "=", batch.id)
    .execute();
  await recordAudit(trx, {
    organizationId: ctx.organizationId,
    actorType: "user",
    actorUserId: ctx.userId,
    action: "import.undone",
    targetType: "import_batch",
    targetId: batch.id,
    outcome: "failure",
    reason: "undo_expired",
    after: { status: "expired", rowCount },
  });
}

export { isS2Field };
