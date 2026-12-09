import type { OrgRole } from "@sea/contracts";
import { sql, type Transaction } from "kysely";
import { z } from "zod";
import { withDbContext } from "../../../db/context.ts";
import type { DB } from "../../../db/types.ts";
import { ForbiddenError, NotFoundError, ValidationError } from "../../../shared/errors.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit, recordAuditDetached } from "../../audit/index.ts";
import { can, type Action, type Scope, type TenantContext } from "../../authz/index.ts";
import { registerFilePurpose } from "../files/purposes.ts";
import { DOWNLOAD_LINK_TTL_MS, signDownload, type FileStorage } from "../files/storage.ts";
import { enqueueTenantJob, registerJob } from "../jobs/jobs.ts";
import { bundleExporterAction, getBundleExporter } from "./bundle-registry.ts";
import { registerExportCleanupJob } from "./cleanup.ts";
import { toCsv, toXlsx, type Sheet } from "./format.ts";
import {
  assertExportStillAllowed,
  buildScopeStamp,
  ExportScopeChangedError,
  parseStamp,
  type ExportRowForCheck,
  type ExportStage,
  type ExportSubject,
  type SubjectsCheck,
} from "./scope.ts";

/**
 * Administrative data export (T084, T085, FR-039, FR-031). Features register exporters; each export runs in a
 * tenant job as the requester, re-checking that the requester still holds the role. Files are kept 24 h and
 * only the requester can download them, through a signed link valid 5 minutes.
 */
export interface ExportOptions {
  /** Only for exporters with `branchFilter` (002 student lists, POST /exports `branchId?`). */
  branchId?: string;
}
export interface Exporter {
  key: string;
  action: Action;
  /** True when the exporter narrows to `options.branchId` (002 student lists). 001 exporters omit it. */
  branchFilter?: boolean;
  build(trx: Transaction<DB>, ctx: TenantContext, options: ExportOptions): Promise<Sheet[]>;
  /**
   * 002 T193 (FR-065a): exporters whose content depends on per-child access record the children in the file with the
   * levels used (`stamp`, called by the job in the build transaction) and re-check them at every later stage
   * (`covered`). 001 exporters omit it: their stamp is the role + scope only.
   */
  subjects?: {
    stamp(trx: Transaction<DB>, ctx: TenantContext, options: ExportOptions): Promise<ExportSubject[]>;
    covered: SubjectsCheck;
  };
}
const exporters = new Map<string, Exporter>();
export function registerExporter(e: Exporter) {
  exporters.set(e.key, e);
}
export const EXPORT_TTL_MS = 24 * 3600 * 1000;

type Deps = Pick<ServiceDeps, "db" | "clock" | "jobs">;
type Meta = { ip: string; requestId: string };

/** Action guarding an export key: single-file exporters and ZIP bundle exporters (002 T032). */
function actionOf(key: string): Action | undefined {
  return exporters.get(key)?.action ?? bundleExporterAction(key);
}

export function assertExportAction(ctx: TenantContext, key: string): Action {
  const action = actionOf(key);
  if (!action) throw ValidationError([{ path: "exportKey", message: "Loại dữ liệu xuất không hợp lệ" }]);
  const d = can(ctx, action);
  if (!d.allowed)
    throw d.reason === "mfa_required" || d.reason === "recovery_setup_required"
      ? ForbiddenError(d.reason)
      : NotFoundError();
  return action;
}

function assertExport(ctx: TenantContext, key: string): Exporter {
  const e = exporters.get(key);
  if (!e) throw ValidationError([{ path: "exportKey", message: "Loại dữ liệu xuất không hợp lệ" }]);
  assertExportAction(ctx, key);
  return e;
}

type CheckRow = ExportRowForCheck & { student_id: string | null; student_levels: string[] | null };

/**
 * Hooks of the shared check for one export row: the exporter's action, and the per-child re-check — list exporters
 * (`subjects.covered`) or a single-child bundle (`canDownload` against THAT child, 002 T155, with the child named by
 * the row and by the stamp).
 */
