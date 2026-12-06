import { NotFoundError, ValidationError } from "../../../shared/errors.ts";
import type { TenantContext } from "../../authz/index.ts";
import { assertProcessing } from "../../consent/index.ts";
import { assertCan, inStudentTx, InvalidTransitionError, VersionConflictError } from "../core/tx.ts";
import { isLeadSpecialist } from "./external-assessments.ts";
import { editableByManagerOrLead, toItemView } from "./profile-items.ts";
import { auditStudent, writeRevision } from "./revisions.ts";
import type { Deps, Meta } from "./tx.ts";

/**
 * FR-018c (founder FQ-4/6, T179): "essential for safety" flag and the consent-review decision.
 * - The flag exists only for safety notes, always with a reason (10–300 characters, no record content), and is set by
 *   the lead specialist, the branch manager or the owner. It cannot be removed while a review is open or decided.
 * - After a withdrawal (applied by the narrow definer function, migration 0024) the note is `needs_review` with a
 *   review owner. Owner / branch manager decide: `confirm_basis` (only for an essential note, basis note 10–300) keeps
 *   it visible in minimal form with "Cần rà soát"; `hide` closes it (not deleted — runbook R4). Every decision is audited.
 */
const noteOk = (s: string | undefined) => !!s && s.trim().length >= 10 && s.trim().length <= 300;

export async function setEssentialSafety(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  input: { essential: boolean; reasonNote?: string | undefined; version: number },
  meta: Meta,
) {
  assertCan(ctx, "profile.mark_essential_safety");
  if (input.essential && !noteOk(input.reasonNote))
    throw ValidationError([{ path: "reasonNote", message: "Lý do từ 10 đến 300 ký tự" }]);
  const studentId = await editableByManagerOrLead(deps, ctx, id);
  await assertProcessing(deps.db, ctx, studentId, "M1_EDUCATION_RECORD");
  return inStudentTx(deps, ctx, async (trx) => {
    const isManager = ctx.activeRole === "owner" || ctx.activeRole === "branch_manager";
    if (!isManager && !(await isLeadSpecialist(trx, ctx, studentId))) throw NotFoundError();
    const row = await trx
      .selectFrom("student_profile_items")
      .selectAll()
      .where("id", "=", id)
      .executeTakeFirst();
    if (!row) throw NotFoundError();
    if (row.kind !== "safety_note") throw InvalidTransitionError("Chỉ áp dụng cho lưu ý an toàn");
    if (row.status !== "active" || row.consent_review_status !== "none") throw InvalidTransitionError();
    const res = await trx
      .updateTable("student_profile_items")
      .set({
        essential_safety: input.essential,
        essential_safety_note: input.essential ? input.reasonNote!.trim() : null,
        updated_by: ctx.userId,
        version: input.version + 1,
      })
      .where("id", "=", id)
      .where("version", "=", input.version)
      .executeTakeFirst();
    if (Number(res.numUpdatedRows) !== 1) throw VersionConflictError();
    const saved = await trx
      .selectFrom("student_profile_items")
      .selectAll()
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    await writeRevision(trx, ctx, {
      studentId,
      targetType: "profile_item",
      targetId: id,
      revisionNo: saved.version,
      sensitivity: "S2",
      sourceCode: saved.source_code,
      snapshot: {
        kind: saved.kind,
        content: saved.content,
        essentialSafety: saved.essential_safety,
        status: saved.status,
      },
    });
    await auditStudent(trx, ctx, meta, "student.profile.essential_safety_set", studentId, {
      itemId: id,
      itemKind: saved.kind,
      essential: input.essential,
      version: saved.version,
    });
    return toItemView(saved, ctx)!;
  });
}

export async function decideConsentReview(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  input: { decision: "confirm_basis" | "hide"; basisNote?: string | undefined; version: number },
  meta: Meta,
) {
  assertCan(ctx, "consent_review.decide");
  if (input.decision === "confirm_basis" && !noteOk(input.basisNote))
    throw ValidationError([{ path: "basisNote", message: "Ghi chú căn cứ từ 10 đến 300 ký tự" }]);
  const studentId = await editableByManagerOrLead(deps, ctx, id);
  return inStudentTx(deps, ctx, async (trx) => {
    const row = await trx
      .selectFrom("student_profile_items")
      .selectAll()
      .where("id", "=", id)
      .executeTakeFirst();
    if (!row) throw NotFoundError();
    if (row.consent_review_status !== "needs_review")
      throw InvalidTransitionError("Mục không ở trạng thái Cần rà soát");
    if (input.decision === "confirm_basis" && !row.essential_safety)
      throw InvalidTransitionError("Chỉ xác nhận căn cứ cho lưu ý an toàn thiết yếu");
    const set =
      input.decision === "confirm_basis"
        ? {
            consent_review_status: "basis_confirmed",
            safety_basis_confirmed_by: ctx.userId,
            safety_basis_confirmed_at: deps.clock.now(),
            safety_basis_note: input.basisNote!.trim(),
          }
        : { consent_review_status: "closed_hidden" };
    const res = await trx
      .updateTable("student_profile_items")
      .set({ ...set, updated_by: ctx.userId, version: input.version + 1 })
      .where("id", "=", id)
      .where("version", "=", input.version)
      .executeTakeFirst();
    if (Number(res.numUpdatedRows) !== 1) throw VersionConflictError();
    await auditStudent(trx, ctx, meta, "student.profile.consent_review_decided", studentId, {
      itemId: id,
      itemKind: row.kind,
      decision: input.decision,
      version: input.version + 1,
    });
    const saved = await trx
      .selectFrom("student_profile_items")
      .selectAll()
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    return toItemView(saved, ctx)!;
  });
}
