import type { Transaction } from "kysely";
import type { DB } from "../../../db/types.ts";
import { NotFoundError, ValidationError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import { can, type TenantContext } from "../../authz/index.ts";
import { assertProcessing } from "../../consent/index.ts";
import { assertStudentLevel } from "../access/assert.ts";
import { assertCan, inStudentTx, InvalidTransitionError, isoDate, todayOf } from "../core/tx.ts";
import { appendTimelineEvent } from "../timeline/timeline.ts";
import { isLeadSpecialist } from "./external-assessments.ts";
import { auditStudent } from "./revisions.ts";
import { type Deps, type Meta, iso } from "./tx.ts";

/**
 * Prior educational assessments (T107, FR-038a): S2, source always "Đánh giá giáo dục" (N2, also a CHECK), immutable
 * after saving (append-only trigger) — a change is a correction record pointing to the original. Created by the lead
 * specialist with consent M1. The optional file must be this child's "Hồ sơ học tập/giáo dục cũ" document (S2).
 * Boundary with 004: no intake assessment, no support-level scale; only the tool's NAME is stored.
 */
type Input = {
  assessor: string;
  assessedOn: string;
  toolName?: string | undefined;
  summary: string;
  isVerbatim?: boolean | undefined;
  documentId?: string | undefined;
};

export async function loadPriorAssessments(trx: Transaction<DB>, studentId: string) {
  const rows = await trx
    .selectFrom("prior_educational_assessments as p")
    .leftJoin("users as u", "u.id", "p.created_by")
    .selectAll("p")
    .select("u.display_name")
    .where("p.student_id", "=", studentId)
    .orderBy("p.assessed_on", "desc")
    .orderBy("p.created_at", "desc")
    .execute();
  const correctedBy = new Map(rows.filter((r) => r.corrects_id).map((r) => [r.corrects_id!, r.id]));
  return rows.map((r) => ({
    id: r.id,
    assessor: r.assessor,
    assessedOn: isoDate(r.assessed_on)!,
    ...(r.tool_name ? { toolName: r.tool_name } : {}),
    summary: r.summary,
    isVerbatim: r.is_verbatim,
    sourceCode: "N2_EDUCATIONAL_ASSESSMENT" as const,
    ...(r.document_id ? { documentId: r.document_id } : {}),
    ...(r.corrects_id ? { correctsId: r.corrects_id } : {}),
    ...(r.correction_reason ? { correctionReason: r.correction_reason } : {}),
    ...(correctedBy.has(r.id) ? { correctedById: correctedBy.get(r.id)! } : {}),
    ...(r.display_name ? { createdByName: r.display_name } : {}),
    createdAt: iso(r.created_at)!,
  }));
}

export async function listPriorAssessments(deps: Deps, ctx: TenantContext, studentId: string) {
  if (!can(ctx, "profile.read").allowed) throw NotFoundError();
  await assertStudentLevel(deps.db, ctx, studentId, "S2");
  return inStudentTx(deps, ctx, async (trx) => ({
    items: await loadPriorAssessments(trx, studentId),
    canCreate: can(ctx, "prior_assessment.create").allowed && (await isLeadSpecialist(trx, ctx, studentId)),
  }));
}

async function insert(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
  input: Input,
  meta: Meta,
  correction?: { correctsId: string; reason: string },
) {
  assertCan(ctx, "prior_assessment.create");
  await assertStudentLevel(deps.db, ctx, studentId, "S2");
  if (input.assessedOn > todayOf(deps.clock.now()))
    throw ValidationError([{ path: "assessedOn", message: "Ngày đánh giá không được sau hôm nay" }]);
  await assertProcessing(deps.db, ctx, studentId, "M1_EDUCATION_RECORD");
  return inStudentTx(deps, ctx, async (trx) => {
    if (!(await isLeadSpecialist(trx, ctx, studentId))) throw NotFoundError();
    if (input.documentId) {
      const doc = await trx
        .selectFrom("student_documents")
        .select("id")
        .where("id", "=", input.documentId)
        .where("student_id", "=", studentId)
        .where("doc_type", "=", "prior_education_record")
        .where("deleted_at", "is", null)
        .executeTakeFirst();
      if (!doc) throw ValidationError([{ path: "documentId", message: "Tài liệu không hợp lệ" }]);
    }
    if (correction) {
      const later = await trx
        .selectFrom("prior_educational_assessments")
        .select("id")
        .where("corrects_id", "=", correction.correctsId)
        .executeTakeFirst();
      if (later) throw InvalidTransitionError("Bản ghi đã có bản đính chính; hãy đính chính bản mới nhất");
    }
    const id = newId();
    await trx
      .insertInto("prior_educational_assessments")
      .values({
        id,
        organization_id: ctx.organizationId,
        student_id: studentId,
        assessor: input.assessor,
        assessed_on: input.assessedOn,
        tool_name: input.toolName || null,
        summary: input.summary,
        is_verbatim: input.isVerbatim ?? false,
        document_id: input.documentId ?? null,
        corrects_id: correction?.correctsId ?? null,
        correction_reason: correction?.reason ?? null,
        created_by: ctx.userId,
      })
      .execute();
    await auditStudent(trx, ctx, meta, "student.prior_assessment.created", studentId, {
      itemId: id,
      itemKind: correction ? "prior_assessment_correction" : "prior_assessment",
    });
    await appendTimelineEvent(trx, ctx, {
      type: "student.profile.updated",
      studentId,
      occurredOn: input.assessedOn,
      source: "N2_EDUCATIONAL_ASSESSMENT",
      refType: "prior_assessment",
      refId: id,
      params: { itemKind: "prior_assessment" },
    });
    return (await loadPriorAssessments(trx, studentId)).find((p) => p.id === id)!;
  });
}

export const createPriorAssessment = (
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
  input: Input,
  meta: Meta,
) => insert(deps, ctx, studentId, input, meta);

export async function priorAssessmentStudent(deps: Deps, ctx: TenantContext, id: string): Promise<string> {
  const studentId = await inStudentTx(
    deps,
    ctx,
    async (trx) =>
      (
        await trx
          .selectFrom("prior_educational_assessments")
          .select("student_id")
          .where("id", "=", id)
          .executeTakeFirst()
      )?.student_id,
  );
  if (!studentId) throw NotFoundError();
  return studentId;
}

export async function correctPriorAssessment(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  input: Input & { correctionReason: string },
  meta: Meta,
) {
  const studentId = await priorAssessmentStudent(deps, ctx, id);
  return insert(deps, ctx, studentId, input, meta, { correctsId: id, reason: input.correctionReason });
}