function hooksFor(e: CheckRow): { action: Action | undefined; subjects?: SubjectsCheck } {
  const action = actionOf(e.export_key);
  const list = exporters.get(e.export_key)?.subjects?.covered;
  if (list) return { action, subjects: list };
  const b = getBundleExporter(e.export_key);
  const canDownload = b?.canDownload;
  if (!canDownload) return { action };
  return {
    action,
    subjects: async (trx, ctx, stamp) => {
      const named = stamp.subjects?.[0]?.id;
      if (named !== undefined && named !== e.student_id) return false;
      return canDownload(trx, ctx, { studentId: e.student_id, levels: e.student_levels });
    },
  };
}

/**
 * FR-065a: the one check of the 4 stages, run in a tenant transaction carrying the requester's active role. A refusal
 * is audited OUTSIDE that transaction (it rolls back) and rethrown as 409 export_scope_changed.
 */
export async function checkExportStage(
  db: Deps["db"],
  ctx: TenantContext,
  e: CheckRow,
  stage: ExportStage,
  meta: { ip?: string | undefined; requestId: string },
): Promise<void> {
  try {
    await withDbContext(
      db,
      { organizationId: ctx.organizationId, userId: ctx.userId, activeRole: ctx.activeRole },
      (trx) => assertExportStillAllowed(trx, ctx, e, stage, hooksFor(e), meta),
    );
  } catch (err) {
    if (err instanceof ExportScopeChangedError) await recordAuditDetached(db, err.auditEvent);
    throw err;
  }
}

/**
 * File purposes of exports (002 T030 registry; same rule as the 001 download.ts branch): only the requester, not
 * expired, and — stage "download" of FR-065a — the stamp still covered by the requester's current permission (else
 * ExportScopeChangedError, audited by checkFileAccess). Never scanned (generated).
 */
const exportFileRule = {
  maxBytes: 512 * 1024 * 1024,
  contentTypes: [
    "text/csv",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/zip",
  ],
  scan: false,
  auditDownload: true,
  async canRead(trx: Transaction<DB>, ctx: TenantContext, file: { id: string }, _at: { now: Date }) {
    const exp = await trx
      .selectFrom("data_exports")
      .select([
        "id",
        "requested_by",
        "expires_at",
        // FR-086a: expiry by the database clock (same source as the cleanup job platform_expired_export_files).
        sql<boolean>`coalesce(expires_at <= now(), false)`.as("expired_now"),
        "export_key",
        "student_id",
        "student_levels",
        "scope_stamp",
      ])
      .where("file_object_id", "=", file.id)
      .executeTakeFirst();
    if (!(exp && exp.requested_by === ctx.userId && exp.expires_at && !exp.expired_now)) return false;
    await assertExportStillAllowed(trx, ctx, exp, "download", hooksFor(exp), { requestId: ctx.requestId });
    return true;
  },
};
registerFilePurpose("data_export", exportFileRule);
registerFilePurpose("student_bundle_export", exportFileRule);

export async function requestExport(
  deps: Deps,
  ctx: TenantContext,
  input: { exportKey: string; format: "csv" | "xlsx"; branchId?: string | undefined },
  meta: Meta,
) {
  const exporter = assertExport(ctx, input.exportKey);
  const branchId = input.branchId;
  if (branchId !== undefined) {
    if (!exporter.branchFilter)
      throw ValidationError([{ path: "branchId", message: "Dữ liệu xuất này không lọc theo chi nhánh" }]);
    // The branch must be in the caller's scope (branch manager: their own) and exist in the organization.
    const d = can(ctx, exporter.action, { branchId });
    if (!d.allowed) throw NotFoundError();
  }
  const id = newId();
  // FR-065a stage "request": the scope stamp is taken from the permission checked just above.
  const stamp = buildScopeStamp(ctx, input.exportKey, exporter.action, { branchId });
  await withDbContext(deps.db, { organizationId: ctx.organizationId, userId: ctx.userId }, async (trx) => {
    if (branchId !== undefined) {
      const b = await trx.selectFrom("branches").select("id").where("id", "=", branchId).executeTakeFirst();
      if (!b) throw NotFoundError();
    }
    await trx
      .insertInto("data_exports")
      .values({
        id,
        organization_id: ctx.organizationId,
        requested_by: ctx.userId,
        export_key: input.exportKey,
        format: input.format,
        status: "queued",
        file_object_id: null,
        error_code: null,
        completed_at: null,
        expires_at: null,
        scope_stamp: JSON.stringify(stamp),
      })
      .execute();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "export.requested",
      outcome: "success",
      targetType: "export",
      targetId: id,
      reason: `${input.exportKey}:${input.format}${branchId ? ":branch" : ""}`,
      ...(branchId ? { branchId, after: { branchId } } : {}),
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
  });
  await enqueueTenantJob(
    deps.jobs.queue,
    deps.jobs.ring,
    ctx,
    "export.generate",
    { exportId: id, role: ctx.activeRole, ...(branchId ? { branchId } : {}) },
    { idempotencyKey: `export:${id}` },
  );
  return { id, status: "queued" as const };
}

