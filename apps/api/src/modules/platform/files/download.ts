import { withDbContext } from "../../../db/context.ts";
import { NotFoundError } from "../../../shared/errors.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { recordAuditDetached } from "../../audit/index.ts";
import { can, type TenantContext } from "../../authz/index.ts";
import { getFilePurpose, isReadable, registerFilePurpose } from "./purposes.ts";
import { ExportScopeChangedError } from "../export/scope.ts";
import { FileNotReadyError } from "./store.ts";
import { DOWNLOAD_LINK_TTL_MS, signDownload, verifyDownload } from "./storage.ts";

/**
 * GET /files/{id}/download (T085 of 001, FR-031; 002 T030): authorization comes from the purpose registry
 * (`registerFilePurpose(...).canRead`), evaluated at THIS moment; anything unknown or not allowed → 404.
 * A visible file whose content is not clean → 409 file_not_ready (FR-051a).
 *
 * 001 behaviour kept as is: org_logo → any member with org.read, never scanned (`not_required`), no download
 * audit; data_export (registered by export.ts) → only the requester, not expired, still allowed to export.
 */
registerFilePurpose("org_logo", {
  maxBytes: 1024 * 1024,
  contentTypes: ["image/png", "image/jpeg", "image/webp"],
  scan: false,
  auditDownload: false,
  canRead: async (_trx, ctx) => can(ctx, "org.read").allowed,
});

export async function checkFileAccess(
  deps: Pick<ServiceDeps, "db" | "clock">,
  ctx: TenantContext,
  id: string,
) {
  try {
    return await withDbContext(
      deps.db,
      { organizationId: ctx.organizationId, userId: ctx.userId, activeRole: ctx.activeRole },
      async (trx) => {
        const file = await trx
          .selectFrom("file_objects")
          .selectAll()
          .where("id", "=", id)
          .where("deleted_at", "is", null)
          .executeTakeFirst();
        if (!file) return null;
        const rule = getFilePurpose(file.purpose);
        return rule && (await rule.canRead(trx, ctx, file, { now: deps.clock.now() })) ? file : null;
      },
    );
  } catch (err) {
    // FR-065a stage "download" of an export: refused with 409, audited outside the rolled-back transaction.
    if (err instanceof ExportScopeChangedError) await recordAuditDetached(deps.db, err.auditEvent);
    throw err;
  }
}

const EXT_BY_TYPE: [RegExp, string][] = [
  [/png/, "png"],
  [/jpeg/, "jpg"],
  [/webp/, "webp"],
  [/csv/, "csv"],
  [/pdf/, "pdf"],
  [/zip/, "zip"],
  [/heic|heif/, "heic"],
];

export async function fileDownloadLink(
  deps: Pick<ServiceDeps, "db" | "clock" | "files">,
  ctx: TenantContext,
  id: string,
  meta: { ip: string; requestId: string },
): Promise<string> {
  const now = deps.clock.now();
  const f = await checkFileAccess(deps, ctx, id);
  if (!f) throw NotFoundError();
  if (!isReadable(f)) throw new FileNotReadyError();
  if (getFilePurpose(f.purpose)?.auditDownload) {
    await recordAuditDetached(deps.db, {
      organizationId: ctx.organizationId,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "file.downloaded",
      outcome: "success",
      targetType: "file",
      targetId: id,
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
  }
  const ext = EXT_BY_TYPE.find(([re]) => re.test(f.content_type))?.[1] ?? "xlsx";
  return signDownload(deps.files.signingKey, {
    orgId: ctx.organizationId,
    fileId: f.id,
    key: f.storage_key,
    contentType: f.content_type,
    fileName: `tep-${now.toISOString().slice(0, 10)}.${ext}`,
    userId: ctx.userId,
    exp: now.getTime() + DOWNLOAD_LINK_TTL_MS,
  });
}

/**
 * GET /files/blob?t= — the signed link alone is not enough: the current session must be the same person in the
 * same organization, the file must still be accessible now (revocation after issue takes effect at once), and
 * its content must be clean.
 */
export async function readSignedFile(
  deps: Pick<ServiceDeps, "db" | "clock" | "files">,
  ctx: TenantContext,
  token: string,
) {
  const grant = verifyDownload(deps.files.signingKey, token, deps.clock.now());
  if (!grant || grant.userId !== ctx.userId || grant.orgId !== ctx.organizationId) throw NotFoundError();
  const f = await checkFileAccess(deps, ctx, grant.fileId);
  if (!f || f.storage_key !== grant.key || !isReadable(f)) throw NotFoundError();
  const data = await deps.files.storage.get(grant.key);
  if (!data) throw NotFoundError();
  return { data, contentType: grant.contentType, fileName: grant.fileName };
}
