import { withDbContext } from "../../../db/context.ts";
import { NotFoundError } from "../../../shared/errors.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { recordAuditDetached } from "../../audit/index.ts";
import { can, type TenantContext } from "../../authz/index.ts";
import { DOWNLOAD_LINK_TTL_MS, signDownload } from "./storage.ts";

/**
 * GET /files/{id}/download (T085, FR-031): authorization by purpose at request time, then a ≤ 5-minute link.
 * org_logo → any member (org.read); data_export → only the requester, not expired. Anything else → 404.
 */
export async function fileDownloadLink(
  deps: Pick<ServiceDeps, "db" | "clock" | "files">,
  ctx: TenantContext,
  id: string,
  meta: { ip: string; requestId: string },
): Promise<string> {
  const now = deps.clock.now();
  const f = await withDbContext(
    deps.db,
    { organizationId: ctx.organizationId, userId: ctx.userId },
    async (trx) => {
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
        .select(["requested_by", "expires_at"])
        .where("file_object_id", "=", id)
        .executeTakeFirst();
      return exp &&
        exp.requested_by === ctx.userId &&
        exp.expires_at &&
        exp.expires_at.getTime() > now.getTime()
        ? file
        : null;
    },
  );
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
    key: f.storage_key,
    contentType: f.content_type,
    fileName: `tep-${now.toISOString().slice(0, 10)}.${ext}`,
    userId: ctx.userId,
    exp: now.getTime() + DOWNLOAD_LINK_TTL_MS,
  });
}
