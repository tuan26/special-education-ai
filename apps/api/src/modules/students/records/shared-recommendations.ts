import type { SharedRecommendation } from "@sea/contracts";
import { createHash } from "node:crypto";
import { type Transaction, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import { NotFoundError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit } from "../../audit/index.ts";
import type { TenantContext } from "../../authz/index.ts";
import { assertProcessing } from "../../consent/index.ts";
import { assertStudentLevel, getStudentLevels } from "../access/assert.ts";
import { recordStudentView } from "../access/view-marks.ts";
import { assertCan, ConflictError, VersionConflictError, isoDate } from "../core/tx.ts";
import {
  type Deps,
  type Meta,
  ConfirmationRequiredError,
  SourceChangedError,
  SourceNotVerifiedError,
  inRecordsTx,
  iso,
} from "./tx.ts";

/**
 * Recommendations shared with teachers (T093, FR-033c; founder FQ-7).
 * - Only the LEAD specialist of the child shares or edits, only from a VERIFIED record, after confirming the edited
 *   text does not distort the professional content (`confirmFaithful`, else 422 confirmation_required).
 * - The shared row keeps the link to its source: assessment id, `source_version` (= the record's version when saved)
 *   and the SHA-256 of the original recommendations; a source that changed since the screen was opened → 409
 *   source_changed. Every save writes a revision (history) and an audit event.
 * - Teachers read the text with "Theo [cơ sở], ngày …" only; `source` is returned to S3M holders.
 * - Revoked automatically when the source is corrected / superseded (here) or when M2 is withdrawn
 *   (records/withdrawal-followup.ts through the definer function, D-35).
 */
type RevokeReason = "manual" | "source_corrected" | "source_superseded" | "consent_withdrawn";

const sha256 = (s: string | null | undefined) =>
  createHash("sha256")
    .update(s ?? "", "utf8")
    .digest();

async function assertLead(trx: Transaction<DB>, studentId: string): Promise<void> {
  const ok = (
    await sql<{ ok: boolean }>`select app_has_care_role(${studentId}::uuid, 'lead_specialist') as ok`.execute(
      trx,
    )
  ).rows[0]?.ok;
  if (!ok) throw NotFoundError();
}

async function audit(
  trx: Transaction<DB>,
  ctx: TenantContext,
  meta: Meta,
  action: string,
  studentId: string,
  after: Record<string, unknown>,
) {
  const s = await trx
    .selectFrom("students")
    .select("current_branch_id")
    .where("id", "=", studentId)
    .executeTakeFirst();
  await recordAudit(trx, {
    organizationId: ctx.organizationId,
    branchId: s?.current_branch_id ?? null,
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

async function revision(
  trx: Transaction<DB>,
  ctx: TenantContext,
  rec: { id: string; student_id: string },
  revisionNo: number,
  snapshot: Record<string, unknown>,
) {
  await trx
    .insertInto("record_revisions")
    .values({
      id: newId(),
      organization_id: ctx.organizationId,
      student_id: rec.student_id,
      target_type: "shared_recommendation",
      target_id: rec.id,
      revision_no: revisionNo,
      sensitivity: "S2",
      snapshot: JSON.stringify(snapshot),
      source_code: "N1_EXTERNAL_PROFESSIONAL",
      changed_by: ctx.userId,
    })
    .execute();
}

async function sourceOf(trx: Transaction<DB>, assessmentId: string) {
  const ea = await trx
    .selectFrom("external_assessments as ea")
    .leftJoin("external_assessment_contents as c", "c.assessment_id", "ea.id")
    .select([
      "ea.id",
      "ea.student_id",
      "ea.verification_status",
      "ea.version",
      "ea.facility_name",
      "ea.examined_on",
      "c.recommendations_original",
    ])
    .where("ea.id", "=", assessmentId)
    .executeTakeFirst();
  if (!ea) throw NotFoundError();
  return ea;
}

export async function shareRecommendation(
  deps: Deps,
  ctx: TenantContext,
  assessmentId: string,
  studentId: string,
  input: { text: string; sourceVersion: number; confirmFaithful?: boolean | undefined },
  meta: Meta,
): Promise<SharedRecommendation> {
  assertCan(ctx, "s3.share_recommendation");
  await assertStudentLevel(deps.db, ctx, studentId, "S3");
  if (input.confirmFaithful !== true) throw ConfirmationRequiredError();
  await assertProcessing(deps.db, ctx, studentId, "M2_HEALTH_RECORD");
  return inRecordsTx(deps, ctx, async (trx) => {
    await assertLead(trx, studentId);
    const ea = await sourceOf(trx, assessmentId);
    if (ea.verification_status !== "verified") throw SourceNotVerifiedError();
    if (ea.version !== input.sourceVersion) throw SourceChangedError();
    const open = await trx
      .selectFrom("shared_recommendations")
      .select("id")
      .where("assessment_id", "=", assessmentId)
      .where("revoked_at", "is", null)
      .executeTakeFirst();
    if (open) throw ConflictError("Khuyến nghị của hồ sơ này đã được chia sẻ; hãy sửa bản đang chia sẻ");
    const id = newId();
    const now = deps.clock.now();
    await trx
      .insertInto("shared_recommendations")
      .values({
        id,
        organization_id: ctx.organizationId,
        student_id: studentId,
        assessment_id: assessmentId,
        text: input.text.trim(),
        facility_name: ea.facility_name,
        examined_on: isoDate(ea.examined_on)!,
        source_version: ea.version,
        source_recommendations_sha256: sha256(ea.recommendations_original),
        confirmed_faithful_at: now,
        shared_by: ctx.userId,
      })
      .execute();
    await revision(trx, ctx, { id, student_id: studentId }, 1, {
      text: input.text.trim(),
      sourceVersion: ea.version,
    });
    await audit(trx, ctx, meta, "student.recommendation.shared", studentId, {
      recommendationId: id,
      assessmentId,
      version: ea.version,
    });
    return loadOne(trx, id, true);
  });
}

async function loadRec(trx: Transaction<DB>, id: string) {
  const r = await trx
    .selectFrom("shared_recommendations")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();
  if (!r) throw NotFoundError();
  return r;
}

async function loadOne(trx: Transaction<DB>, id: string, withSource: boolean): Promise<SharedRecommendation> {
  return toView(await loadRec(trx, id), withSource);
}

function toView(
  r: {
    id: string;
    text: string;
    facility_name: string;
    examined_on: Date | string;
    shared_at: Date;
    version: number;
    assessment_id: string;
    source_version: number;
  },
  withSource: boolean,
): SharedRecommendation {
  return {
    id: r.id,
    text: r.text,
    facilityName: r.facility_name,
    examinedOn: isoDate(r.examined_on)!,
    sharedAt: iso(r.shared_at)!,
    version: r.version,
    ...(withSource ? { source: { assessmentId: r.assessment_id, sourceVersion: r.source_version } } : {}),
  };
}

/** Student of a shared recommendation visible to the caller (S2, M2 not withdrawn), else 404. */
export async function recommendationStudent(deps: Deps, ctx: TenantContext, id: string): Promise<string> {
  const r = await inRecordsTx(deps, ctx, (trx) =>
    trx.selectFrom("shared_recommendations").select("student_id").where("id", "=", id).executeTakeFirst(),
  );
  if (!r) throw NotFoundError();
  return r.student_id;
}

export async function updateSharedRecommendation(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  input: {
    text: string;
    version: number;
    sourceVersion?: number | undefined;
    confirmFaithful?: boolean | undefined;
  },
  meta: Meta,
): Promise<SharedRecommendation> {
  assertCan(ctx, "s3.share_recommendation");
  const studentId = await recommendationStudent(deps, ctx, id);
  await assertStudentLevel(deps.db, ctx, studentId, "S3");
  if (input.confirmFaithful !== true) throw ConfirmationRequiredError();
  return inRecordsTx(deps, ctx, async (trx) => {
    await assertLead(trx, studentId);
    const rec = await loadRec(trx, id);
    if (rec.revoked_at) throw ConflictError("Khuyến nghị đã bị thu hồi");
    if (rec.version !== input.version) throw VersionConflictError();
    const ea = await sourceOf(trx, rec.assessment_id);
    if (ea.verification_status !== "verified") throw SourceNotVerifiedError();
    if (input.sourceVersion !== undefined && input.sourceVersion !== ea.version) throw SourceChangedError();
    await trx
      .updateTable("shared_recommendations")
      .set({
        text: input.text.trim(),
        source_version: ea.version,
        source_recommendations_sha256: sha256(ea.recommendations_original),
        confirmed_faithful_at: deps.clock.now(),
        version: rec.version + 1,
      })
      .where("id", "=", id)
      .where("version", "=", rec.version)
      .execute();
    await revision(trx, ctx, rec, rec.version + 1, { text: input.text.trim(), sourceVersion: ea.version });
    await audit(trx, ctx, meta, "student.recommendation.updated", studentId, {
      recommendationId: id,
      version: rec.version + 1,
    });
    return loadOne(trx, id, true);
  });
}

export async function revokeSharedRecommendation(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  meta: Meta,
): Promise<void> {
  assertCan(ctx, "s3.share_recommendation");
  const studentId = await recommendationStudent(deps, ctx, id);
  await assertStudentLevel(deps.db, ctx, studentId, "S3");
  await inRecordsTx(deps, ctx, async (trx) => {
    await assertLead(trx, studentId);
    const rec = await loadRec(trx, id);
    if (rec.revoked_at) return;
    await trx
      .updateTable("shared_recommendations")
      .set({
        revoked_at: deps.clock.now(),
        revoked_by: ctx.userId,
        revoked_reason: "manual",
        version: rec.version + 1,
      })
      .where("id", "=", id)
      .execute();
    await audit(trx, ctx, meta, "student.recommendation.revoked", studentId, {
      recommendationId: id,
      reason: "manual",
    });
  });
}

/** Called from corrections / supersede (same transaction, caller has S3). */
export async function revokeRecommendationsOf(
  trx: Transaction<DB>,
  ctx: TenantContext,
  meta: Meta,
  assessmentId: string,
  reason: RevokeReason,
): Promise<void> {
  const open = await trx
    .selectFrom("shared_recommendations")
    .select(["id", "student_id", "version"])
    .where("assessment_id", "=", assessmentId)
    .where("revoked_at", "is", null)
    .execute();
  for (const r of open) {
    await trx
      .updateTable("shared_recommendations")
      .set({ revoked_at: new Date(), revoked_by: ctx.userId, revoked_reason: reason, version: r.version + 1 })
      .where("id", "=", r.id)
      .execute();
    await audit(trx, ctx, meta, "student.recommendation.revoked", r.student_id, {
      recommendationId: r.id,
      reason,
    });
  }
}

/** GET /students/{id}/shared-recommendations — teachers see text + facility + date; S3M holders also `source`. */
export async function listSharedRecommendations(deps: Deps, ctx: TenantContext, studentId: string) {
  assertCan(ctx, "shared_recommendation.read");
  await assertStudentLevel(deps.db, ctx, studentId, "S2");
  const levels = await getStudentLevels(deps.db, ctx, studentId);
  return inRecordsTx(deps, ctx, async (trx) => {
    const rows = await trx
      .selectFrom("shared_recommendations")
      .selectAll()
      .where("student_id", "=", studentId)
      .where("revoked_at", "is", null)
      .orderBy("examined_on", "desc")
      .orderBy("id", "desc")
      .execute();
    await recordStudentView(trx, ctx, {
      studentId,
      section: "shared_recommendations",
      now: deps.clock.now(),
    });
    return { items: rows.map((r) => toView(r, levels.has("S3M"))) };
  });
}

/** Revisions of a shared recommendation (history, FR-033c). */
export async function sharedRecommendationRevisions(trx: Transaction<DB>, id: string) {
  return trx
    .selectFrom("record_revisions")
    .select(["revision_no", "snapshot", "changed_at", "changed_by"])
    .where("target_type", "=", "shared_recommendation")
    .where("target_id", "=", id)
    .orderBy("revision_no")
    .execute();
}
