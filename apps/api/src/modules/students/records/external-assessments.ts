import type {
  CorrectExternalAssessmentRequest,
  CreateExternalAssessmentRequest,
  ExternalAssessmentDetail,
  ExternalAssessmentMeta,
  StudentDocument,
  UnverifiableExternalAssessmentRequest,
  VerifyExternalAssessmentRequest,
} from "@sea/contracts";
import { type Transaction, sql } from "kysely";
import type { z } from "zod";
import type { DB } from "../../../db/types.ts";
import { NotFoundError, ValidationError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit } from "../../audit/index.ts";
import { can, type TenantContext } from "../../authz/index.ts";
import { assertProcessing } from "../../consent/index.ts";
import { assertStudentLevel, getStudentLevels } from "../access/assert.ts";
import type { AccessLevel } from "../access/levels.ts";
import { claimViewMark } from "../access/view-marks.ts";
import { assertCan, InvalidTransitionError, todayOf, isoDate } from "../core/tx.ts";
import { appendTimelineEvent } from "../timeline/timeline.ts";
import { currentSessionFor } from "../access/sensitive-access.ts";
import { revokeRecommendationsOf } from "./shared-recommendations.ts";
import { type Deps, type Meta, inRecordsTx, iso, SecondVerifierRequiredError } from "./tx.ts";

/**
 * External assessments (T091, FR-031 → FR-037, FR-033; data-model §2.7, §3.2).
 * - Stored verbatim; the system never generates, suggests, normalises or edits a result (FR-032). A verified record
 *   is immutable (trigger `ea_verifier_guard` / `ea_contents_immutable`); a correction is a NEW record (`corrects_id`)
 *   that needs verification again; a new examination replaces a verified record (`supersedes`).
 * - A diagnosis is recorded only as provided by the guardian (Constitution I; also a CHECK).
 * - Writers with S3M only (owner, branch manager, consulting specialist before opening with a reason) can create:
 *   content is written WITHOUT RETURNING and never read back without S3 (data-model §3.2).
 * - Metadata needs S3M (`s3.read_meta`); content needs S3: lead specialist, or a valid access-with-reason session.
 * - Every content view is audited (`student.s3.content_viewed`); metadata views are aggregated per 15 minutes.
 */
type CreateInput = z.infer<typeof CreateExternalAssessmentRequest>;
type CorrectInput = z.infer<typeof CorrectExternalAssessmentRequest>;
type ContentInput = CreateInput["content"];

const META_COLUMNS = [
  "ea.id",
  "ea.student_id",
  "ea.record_type",
  "ea.specialty",
  "ea.facility_name",
  "ea.facility_type",
  "ea.examined_on",
  "ea.provided_by",
  "ea.verification_status",
  "ea.verified_by",
  "ea.verified_at",
  "ea.verification_document_type",
  "ea.corrects_id",
  "ea.superseded_by_id",
  "ea.created_by",
  "ea.created_at",
  "ea.version",
] as const;

function metaQuery(trx: Transaction<DB>) {
  return trx
    .selectFrom("external_assessments as ea")
    .innerJoin("users as cu", "cu.id", "ea.created_by")
    .leftJoin("users as vu", "vu.id", "ea.verified_by")
    .select([...META_COLUMNS, "cu.display_name as created_by_name", "vu.display_name as verified_by_name"]);
}
type MetaRow = Awaited<ReturnType<ReturnType<typeof metaQuery>["executeTakeFirstOrThrow"]>>;

