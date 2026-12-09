import { createHash } from "node:crypto";
import type { OrgRole } from "@sea/contracts";
import { ZipArchive } from "archiver";
import { type Kysely, sql } from "kysely";
import { z } from "zod";
import { withDbContext } from "../../../db/context.ts";
import type { DB } from "../../../db/types.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit } from "../../audit/index.ts";
import type { Scope, TenantContext } from "../../authz/index.ts";
import type { FileStorage } from "../files/storage.ts";
import { enqueueTenantJob, registerJob, type JobQueue } from "../jobs/jobs.ts";
import type { JobKeyRing } from "../jobs/signing.ts";
import { notifyUser } from "../notifications/index.ts";
import { getBundleExporter, type BundleEntry } from "./bundle-registry.ts";
import { assertExportAction, EXPORT_TTL_MS } from "./export.ts";
import {
  assertExportStillAllowed,
  buildScopeStamp,
  ExportScopeChangedError,
  type ScopeStamp,
} from "./scope.ts";

/**
 * ZIP bundle export (T032, 002 contract change #4, research R2-14, FR-066, Constitution XIII).
 * Requested like any export (row in data_exports, format `zip`, audit `export.requested`), built in the job
 * `export.bundle` with the requester's signed active role (per-child RLS applies inside `build`), kept 24 h,
 * downloadable only by the requester through GET /exports/{id}/download (5-minute signed link, re-checked).
 * The calling feature (students lane E) does its own step-up auth, reason codes and feature audit
 * (`export.student_bundle_requested`) before calling requestBundleExport.
 */
export const BUNDLE_JOB = "export.bundle";
export const MAX_BUNDLE_BYTES = 512 * 1024 * 1024;
const SAFE_PATH =
  /^(?!.*(?:^|\/)\.{1,2}(?:\/|$))[A-Za-z0-9_-][A-Za-z0-9._-]*(?:\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/;

/** Job payloads carry identifiers and codes only (R-12): no free text, no names. */
const Params = z
  .record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,39}$/), z.string().regex(/^[A-Za-z0-9_-]{1,64}$/))
  .refine((r) => Object.keys(r).length <= 10);

type Deps = { db: Kysely<DB>; clock: { now(): Date }; jobs: { queue: JobQueue; ring: JobKeyRing } };

export async function requestBundleExport(
  deps: Deps,
  ctx: TenantContext,
  input: {
    exportKey: string;
    params: Record<string, string>;
    /** Required for exporters with `canDownload` (single-child bundles, 002 T155). */
    subject?: { studentId: string; levels: readonly string[]; branchId?: string };
  },
  meta: { ip: string; requestId: string },
) {
  const action = assertExportAction(ctx, input.exportKey);
  const exporter = getBundleExporter(input.exportKey);
  if (!exporter) throw new Error("not a bundle exporter");
  if (exporter.canDownload && !input.subject) throw new Error("bundle subject required");
  const params = Params.parse(input.params);
  const id = newId();
  // FR-065a stage "request": scope stamp (a single-child bundle depends on that child's branch and levels).
  const stamp: ScopeStamp = {
    ...buildScopeStamp(ctx, input.exportKey, action, { narrowTo: input.subject?.branchId }),
    ...(input.subject
      ? { subjects: [{ id: input.subject.studentId, levels: [...input.subject.levels] }] }
      : {}),
  };
  await withDbContext(
    deps.db,
    { organizationId: ctx.organizationId, userId: ctx.userId, activeRole: ctx.activeRole },
    async (trx) => {
      await trx
        .insertInto("data_exports")
        .values({
          id,
          organization_id: ctx.organizationId,
          requested_by: ctx.userId,
          export_key: input.exportKey,
          format: "zip",
          status: "queued",
          file_object_id: null,
          error_code: null,
          completed_at: null,
          expires_at: null,
          scope_stamp: JSON.stringify(stamp),
          ...(input.subject
            ? { student_id: input.subject.studentId, student_levels: [...input.subject.levels] }
            : {}),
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
        reason: `${input.exportKey}:zip`,
        ipAddress: meta.ip,
        requestId: meta.requestId,
      });
    },
  );
  await enqueueTenantJob(
    deps.jobs.queue,
    deps.jobs.ring,
    ctx,
    BUNDLE_JOB,
    { exportId: id, params },
    {
      idempotencyKey: `${BUNDLE_JOB}:${id}`,
    },
  );
  return { id, status: "queued" as const };
}

