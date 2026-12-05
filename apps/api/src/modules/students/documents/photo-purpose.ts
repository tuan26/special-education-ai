import type { OrgRole } from "@sea/contracts";
import { type Kysely, type Transaction, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import type { TenantContext } from "../../authz/index.ts";
import { checkProcessing, openConsentCheckpoint } from "../../consent/index.ts";
import { type FileRow, registerFilePurpose } from "../../platform/index.ts";

/**
 * File purpose `student_photo` (FR-001, FR-051, FR-017b; plan "Ghi chú triển khai" B2). Registered at startup by
 * registerStudentsModule with the process's own connection (`db`), because the consent gate opens its own
 * transactions (fresh read at every check, never the job's snapshot).
 *
 * - Scanned, then re-encoded by files.normalize_image (EXIF/GPS removed) before it can be read.
 * - files.normalize_image opens `consent.openConsentCheckpoint(ctx, studentId, ["M3_CHILD_PHOTO"])` before reading and
 *   re-checks right before writing. The context is the job's own DB context (signed actor + active role set by
 *   runJob), never taken from the file row.
 * - canRead: the photo belongs to a child the reader sees under RLS (S0/P0) and M3 is granted now (hidden otherwise,
 *   data-model student_documents). The full document service (T094) may tighten this rule, never loosen it.
 */
export const STUDENT_PHOTO_MAX_BYTES = 20 * 1024 * 1024;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/heic", "image/heif", "image/webp"];

/** Child that owns the photo, as seen by the caller under RLS (photo_file_id or a student_photo document). */
async function photoOwner(trx: Transaction<DB>, file: FileRow): Promise<string | null> {
  const viaStudent = await trx
    .selectFrom("students")
    .select("id")
    .where("organization_id", "=", file.organization_id)
    .where("photo_file_id", "=", file.id)
    .executeTakeFirst();
  if (viaStudent) return viaStudent.id;
  const viaDoc = await trx
    .selectFrom("student_documents")
    .select("student_id")
    .where("organization_id", "=", file.organization_id)
    .where("file_object_id", "=", file.id)
    .where("doc_type", "=", "student_photo")
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  return viaDoc?.student_id ?? null;
}

/** Tenant context of the running job, read from the transaction settings that runJob set from the signed envelope. */
async function jobContext(trx: Transaction<DB>): Promise<TenantContext | null> {
  const r = (
    await sql<{
      org: string | null;
      usr: string | null;
      role: string | null;
    }>`select app_current_org() as org, app_current_user() as usr, app_current_role() as role`.execute(trx)
  ).rows[0];
  if (!r?.org || !r.usr || !r.role) return null;
  return {
    organizationId: r.org,
    userId: r.usr,
    activeRole: r.role as OrgRole,
    scopes: [],
    requestId: "job:files.normalize_image",
    mfaVerified: false,
    lastAuthAt: new Date(0),
  };
}

export function registerStudentPhotoPurpose(db: Kysely<DB>): void {
  registerFilePurpose("student_photo", {
    maxBytes: STUDENT_PHOTO_MAX_BYTES,
    contentTypes: PHOTO_TYPES,
    scan: true,
    normalizeImages: true,
    auditDownload: false,
    async openImageConsentCheckpoint(trx, file) {
      const ctx = await jobContext(trx);
      if (!ctx || ctx.organizationId !== file.organization_id) throw new Error("job context missing");
      const studentId = await photoOwner(trx, file);
      if (!studentId) throw new Error("photo owner not visible");
      return openConsentCheckpoint(db, ctx, studentId, ["M3_CHILD_PHOTO"]);
    },
    async canRead(trx, ctx, file) {
      if (file.organization_id !== ctx.organizationId) return false;
      const studentId = await photoOwner(trx, file);
      if (!studentId) return false;
      return (await checkProcessing(db, ctx, studentId, "M3_CHILD_PHOTO")).allowed;
    },
  });
}
