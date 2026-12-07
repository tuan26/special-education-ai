import type { OrgRole } from "@sea/contracts";
import type { Transaction } from "kysely";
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

/** Non-throwing variant used when re-checking a download (the exporter's action for the current role). */
export function exportAllowed(ctx: TenantContext, key: string): boolean {
  const action = actionOf(key);
  return !!action && can(ctx, action).allowed;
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

type SubjectRow = { export_key: string; student_id: string | null; student_levels: string[] | null };

/**
 * 002 T155 (founder rule "kiểm quyền lúc tạo và lúc tải"): a single-child bundle is re-checked against THAT child
 * with the requester's current level. `trx` must carry the active role. Other exports → true.
 */
async function bundleSubjectAllowed(
  trx: Transaction<DB>,
  ctx: TenantContext,
  e: SubjectRow,
): Promise<boolean> {
  const b = getBundleExporter(e.export_key);
  if (!b?.canDownload) return true;
  return b.canDownload(trx, ctx, { studentId: e.student_id, levels: e.student_levels });
}

const subjectDenied = (ctx: TenantContext, exportId: string, requestId: string, ip?: string) => ({
  organizationId: ctx.organizationId,
  actorType: "user" as const,
  actorUserId: ctx.userId,
  action: "access.denied",
  outcome: "denied" as const,
  targetType: "export",
  targetId: exportId,
  reason: "export_download:student_access",
  ...(ip ? { ipAddress: ip } : {}),
  requestId,
});

/**
 * File purposes of exports (002 T030 registry; same rule as the 001 download.ts branch): only the requester,
 * not expired, and still allowed to export that dataset with the current role. Never scanned (generated).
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
  async canRead(trx: Transaction<DB>, ctx: TenantContext, file: { id: string }, at: { now: Date }) {
    const exp = await trx
      .selectFrom("data_exports")
      .select(["id", "requested_by", "expires_at", "export_key", "student_id", "student_levels"])
      .where("file_object_id", "=", file.id)
      .executeTakeFirst();
    if (!(
      exp &&
      exp.requested_by === ctx.userId &&
      exp.expires_at &&
      exp.expires_at.getTime() > at.now.getTime() &&
      exportAllowed(ctx, exp.export_key)
    ))
      return false;
    if (await bundleSubjectAllowed(trx, ctx, exp)) return true;
    await recordAudit(trx, subjectDenied(ctx, exp.id, ctx.requestId));
    return false;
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
        "d.created_at",
        "d.completed_at",
        "d.expires_at",
        "d.requested_by",
        "d.student_id",
        "d.student_levels",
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
  const expired =
    e.status === "expired" || (e.expires_at !== null && e.expires_at.getTime() <= deps.clock.now().getTime());
  return {
    id: e.id,
    exportKey: e.export_key,
    format: e.format,
    status: expired ? "expired" : e.status,
    createdAt: e.created_at,
    completedAt: e.completed_at,
    expiresAt: e.expires_at,
  };
}

export async function listOwnExports(deps: Deps, ctx: TenantContext) {
  return withDbContext(deps.db, { organizationId: ctx.organizationId, userId: ctx.userId }, async (trx) => {
    const rows = await trx
      .selectFrom("data_exports")
      .select(["id", "export_key", "format", "status", "created_at", "expires_at"])
      .where("requested_by", "=", ctx.userId)
      .orderBy("created_at", "desc")
      .limit(20)
      .execute();
    const now = deps.clock.now().getTime();
    return {
      items: rows.map((r) => ({
        id: r.id,
        exportKey: r.export_key,
        format: r.format,
        status: r.expires_at && r.expires_at.getTime() <= now ? "expired" : r.status,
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
  const now = deps.clock.now();
  if (e.status !== "ready" || !e.storage_key || !e.expires_at || e.expires_at.getTime() <= now.getTime())
    throw NotFoundError();
  // Re-check authorization at download time: the requester must still be allowed to export this data.
  assertExportAction(ctx, e.export_key);
  const subjectOk = await withDbContext(
    deps.db,
    { organizationId: ctx.organizationId, userId: ctx.userId, activeRole: ctx.activeRole },
    (trx) => bundleSubjectAllowed(trx, ctx, e),
  );
  if (!subjectOk) {
    await recordAuditDetached(deps.db, subjectDenied(ctx, id, meta.requestId, meta.ip));
    throw NotFoundError();
  }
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
      const resource = p.branchId ? { branchId: p.branchId } : undefined;
      if (
        !exporter ||
        assignments.length === 0 ||
        (p.branchId && !exporter.branchFilter) ||
        !can(ctx, exporter.action, resource).allowed
      ) {
        await trx
          .updateTable("data_exports")
          .set({ status: "failed", error_code: "not_allowed", completed_at: deps.now() })
          .where("id", "=", p.exportId)
          .execute();
        return;
      }
      const sheets = await exporter.build(trx, ctx, p.branchId ? { branchId: p.branchId } : {});
      const data = exp.format === "csv" ? toCsv(sheets) : await toXlsx(sheets);
      const fileId = newId();
      const key = `org/${orgId}/data_export/${fileId}`;
      await deps.storage.put(key, data);
      const { createHash } = await import("node:crypto");
      const now = deps.now();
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
          completed_at: now,
          expires_at: new Date(now.getTime() + EXPORT_TTL_MS),
        })
        .where("id", "=", p.exportId)
        .execute();
    },
  });
}

export type { Sheet };
