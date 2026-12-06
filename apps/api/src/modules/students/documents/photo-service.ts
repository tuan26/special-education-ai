import type { ServiceDeps } from "../../../shared/deps.ts";
import { recordAudit } from "../../audit/index.ts";
import type { TenantContext } from "../../authz/index.ts";
import { assertProcessing } from "../../consent/index.ts";
import { storeUploads } from "../../platform/index.ts";
import { assertStudentLevel } from "../access/assert.ts";
import { assertCan, inStudentTx } from "../core/tx.ts";

/**
 * `PUT /students/{id}/photo` (T094/T095, FR-001, FR-051; data-model `students.photo_file_id`): `student.update_basic` +
 * S1 + consent M3 granted now. The image goes through the `student_photo` purpose: quarantine + malware scan, then
 * re-encoding without EXIF/GPS (files.normalize_image re-checks M3); the file is unusable until `scan_status = clean`
 * (download → 409 file_not_ready, FR-051a), and readable only while M3 is granted (purpose canRead). Audit
 * `student.photo_set` with the file id only.
 */
type Deps = Pick<ServiceDeps, "db" | "clock" | "files" | "jobs">;

export async function setStudentPhoto(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
  file: { bytes: Buffer; declaredName?: string },
  meta: { ip: string; requestId: string },
): Promise<{ fileId: string; scanStatus: "pending" }> {
  assertCan(ctx, "student.update_basic");
  await assertStudentLevel(deps.db, ctx, studentId, "S1");
  await assertProcessing(deps.db, ctx, studentId, "M3_CHILD_PHOTO");
  return inStudentTx(deps, ctx, async (trx) => {
    const [ref] = await storeUploads(deps, ctx, "student_photo", [file], { trx });
    const s = await trx
      .updateTable("students")
      .set({ photo_file_id: ref!.id })
      .where("id", "=", studentId)
      .returning("current_branch_id")
      .executeTakeFirst();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: s?.current_branch_id ?? null,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "student.photo_set",
      targetType: "student",
      targetId: studentId,
      outcome: "success",
      after: { fileId: ref!.id },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
    return { fileId: ref!.id, scanStatus: "pending" as const };
  });
}