function toMeta(r: MetaRow): ExternalAssessmentMeta {
  return {
    id: r.id,
    recordType: r.record_type as ExternalAssessmentMeta["recordType"],
    ...(r.specialty ? { specialty: r.specialty as NonNullable<ExternalAssessmentMeta["specialty"]> } : {}),
    facilityName: r.facility_name,
    facilityType: r.facility_type as ExternalAssessmentMeta["facilityType"],
    examinedOn: isoDate(r.examined_on)!,
    providedBy: r.provided_by as ExternalAssessmentMeta["providedBy"],
    sourceCode: "N1_EXTERNAL_PROFESSIONAL",
    verificationStatus: r.verification_status as ExternalAssessmentMeta["verificationStatus"],
    ...(r.verified_by_name ? { verifiedByName: r.verified_by_name } : {}),
    ...(r.verified_at ? { verifiedAt: iso(r.verified_at)! } : {}),
    ...(r.verification_document_type
      ? { verificationDocumentType: r.verification_document_type as "original" | "certified_copy" }
      : {}),
    ...(r.corrects_id ? { correctsId: r.corrects_id } : {}),
    ...(r.superseded_by_id ? { supersededById: r.superseded_by_id } : {}),
    createdByName: r.created_by_name,
    createdAt: iso(r.created_at)!,
    version: r.version,
  };
}

async function branchOf(trx: Transaction<DB>, studentId: string): Promise<string | null> {
  const s = await trx
    .selectFrom("students")
    .select("current_branch_id")
    .where("id", "=", studentId)
    .executeTakeFirst();
  return s?.current_branch_id ?? null;
}

function checkTypeRules(i: { recordType: string; specialty?: string | undefined; providedBy: string }) {
  if (i.recordType === "diagnosis" && i.providedBy !== "guardian")
    throw ValidationError([
      { path: "providedBy", message: "Hồ sơ chẩn đoán chỉ ghi nhận từ tài liệu do người giám hộ cung cấp" },
    ]);
  if ((i.recordType === "specialty_assessment") !== (i.specialty !== undefined))
    throw ValidationError([{ path: "specialty", message: "Chọn chuyên ngành cho đánh giá chuyên ngành" }]);
}

/** Students' id of an assessment visible to the caller (S3M under RLS), else 404. */
export async function assessmentStudent(
  deps: Deps,
  ctx: TenantContext,
  assessmentId: string,
): Promise<string> {
  const r = await inRecordsTx(deps, ctx, (trx) =>
    trx
      .selectFrom("external_assessments")
      .select("student_id")
      .where("id", "=", assessmentId)
      .executeTakeFirst(),
  );
  if (!r) throw NotFoundError();
  return r.student_id;
}

async function insertContent(
  trx: Transaction<DB>,
  ctx: TenantContext,
  assessmentId: string,
  studentId: string,
  c: ContentInput,
): Promise<void> {
  // No RETURNING: a writer with S3M only may insert but never read the content back (data-model §3.2).
  await trx
    .insertInto("external_assessment_contents")
    .values({
      assessment_id: assessmentId,
      organization_id: ctx.organizationId,
      student_id: studentId,
      verbatim_result: c.verbatimResult,
      is_partial_transcription: c.isPartialTranscription ?? false,
      recommendations_original: c.recommendationsOriginal ?? null,
      tool_name: c.toolName || null,
      classification_code: c.classificationCode || null,
      center_specialist_note: c.centerSpecialistNote ?? null,
    })
    .execute();
}

async function linkDocuments(
  trx: Transaction<DB>,
  ctx: TenantContext,
  assessmentId: string,
  studentId: string,
  ids: readonly string[],
): Promise<void> {
  if (ids.length === 0) return;
  // The trigger ea_documents_link_guard (0025) checks same child + organization + S3 type + not deleted.
  await trx
    .insertInto("external_assessment_documents")
    .values(
      [...new Set(ids)].map((document_id) => ({
        assessment_id: assessmentId,
        document_id,
        organization_id: ctx.organizationId,
        student_id: studentId,
      })),
    )
    .execute();
}