async function loadOwn(deps: Deps, ctx: TenantContext, id: string) {
  return withDbContext(deps.db, { organizationId: ctx.organizationId, userId: ctx.userId }, async (trx) => {
    const e = await trx
      .selectFrom("data_exports as d")
      .leftJoin("file_objects as f", "f.id", "d.file_object_id")
      .select([
        "d.id",
        "d.export_key",
        "d.format",
        "d.status",
        "d.error_code",
        "d.created_at",
        "d.completed_at",
        "d.expires_at",
        sql<boolean>`coalesce(d.expires_at <= now(), false)`.as("expired_now"),
        "d.requested_by",
        "d.student_id",
        "d.student_levels",
        "d.scope_stamp",
        "f.storage_key",
        "f.content_type",
        "f.id as file_id",
      ])
      .where("d.id", "=", id)
      .executeTakeFirst();
    if (!e || e.requested_by !== ctx.userId) throw NotFoundError();
    return e;
  });
}

export async function getExport(deps: Deps, ctx: TenantContext, id: string) {
  const e = await loadOwn(deps, ctx, id);
  const expired = e.status === "expired" || e.expired_now;
  return {
    id: e.id,
    exportKey: e.export_key,
    format: e.format,
    status: expired ? "expired" : e.status,
    // 002 T193 (additive): why a failed export failed, e.g. export_scope_changed (FR-065a).
    errorCode: e.status === "failed" ? e.error_code : null,
    createdAt: e.created_at,
    completedAt: e.completed_at,
    expiresAt: e.expires_at,
  };
}

export async function listOwnExports(deps: Deps, ctx: TenantContext) {
  return withDbContext(deps.db, { organizationId: ctx.organizationId, userId: ctx.userId }, async (trx) => {
    const rows = await trx
      .selectFrom("data_exports")
      .select([
        "id",
        "export_key",
        "format",
        "status",
        "error_code",
        "created_at",
        "expires_at",
        sql<boolean>`coalesce(expires_at <= now(), false)`.as("expired_now"),
      ])
      .where("requested_by", "=", ctx.userId)
      .orderBy("created_at", "desc")
      .limit(20)
      .execute();
    return {
      items: rows.map((r) => ({
        id: r.id,
        exportKey: r.export_key,
        format: r.format,
        status: r.expired_now ? "expired" : r.status,
        errorCode: r.status === "failed" ? r.error_code : null,
        createdAt: r.created_at,
        expiresAt: r.expires_at,
      })),
    };
  });
}

