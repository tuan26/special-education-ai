import type { ServiceDeps } from "../../../shared/deps.ts";
import { NotFoundError } from "../../../shared/errors.ts";
import { recordAudit } from "../../audit/index.ts";
import type { TenantContext } from "../../authz/index.ts";
import { requestBundleExport } from "../../platform/index.ts";
import { assertStudentLevel, getStudentLevels } from "../access/assert.ts";
import { currentSessionFor } from "../access/sensitive-access.ts";
import { assertCan, inStudentTx } from "../core/tx.ts";
import { BUNDLE_LEVELS, FULL_BUNDLE_KEY } from "./bundle.ts";

/**
 * POST /students/{id}/full-export (T155, FR-066): owner or branch manager of the child, MFA (policy `export.*`), recent
 * re-authentication (route), reason code from the list, optional data request of that child. S3 is requested only when
 * the caller has an open sensitive-access session for THIS child whose reason is `full_export` (reason 5); the job
 * re-checks S3 at build time. The export row names the child and the levels it was requested with; every download
 * re-checks them against the requester's current level for that child (`canDownloadFullBundle`). The ZIP is kept 24 h and downloadable only by the requester (platform frame).
 * Data already downloaded and handed to someone else cannot be recalled by the system.
 */
type Deps = Pick<ServiceDeps, "db" | "clock" | "jobs">;

export async function requestFullExport(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
  input: { reasonCode: string; dataRequestId?: string | undefined },
  meta: { ip: string; requestId: string },
): Promise<{ id: string; status: "queued"; includesS3: boolean }> {
  assertCan(ctx, "export.student_bundle");
  await assertStudentLevel(deps.db, ctx, studentId, "S1");
  const facts = await inStudentTx(deps, ctx, async (trx) => {
    const s = await trx
      .selectFrom("students")
      .select("current_branch_id")
      .where("id", "=", studentId)
      .executeTakeFirstOrThrow();
    if (input.dataRequestId) {
      const dsr = await trx
        .selectFrom("data_subject_requests")
        .select("id")
        .where("id", "=", input.dataRequestId)
        .where("student_id", "=", studentId)
        .executeTakeFirst();
      if (!dsr) throw NotFoundError();
    }
    const session = await currentSessionFor(trx, ctx, studentId);
    return { branchId: s.current_branch_id, s3: session?.reasonCode === "full_export" };
  });
  assertCan(ctx, "export.student_bundle", { branchId: facts.branchId });
  // Levels the bundle is requested with: re-checked against this child at download (migration 0028).
  const current = await getStudentLevels(deps.db, ctx, studentId);
  const created = await requestBundleExport(
    deps,
    ctx,
    {
      exportKey: FULL_BUNDLE_KEY,
      params: { studentId, s3: facts.s3 ? "1" : "0" },
      subject: { studentId, levels: BUNDLE_LEVELS.filter((l) => current.has(l)), branchId: facts.branchId },
    },
    meta,
  );
  await inStudentTx(deps, ctx, (trx) =>
    recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: facts.branchId,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "export.student_bundle_requested",
      targetType: "student",
      targetId: studentId,
      outcome: "success",
      reason: input.reasonCode,
      after: {
        exportId: created.id,
        ...(input.dataRequestId ? { dataRequestId: input.dataRequestId } : {}),
      },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    }),
  );
  return { ...created, includesS3: facts.s3 };
}