async function audit(
  trx: Transaction<DB>,
  ctx: TenantContext,
  meta: Meta,
  action: string,
  studentId: string,
  branchId: string | null,
  after: Record<string, unknown>,
): Promise<void> {
  await recordAudit(trx, {
    organizationId: ctx.organizationId,
    branchId,
    actorType: "user",
    actorUserId: ctx.userId,
    action,
    targetType: "student",
    targetId: studentId,
    outcome: "success",
    after,
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
}

/** Latest verified record per type, ignoring records that have a VERIFIED correction (FR-037). */
function summaryOf(items: ExternalAssessmentMeta[]) {
  const corrected = new Set(
    items.filter((i) => i.correctsId && i.verificationStatus === "verified").map((i) => i.correctsId!),
  );
  const out = new Map<
    string,
    {
      recordType: ExternalAssessmentMeta["recordType"];
      assessmentId: string;
      facilityName: string;
      examinedOn: string;
    }
  >();
  for (const i of items) {
    if (i.verificationStatus !== "verified" || corrected.has(i.id) || out.has(i.recordType)) continue;
    out.set(i.recordType, {
      recordType: i.recordType,
      assessmentId: i.id,
      facilityName: i.facilityName,
      examinedOn: i.examinedOn,
    });
  }
  return [...out.values()];
}

export async function listExternalAssessments(deps: Deps, ctx: TenantContext, studentId: string, meta: Meta) {
  assertCan(ctx, "s3.read_meta");
  await assertStudentLevel(deps.db, ctx, studentId, "S3M");
  const levels = await getStudentLevels(deps.db, ctx, studentId);
  return inRecordsTx(deps, ctx, async (trx) => {
    const rows = await metaQuery(trx)
      .where("ea.student_id", "=", studentId)
      .orderBy("ea.examined_on", "desc")
      .orderBy("ea.created_at", "desc")
      .execute();
    const items = rows.map(toMeta);
    if (await claimViewMark(trx, ctx, studentId, "external_records", deps.clock.now()))
      await audit(trx, ctx, meta, "student.s3.meta_viewed", studentId, await branchOf(trx, studentId), {
        section: "external_records",
      });
    const session = await currentSessionFor(trx, ctx, studentId);
    return {
      items,
      summary: summaryOf(items),
      sensitiveAccess: {
        active: !!session && levels.has("S3"),
        ...(session ? { expiresAt: session.expiresAt } : {}),
        canOpen:
          can(ctx, "sensitive_access.open").allowed &&
          !levels.has("S3") &&
          (await mayOpenWithReason(trx, ctx, studentId)),
      },
    };
  });
}

/** FQ-2: owner / branch manager (scope already checked by S3M) or consulting specialist of THIS child. */
export async function mayOpenWithReason(
  trx: Transaction<DB>,
  ctx: TenantContext,
  studentId: string,
): Promise<boolean> {
  if (ctx.activeRole === "owner" || ctx.activeRole === "branch_manager") return true;
  if (ctx.activeRole !== "specialist") return false;
  const r = (
    await sql<{
      ok: boolean;
    }>`select app_has_care_role(${studentId}::uuid, 'consulting_specialist') as ok`.execute(trx)
  ).rows[0];
  return r?.ok === true;
}

async function isLeadSpecialist(
  trx: Transaction<DB>,
  ctx: TenantContext,
  studentId: string,
): Promise<boolean> {
  if (ctx.activeRole !== "specialist") return false;
  const r = (
    await sql<{ ok: boolean }>`select app_has_care_role(${studentId}::uuid, 'lead_specialist') as ok`.execute(
      trx,
    )
  ).rows[0];
  return r?.ok === true;
}
export { isLeadSpecialist };

async function secondVerifierRequired(trx: Transaction<DB>, orgId: string): Promise<boolean> {
  const s = await trx
    .selectFrom("student_org_settings")
    .select("second_verifier_required")
    .where("organization_id", "=", orgId)
    .executeTakeFirst();
  return s?.second_verifier_required ?? true;
}

export async function createExternalAssessment(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
  input: CreateInput,
  meta: Meta,
): Promise<ExternalAssessmentMeta> {
  assertCan(ctx, "s3.create");
  await assertStudentLevel(deps.db, ctx, studentId, "S3M");
  checkTypeRules(input);
  if (input.examinedOn > todayOf(deps.clock.now()))
    throw ValidationError([{ path: "examinedOn", message: "Ngày khám không được sau hôm nay" }]);
  if (input.supersedesId) await assertStudentLevel(deps.db, ctx, studentId, "S3");
  await assertProcessing(deps.db, ctx, studentId, "M2_HEALTH_RECORD");
  const id = newId();
  return inRecordsTx(deps, ctx, async (trx) => {
    const branchId = await branchOf(trx, studentId);
    let old: MetaRow | undefined;
    if (input.supersedesId) {
      old = await metaQuery(trx).where("ea.id", "=", input.supersedesId).executeTakeFirst();
      if (!old || old.student_id !== studentId) throw NotFoundError();
      if (old.verification_status !== "verified")
        throw InvalidTransitionError("Chỉ thay thế được hồ sơ đã xác minh");
    }
    await trx
      .insertInto("external_assessments")
      .values({
        id,
        organization_id: ctx.organizationId,
        student_id: studentId,
        record_type: input.recordType,
        specialty: input.specialty ?? null,
        facility_name: input.facilityName,
        facility_type: input.facilityType,
        examined_on: input.examinedOn,
        provided_by: input.providedBy,
        created_by: ctx.userId,
      })
      .execute();
    await insertContent(trx, ctx, id, studentId, input.content);
    await linkDocuments(trx, ctx, id, studentId, input.documentIds ?? []);
    await audit(trx, ctx, meta, "student.s3.created", studentId, branchId, {
      assessmentId: id,
      recordType: input.recordType,
    });
    await appendTimelineEvent(trx, ctx, {
      type: "student.assessment.added",
      studentId,
      occurredOn: input.examinedOn,
      source: "N1_EXTERNAL_PROFESSIONAL",
      refType: "external_assessment",
      refId: id,
      params: { recordType: input.recordType },
    });
    if (old) {
      await trx
        .updateTable("external_assessments")
        .set((eb) => ({
          verification_status: "superseded",
          superseded_by_id: id,
          version: eb("version", "+", 1),
        }))
        .where("id", "=", old.id)
        .execute();
      await revokeRecommendationsOf(trx, ctx, meta, old.id, "source_superseded");
      await audit(trx, ctx, meta, "student.s3.superseded", studentId, branchId, {
        assessmentId: old.id,
        recordType: old.record_type,
      });
      await appendTimelineEvent(trx, ctx, {
        type: "student.assessment.superseded",
        studentId,
        occurredOn: todayOf(deps.clock.now()),
        source: "SYSTEM",
        refType: "external_assessment",
        refId: old.id,
        params: { recordType: old.record_type },
      });
    }
    return toMeta(await metaQuery(trx).where("ea.id", "=", id).executeTakeFirstOrThrow());
  });
}

export async function getExternalAssessment(
  deps: Deps,
  ctx: TenantContext,
  assessmentId: string,
  meta: Meta,
): Promise<ExternalAssessmentDetail> {
  assertCan(ctx, "s3.read_meta");
  const studentId = await assessmentStudent(deps, ctx, assessmentId);
  await assertStudentLevel(deps.db, ctx, studentId, "S3M");
  const levels: ReadonlySet<AccessLevel> = await getStudentLevels(deps.db, ctx, studentId);
  return inRecordsTx(deps, ctx, async (trx) => {
    const row = await metaQuery(trx).where("ea.id", "=", assessmentId).executeTakeFirst();
    if (!row) throw NotFoundError();
    const base = toMeta(row);
    const lead = await isLeadSpecialist(trx, ctx, studentId);
    const detail: ExternalAssessmentDetail = {
      ...base,
      canVerify:
        levels.has("S3") &&
        can(ctx, "s3.verify").allowed &&
        row.verification_status === "unverified" &&
        !(row.created_by === ctx.userId && (await secondVerifierRequired(trx, ctx.organizationId))),
      canShareRecommendation:
        levels.has("S3") &&
        lead &&
        can(ctx, "s3.share_recommendation").allowed &&
        row.verification_status === "verified",
    };
    if (!levels.has("S3")) return { ...detail, contentLocked: "reason_required" };
    const c = await trx
      .selectFrom("external_assessment_contents")
      .selectAll()
      .where("assessment_id", "=", assessmentId)
      .executeTakeFirst();
    const correction = row.corrects_id
      ? await trx
          .selectFrom("external_assessments")
          .select("correction_reason")
          .where("id", "=", assessmentId)
          .executeTakeFirst()
      : undefined;
    const docs = await trx
      .selectFrom("external_assessment_documents as l")
      .innerJoin("student_documents as d", "d.id", "l.document_id")
      .innerJoin("file_objects as f", "f.id", "d.file_object_id")
      .innerJoin("users as u", "u.id", "d.uploaded_by")
      .select([
        "d.id",
        "d.doc_type",
        "d.display_name",
        "d.created_at",
        "f.scan_status",
        "u.display_name as uploader",
      ])
      .where("l.assessment_id", "=", assessmentId)
      .where("d.deleted_at", "is", null)
      .execute();
    await audit(trx, ctx, meta, "student.s3.content_viewed", studentId, await branchOf(trx, studentId), {
      assessmentId,
    });
    return {
      ...detail,
      ...(c
        ? {
            content: {
              verbatimResult: c.verbatim_result,
              isPartialTranscription: c.is_partial_transcription,
              ...(c.recommendations_original ? { recommendationsOriginal: c.recommendations_original } : {}),
              ...(c.tool_name ? { toolName: c.tool_name } : {}),
              ...(c.classification_code ? { classificationCode: c.classification_code } : {}),
              ...(c.center_specialist_note ? { centerSpecialistNote: c.center_specialist_note } : {}),
              ...(correction?.correction_reason ? { correctionReason: correction.correction_reason } : {}),
            },
          }
        : {}),
      documents: docs.map((d): StudentDocument => ({
        id: d.id,
        docType: d.doc_type as StudentDocument["docType"],
        displayName: d.display_name,
        scanStatus: (d.scan_status === "not_required"
          ? "clean"
          : d.scan_status) as StudentDocument["scanStatus"],
        uploadedByName: d.uploader,
        uploadedAt: iso(d.created_at)!,
      })),
    };
  });
}

/** Verification (FR-034, FR-035): lead specialist, or owner / consulting specialist with a reason session (S3). */
export async function verifyExternalAssessment(
  deps: Deps,
  ctx: TenantContext,
  assessmentId: string,
  input: z.infer<typeof VerifyExternalAssessmentRequest>,
  meta: Meta,
): Promise<ExternalAssessmentMeta> {
  return decide(deps, ctx, assessmentId, meta, async (trx, row, studentId, branchId) => {
    if (row.created_by === ctx.userId && (await secondVerifierRequired(trx, ctx.organizationId)))
      throw SecondVerifierRequiredError();
    await trx
      .updateTable("external_assessments")
      .set((eb) => ({
        verification_status: "verified",
        verified_by: ctx.userId,
        verified_at: deps.clock.now(),
        verification_document_type: input.documentType,
        verification_note: input.note || null,
        version: eb("version", "+", 1),
      }))
      .where("id", "=", assessmentId)
      .execute();
    await audit(trx, ctx, meta, "student.s3.verified", studentId, branchId, {
      assessmentId,
      recordType: row.record_type,
    });
    await appendTimelineEvent(trx, ctx, {
      type: "student.assessment.verified",
      studentId,
      occurredOn: todayOf(deps.clock.now()),
      source: "SYSTEM",
      refType: "external_assessment",
      refId: assessmentId,
      params: { recordType: row.record_type },
    });
  });
}

export async function markUnverifiable(
  deps: Deps,
  ctx: TenantContext,
  assessmentId: string,
  input: z.infer<typeof UnverifiableExternalAssessmentRequest>,
  meta: Meta,
): Promise<ExternalAssessmentMeta> {
  return decide(deps, ctx, assessmentId, meta, async (trx, row, studentId, branchId) => {
    await trx
      .updateTable("external_assessments")
      .set((eb) => ({
        verification_status: "unverifiable",
        verification_note: input.note,
        version: eb("version", "+", 1),
      }))
      .where("id", "=", assessmentId)
      .execute();
    await audit(trx, ctx, meta, "student.s3.unverifiable", studentId, branchId, {
      assessmentId,
      recordType: row.record_type,
    });
  });
}

async function decide(
  deps: Deps,
  ctx: TenantContext,
  assessmentId: string,
  _meta: Meta,
  fn: (trx: Transaction<DB>, row: MetaRow, studentId: string, branchId: string | null) => Promise<void>,
): Promise<ExternalAssessmentMeta> {
  assertCan(ctx, "s3.verify");
  const studentId = await assessmentStudent(deps, ctx, assessmentId);
  await assertStudentLevel(deps.db, ctx, studentId, "S3");
  return inRecordsTx(deps, ctx, async (trx) => {
    const row = await metaQuery(trx).where("ea.id", "=", assessmentId).forUpdate("ea").executeTakeFirst();
    if (!row) throw NotFoundError();
    if (row.verification_status !== "unverified")
      throw InvalidTransitionError("Hồ sơ đã được xử lý xác minh trước đó");
    await fn(trx, row, studentId, await branchOf(trx, studentId));
    return toMeta(await metaQuery(trx).where("ea.id", "=", assessmentId).executeTakeFirstOrThrow());
  });
}

/** Correction (FR-036): a NEW unverified record that keeps the old one; shared recommendations of the old revoked. */
export async function correctExternalAssessment(
  deps: Deps,
  ctx: TenantContext,
  assessmentId: string,
  input: CorrectInput,
  meta: Meta,
): Promise<ExternalAssessmentMeta> {
  assertCan(ctx, "s3.create");
  const studentId = await assessmentStudent(deps, ctx, assessmentId);
  await assertStudentLevel(deps.db, ctx, studentId, "S3");
  await assertProcessing(deps.db, ctx, studentId, "M2_HEALTH_RECORD");
  const id = newId();
  return inRecordsTx(deps, ctx, async (trx) => {
    const old = await metaQuery(trx).where("ea.id", "=", assessmentId).executeTakeFirst();
    if (!old) throw NotFoundError();
    if (old.verification_status === "superseded")
      throw InvalidTransitionError("Hồ sơ đã được thay thế; hãy đính chính hồ sơ mới");
    const branchId = await branchOf(trx, studentId);
    await trx
      .insertInto("external_assessments")
      .values({
        id,
        organization_id: ctx.organizationId,
        student_id: studentId,
        record_type: old.record_type,
        specialty: old.specialty,
        facility_name: old.facility_name,
        facility_type: old.facility_type,
        examined_on: isoDate(old.examined_on)!,
        provided_by: old.provided_by,
        corrects_id: old.id,
        correction_reason: input.reason,
        created_by: ctx.userId,
      })
      .execute();
    await insertContent(trx, ctx, id, studentId, input.content);
    await linkDocuments(trx, ctx, id, studentId, input.documentIds ?? []);
    await revokeRecommendationsOf(trx, ctx, meta, old.id, "source_corrected");
    await audit(trx, ctx, meta, "student.s3.corrected", studentId, branchId, {
      assessmentId: id,
      recordType: old.record_type,
    });
    await appendTimelineEvent(trx, ctx, {
      type: "student.assessment.corrected",
      studentId,
      occurredOn: todayOf(deps.clock.now()),
      source: "N1_EXTERNAL_PROFESSIONAL",
      refType: "external_assessment",
      refId: id,
      params: { recordType: old.record_type },
    });
    return toMeta(await metaQuery(trx).where("ea.id", "=", id).executeTakeFirstOrThrow());
  });
}

/** Verified records only (FR-037, data contract for 004): metadata + recommendations for callers with S3. */
export async function listVerifiedForPlanning(trx: Transaction<DB>, studentId: string) {
  const rows = await metaQuery(trx)
    .where("ea.student_id", "=", studentId)
    .where("ea.verification_status", "=", "verified")
    .orderBy("ea.examined_on", "desc")
    .execute();
  return summaryOf(rows.map(toMeta));
}
