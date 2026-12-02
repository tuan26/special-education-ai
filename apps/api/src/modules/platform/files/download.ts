import { withDbContext } from "../../../db/context.ts";
import { NotFoundError } from "../../../shared/errors.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { recordAuditDetached } from "../../audit/index.ts";
import { can, type TenantContext } from "../../authz/index.ts";
import { exportAllowed } from "../export/export.ts";
import { DOWNLOAD_LINK_TTL_MS, signDownload, verifyDownload } from "./storage.ts";

/**
 * GET /files/{id}/download (T085, FR-031): authorization by purpose at request time, then a ≤ 5-minute link.
 * org_logo → any member (org.read); data_export → only the requester, not expired. Anything else → 404.
 */
/**
 * Authorization for one file at THIS moment (FR-031(a)): org_logo → member with org.read; data_export → the
 * requester, not expired, and still allowed to export that dataset with the current role. Otherwise null.
 */
export async function checkFileAccess(
  deps: Pick<ServiceDeps, "db" | "clock">,
  ctx: TenantContext,
  id: string,
) {
  const now = deps.clock.now();
  return withDbContext(deps.db, { organizationId: ctx.organizationId, userId: ctx.userId }, async (trx) => {
    const file = await trx
      .selectFrom("file_objects")
      .selectAll()
      .where("id", "=", id)
      .where("deleted_at", "is", null)
      .executeTakeFirst();
    if (!file) return null;
    if (file.purpose === "org_logo") return can(ctx, "org.read").allowed ? file : null;
    const exp = await trx
      .selectFrom("data_exports")
      .select(["requested_by", "expires_at", "export_key"])
      .where("file_object_id", "=", id)
      .executeTakeFirst();
    return exp &&
      exp.requested_by === ctx.userId &&
      exp.expires_at &&
      exp.expires_at.getTime() > now.getTime() &&
      exportAllowed(ctx, exp.export_key)
      ? file
      : null;
  });
}

export async function fileDownloadLink(
  deps: Pick<ServiceDeps, "db" | "clock" | "files">,
  ctx: TenantContext,
  id: string,
  meta: { ip: string; requestId: string },
): Promise<string> {
  const now = deps.clock.now();
  const f = await checkFileAccess(deps, ctx, id);
  if (!f) throw NotFoundError();
  if (f.purpose === "data_export") {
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
  const ext = f.content_type.includes("png")
    ? "png"
    : f.content_type.includes("jpeg")
      ? "jpg"
      : f.content_type.includes("webp")
        ? "webp"
        : f.content_type.includes("csv")
          ? "csv"
          : "xlsx";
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
 * same organization, and the file must still be accessible now (revocation after issue takes effect at once).
 */
export async function readSignedFile(
  deps: Pick<ServiceDeps, "db" | "clock" | "files">,
  ctx: TenantContext,
  token: string,
) {
  const grant = verifyDownload(deps.files.signingKey, token, deps.clock.now());
  if (!grant || grant.userId !== ctx.userId || grant.orgId !== ctx.organizationId) throw NotFoundError();
  const f = await checkFileAccess(deps, ctx, grant.fileId);
  if (!f || f.storage_key !== grant.key) throw NotFoundError();
  const data = await deps.files.storage.get(grant.key);
  if (!data) throw NotFoundError();
  return { data, contentType: grant.contentType, fileName: grant.fileName };
}