/** Issues a 5-minute signed link for the requester only (FR-031(b)(d)). */
export async function exportDownloadLink(
  deps: Deps & { files: { signingKey: string } },
  ctx: TenantContext,
  id: string,
  meta: Meta,
): Promise<string> {
  const e = await loadOwn(deps, ctx, id);
  if (e.status !== "ready" || !e.storage_key || !e.expires_at || e.expired_now) throw NotFoundError();
  const now = deps.clock.now(); // 5-minute signed link: written and checked by the API clock only
  // FR-065a stage "link": the stamp must still be covered by the requester's current permission (else 409, audited).
  await checkExportStage(deps.db, ctx, e, "link", meta);
  await recordAuditDetached(deps.db, {
    organizationId: ctx.organizationId,
    actorType: "user",
    actorUserId: ctx.userId,
    action: "export.downloaded",
    outcome: "success",
    targetType: "export",
    targetId: id,
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
  const date = now.toISOString().slice(0, 10);
  return signDownload(deps.files.signingKey, {
    orgId: ctx.organizationId,
    fileId: e.file_id!,
    key: e.storage_key,
    contentType: e.content_type!,
    fileName: `xuat-du-lieu-${e.export_key}-${date}.${e.format}`,
    userId: ctx.userId,
    exp: now.getTime() + DOWNLOAD_LINK_TTL_MS,
  });
}

export function registerExportJobs(deps: { storage: FileStorage | null; now: () => Date }) {
  // Daily removal of expired export files (001 + 002 exports, migration 0026; scheduled by the worker).
  registerExportCleanupJob({ storage: deps.storage });
  registerJob({
    name: "export.generate",
    tenantScoped: true,
    payload: z.object({ exportId: z.uuid(), role: z.string(), branchId: z.uuid().optional() }),
    async handler(jobCtx, p) {
      if (!deps.storage) throw new Error("file storage not configured");
      const trx = jobCtx.trx;
      const orgId = jobCtx.organizationId!;
      const userId = jobCtx.actor!.id;
      const exp = await trx
        .selectFrom("data_exports")
        .selectAll()
        .where("id", "=", p.exportId)
        .executeTakeFirst();
      if (!exp || exp.status !== "queued") return;
      const exporter = exporters.get(exp.export_key);
      // Rebuild the requester's context from current data: a revoked role stops the export (fail closed).
      const m = await trx
        .selectFrom("memberships")
        .select("id")
        .where("user_id", "=", userId)
        .where("status", "=", "active")
        .executeTakeFirst();
      const assignments = m
        ? await trx
            .selectFrom("role_assignments")
            .select("branch_id")
            .where("membership_id", "=", m.id)
            .where("role", "=", p.role as OrgRole)
            .where("revoked_at", "is", null)
            .execute()
        : [];
      const ctx: TenantContext = {
        userId,
        organizationId: orgId,
        activeRole: p.role as OrgRole,
        scopes: assignments.map((a): Scope =>
          a.branch_id ? { kind: "branch", branchId: a.branch_id } : { kind: "org" },
        ),
        requestId: `job:${p.exportId}`,
        mfaVerified: true,
        lastAuthAt: deps.now(),
      };
      const fail = (code: string) =>
        trx
          .updateTable("data_exports")
          .set({ status: "failed", error_code: code, completed_at: deps.now() })
          .where("id", "=", p.exportId)
          .execute();
      const stamp = parseStamp(exp.scope_stamp);
      if (!exporter || (p.branchId && !exporter.branchFilter) || (stamp && stamp.branchId !== p.branchId))
        return void (await fail("not_allowed"));
      // FR-065a stage "job": same check as link issue and download, against the requester's permission NOW.
      try {
        await assertExportStillAllowed(
          trx,
          ctx,
          exp,
          "job",
          { action: exporter.action },
          { requestId: ctx.requestId },
        );
      } catch (err) {
        if (!(err instanceof ExportScopeChangedError)) throw err;
        await recordAudit(trx, err.auditEvent);
        return void (await fail("export_scope_changed"));
      }
      const options = p.branchId ? { branchId: p.branchId } : {};
      const sheets = await exporter.build(trx, ctx, options);
      if (exporter.subjects && stamp) {
        const subjects = await exporter.subjects.stamp(trx, ctx, options);
        await trx
          .updateTable("data_exports")
          .set({ scope_stamp: JSON.stringify({ ...stamp, subjects }) })
          .where("id", "=", p.exportId)
          .execute();
      }
      const data = exp.format === "csv" ? toCsv(sheets) : await toXlsx(sheets);
      const fileId = newId();
      const key = `org/${orgId}/data_export/${fileId}`;
      await deps.storage.put(key, data);
      const { createHash } = await import("node:crypto");
      await trx
        .insertInto("file_objects")
        .values({
          id: fileId,
          organization_id: orgId,
          storage_key: key,
          purpose: "data_export",
          content_type:
            exp.format === "csv"
              ? "text/csv; charset=utf-8"
              : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          size_bytes: data.length,
          sha256: createHash("sha256").update(data).digest(),
          created_by: userId,
          deleted_at: null,
        })
        .execute();
      await trx
        .updateTable("data_exports")
        .set({
          status: "ready",
          file_object_id: fileId,
          // Database clock: the expiry is checked by the cleanup job in the database (FR-086a).
          completed_at: sql<Date>`now()`,
          expires_at: sql<Date>`now() + make_interval(secs => ${EXPORT_TTL_MS / 1000})`,
        })
        .where("id", "=", p.exportId)
        .execute();
    },
  });
}

export type { Sheet };