class BundleBuildError extends Error {}

async function zip(entries: AsyncIterable<BundleEntry>): Promise<Buffer> {
  const archive = new ZipArchive({ zlib: { level: 6 } });
  const chunks: Buffer[] = [];
  let size = 0;
  const done = new Promise<void>((resolve, reject) => {
    archive.on("data", (c: Buffer) => {
      size += c.length;
      if (size > MAX_BUNDLE_BYTES) {
        archive.abort();
        reject(new BundleBuildError("bundle_too_large"));
      } else chunks.push(c);
    });
    archive.on("end", () => resolve());
    archive.on("error", (e) => reject(e));
  });
  done.catch(() => undefined);
  try {
    const seen = new Set<string>();
    for await (const e of entries) {
      if (!SAFE_PATH.test(e.path) || e.path.length > 200 || seen.has(e.path))
        throw new BundleBuildError("unsafe_path");
      seen.add(e.path);
      archive.append(e.content, { name: e.path });
    }
    await archive.finalize();
  } catch (e) {
    archive.abort();
    throw e;
  }
  await done;
  return Buffer.concat(chunks);
}

export function registerBundleJobs(deps: { storage: FileStorage | null; now: () => Date }) {
  registerJob({
    name: BUNDLE_JOB,
    tenantScoped: true,
    // Per-child RLS inside `build` needs the signed role; a revoked role rejects the job (R2-03).
    requireActiveRole: true,
    payload: z.object({ exportId: z.uuid(), params: Params }),
    async handler(job, p) {
      if (!deps.storage) throw new Error("file storage not configured");
      const trx = job.trx;
      const orgId = job.organizationId!;
      const userId = job.actor!.id;
      const role = job.activeRole as OrgRole | null;
      const exp = await trx
        .selectFrom("data_exports")
        .selectAll()
        .where("id", "=", p.exportId)
        .executeTakeFirst();
      if (!exp || exp.status !== "queued" || exp.requested_by !== userId) return;
      const fail = (code: string) =>
        trx
          .updateTable("data_exports")
          .set({ status: "failed", error_code: code, completed_at: deps.now() })
          .where("id", "=", p.exportId)
          .execute();
      const exporter = getBundleExporter(exp.export_key);
      const assignments = role
        ? await trx
            .selectFrom("role_assignments as r")
            .innerJoin("memberships as m", "m.id", "r.membership_id")
            .select("r.branch_id")
            .where("m.user_id", "=", userId)
            .where("m.status", "=", "active")
            .where("r.role", "=", role)
            .where("r.revoked_at", "is", null)
            .execute()
        : [];
      if (!exporter || !role || assignments.length === 0) return void (await fail("not_allowed"));
      const ctx: TenantContext = {
        userId,
        organizationId: orgId,
        activeRole: role,
        scopes: assignments.map((a): Scope =>
          a.branch_id ? { kind: "branch", branchId: a.branch_id } : { kind: "org" },
        ),
        requestId: `job:${p.exportId}`,
        mfaVerified: true,
        lastAuthAt: deps.now(),
      };
      // FR-065a stage "job": the shared check (role, scope, the child and its levels) against permission NOW.
      try {
        await assertExportStillAllowed(
          trx,
          ctx,
          exp,
          "job",
          {
            action: exporter.action,
            subjects: exporter.canDownload
              ? (t, c) =>
                  exporter.canDownload!(t, c, { studentId: exp.student_id, levels: exp.student_levels })
              : undefined,
          },
          { requestId: ctx.requestId },
        );
      } catch (err) {
        if (!(err instanceof ExportScopeChangedError)) throw err;
        await recordAudit(trx, err.auditEvent);
        return void (await fail("export_scope_changed"));
      }
      let data: Buffer;
      try {
        data = await zip(exporter.build(trx, ctx, p.params));
      } catch (e) {
        if (e instanceof BundleBuildError) return void (await fail(e.message));
        throw e; // database or storage error: retried by the queue
      }
      const fileId = newId();
      const key = `org/${orgId}/student_bundle_export/${fileId}`;
      await deps.storage.put(key, data);
      await trx
        .insertInto("file_objects")
        .values({
          id: fileId,
          organization_id: orgId,
          storage_key: key,
          purpose: "student_bundle_export",
          content_type: "application/zip",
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
      await notifyUser(
        trx,
        { organizationId: orgId },
        { userId, kind: "export.ready", refType: "export", refId: p.exportId },
      );
    },
  });
}
