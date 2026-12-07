import { sql } from "kysely";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { AppError, NotFoundError } from "../../../shared/errors.ts";
import { recordAudit } from "../../audit/index.ts";
import type { TenantContext } from "../../authz/index.ts";
import { assertStudentLevel } from "../access/assert.ts";
import { appendTimelineEvent } from "../timeline/timeline.ts";
import { assertCan, InvalidTransitionError, inStudentTx, todayOf } from "./tx.ts";

/**
 * Merge duplicate profiles and delete a profile created by mistake (T051; FR-006, FR-064; founder D-35).
 *
 * Both go through narrow SECURITY DEFINER functions (migration 0026) because the data they touch is append-only /
 * immutable for every application role (timeline, revisions, consent records, verified health records):
 *   - `students_merge(source, target)` moves ALL child data to the kept profile; the source becomes "merged"
 *     (read-only, "Đã gộp vào [mã]"); parent links of moved relationships go back to `pending`;
 *   - `students_delete_mistaken(student)` deletes a profile ≤ 7 days old without dependent data.
 * The functions re-check role + per-child level themselves; this service checks first (404 + audited access.denied,
 * MFA via the matrix) and the route requires recent re-authentication (🔐). Audit: IDs, counts and reason codes only.
 */
type Deps = Pick<ServiceDeps, "db" | "clock">;
type Meta = { ip: string; requestId: string };

export const HasDependentDataError = (reasons: string[]) =>
  Object.assign(
    new AppError(
      409,
      "has_dependent_data",
      "Hồ sơ đã có dữ liệu phát sinh nên không thể xóa; hãy gộp hoặc để nghỉ",
    ),
    { errors: reasons.map((r) => ({ path: "dependent", message: r })) },
  );

function mapDefinerError(err: unknown): unknown {
  const e = err as { code?: string; detail?: string };
  if (e.code === "P0030") return InvalidTransitionError("Không thể gộp hai hồ sơ này");
  if (e.code === "P0032")
    return InvalidTransitionError("Chỉ xóa được hồ sơ tạo nhầm trong 7 ngày đầu và chưa bị gộp");
  if (e.code === "P0031") return HasDependentDataError((e.detail ?? "").split(",").filter(Boolean));
  return err;
}

export async function mergeStudents(
  deps: Deps,
  ctx: TenantContext,
  sourceId: string,
  input: { mergeIntoId: string; reason: string },
  meta: Meta,
) {
  assertCan(ctx, "student.merge");
  await assertStudentLevel(deps.db, ctx, sourceId, "S1");
  await assertStudentLevel(deps.db, ctx, input.mergeIntoId, "S1");
  try {
    return await inStudentTx(deps, ctx, async (trx) => {
      const rows = await trx
        .selectFrom("students")
        .select(["id", "current_branch_id", "enrollment_status", "version"])
        .where("id", "in", [sourceId, input.mergeIntoId])
        .execute();
      const src = rows.find((r) => r.id === sourceId);
      const dst = rows.find((r) => r.id === input.mergeIntoId);
      if (!src || !dst) throw NotFoundError();
      const { rows: out } = await sql<{
        moved: Record<string, number>;
      }>`select students_merge(${sourceId}::uuid, ${input.mergeIntoId}::uuid) as moved`.execute(trx);
      const moved = out[0]?.moved ?? {};
      const base = {
        organizationId: ctx.organizationId,
        actorType: "user" as const,
        actorUserId: ctx.userId,
        targetType: "student",
        outcome: "success" as const,
        reason: input.reason,
        ipAddress: meta.ip,
        requestId: meta.requestId,
      };
      await recordAudit(trx, {
        ...base,
        branchId: src.current_branch_id,
        action: "student.merged",
        targetId: sourceId,
        before: { status: src.enrollment_status, version: src.version },
        after: { status: "merged", mergedIntoId: input.mergeIntoId, version: src.version + 1 },
      });
      await recordAudit(trx, {
        ...base,
        branchId: dst.current_branch_id,
        action: "student.merged",
        targetId: input.mergeIntoId,
        after: { source: "merge_target", count: Object.values(moved).reduce((a, b) => a + b, 0) },
      });
      await appendTimelineEvent(trx, ctx, {
        type: "student.profile.merged",
        studentId: input.mergeIntoId,
        occurredOn: todayOf(deps.clock.now()),
        source: "SYSTEM",
        refType: "student",
        refId: sourceId,
      });
      return { mergedId: sourceId, mergedIntoId: input.mergeIntoId, moved };
    });
  } catch (err) {
    throw mapDefinerError(err);
  }
}

export async function deleteMistakenStudent(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  input: { reason: string },
  meta: Meta,
): Promise<void> {
  assertCan(ctx, "student.delete_mistaken");
  await assertStudentLevel(deps.db, ctx, id, "S1");
  try {
    await inStudentTx(deps, ctx, async (trx) => {
      const s = await trx
        .selectFrom("students")
        .select(["current_branch_id", "enrollment_status", "version"])
        .where("id", "=", id)
        .executeTakeFirst();
      if (!s) throw NotFoundError();
      await sql`select students_delete_mistaken(${id}::uuid)`.execute(trx);
      // The child no longer exists: the audit event keeps only its ID, branch and the reason code (FR-064).
      await recordAudit(trx, {
        organizationId: ctx.organizationId,
        branchId: s.current_branch_id,
        actorType: "user",
        actorUserId: ctx.userId,
        action: "student.deleted",
        targetType: "student",
        targetId: id,
        outcome: "success",
        before: { status: s.enrollment_status, version: s.version },
        reason: input.reason,
        ipAddress: meta.ip,
        requestId: meta.requestId,
      });
    });
  } catch (err) {
    throw mapDefinerError(err);
  }
}
