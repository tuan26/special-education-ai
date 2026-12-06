import type { StudentDocType, StudentDocument } from "@sea/contracts";
import type { Readable } from "node:stream";
import { type Transaction, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { NotFoundError, ValidationError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit } from "../../audit/index.ts";
import { can, type TenantContext } from "../../authz/index.ts";
import { assertProcessing, type PurposeCode } from "../../consent/index.ts";
import { fileDownloadLink, registerFilePurpose, storeUploads } from "../../platform/index.ts";
import { assertStudentLevel, getStudentLevels } from "../access/assert.ts";
import type { AccessLevel } from "../access/levels.ts";
import { recordStudentView } from "../access/view-marks.ts";
import { assertCan, inStudentTx } from "../core/tx.ts";
import { DocumentInUseError } from "../records/tx.ts";
import { appendTimelineEvent } from "../timeline/timeline.ts";

/**
 * Child documents (T094, FR-050 → FR-055; data-model §2.8, §3.2).
 * - The document TYPE decides the sensitivity (generated column): S3 health documents, S2 education records / child
 *   work, S1 consent forms / administrative. Uploading needs `document.upload` + the level of that type (S3 types:
 *   S3M is enough to upload, data-model §3.2) + the consent purpose of the group (M2 for S3, M1 for S2).
 * - Files go through the registry purpose `student_document`: quarantine + ClamAV scan; only `clean` content can be
 *   downloaded (409 file_not_ready otherwise, FR-051a); images are re-encoded (EXIF/GPS removed).
 * - `canRead` = the document row is visible to the reader under RLS now (sensitivity among the reader's levels) and
 *   not deleted. Each download is audited (`student.document.downloaded`); links live ≤ 5 minutes (platform).
 * - Deleting is soft, with a reason; refused while the document is the basis of a verified record in effect (FR-053).
 */
type Deps = Pick<ServiceDeps, "db" | "clock" | "files" | "jobs">;
type Meta = { ip: string; requestId: string };

export const STUDENT_DOCUMENT_MAX_BYTES = 20 * 1024 * 1024;
const DOC_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/heic", "image/heif"];

const LEVEL_OF: Record<StudentDocType, AccessLevel> = {
  external_assessment: "S3",
  other_medical: "S3",
  prior_education_record: "S2",
  child_work: "S2",
  consent_form: "S1",
  administrative: "S1",
};
const PURPOSE_OF: Partial<Record<AccessLevel, PurposeCode>> = {
  S3: "M2_HEALTH_RECORD",
  S2: "M1_EDUCATION_RECORD",
};
const TIMELINE_OF: Record<string, string> = {
  S3: "student.health_document.added",
  S2: "student.work.added",
  S1: "student.document.added",
};

export function registerStudentDocumentPurpose(): void {
  registerFilePurpose("student_document", {
    maxBytes: STUDENT_DOCUMENT_MAX_BYTES,
    contentTypes: DOC_TYPES,
    scan: true,
    normalizeImages: true,
    auditDownload: false, // audited by downloadDocumentLink (student.document.downloaded, target = the child)
    async canRead(trx, ctx, file) {
      if (file.organization_id !== ctx.organizationId) return false;
      const doc = await trx
        .selectFrom("student_documents")
        .select("id")
        .where("file_object_id", "=", file.id)
        .where("organization_id", "=", ctx.organizationId)
        .where("doc_type", "<>", "student_photo")
        .where("deleted_at", "is", null)
        .executeTakeFirst();
      return !!doc;
    },
  });
}

/** Display name kept only inside the application: no path, no control characters, ≤ 120 characters. */
export function cleanDisplayName(name: string | undefined, fallback: string): string {
  const base = (name ?? "").split(/[\\/]/).pop() ?? "";
  const clean = [...base]
    .filter((ch) => ch.charCodeAt(0) >= 0x20 && ch.charCodeAt(0) !== 0x7f)
    .join("")
    .trim()
    .normalize("NFC")
    .slice(0, 120);
  return clean.length > 0 ? clean : fallback;
}

export async function uploadDocuments(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
  docType: StudentDocType,
  files: { bytes: Readable | Buffer; declaredName?: string }[],
  meta: Meta,
): Promise<{ items: { id: string; fileId: string; scanStatus: "pending" }[] }> {
  assertCan(ctx, "document.upload");
  const level = LEVEL_OF[docType];
  // S3 types: S3M suffices to upload (the uploader may not read it back without S3).
  await assertStudentLevel(deps.db, ctx, studentId, level === "S3" ? "S3M" : level);
  const purpose = PURPOSE_OF[level];
  if (purpose) await assertProcessing(deps.db, ctx, studentId, purpose);
  return inStudentTx(deps, ctx, async (trx) => {
    const refs = await storeUploads(deps, ctx, "student_document", files, { trx });
    const branch = await trx
      .selectFrom("students")
      .select("current_branch_id")
      .where("id", "=", studentId)
      .executeTakeFirst();
    const today = deps.clock.now().toISOString().slice(0, 10);
    const items = [];
    for (const [i, ref] of refs.entries()) {
      const id = newId();
      // No RETURNING: an S3 document uploaded with S3M is not readable back by its uploader (data-model §3.2).
      await trx
        .insertInto("student_documents")
        .values({
          id,
          organization_id: ctx.organizationId,
          student_id: studentId,
          doc_type: docType,
          file_object_id: ref.id,
          display_name: cleanDisplayName(files[i]?.declaredName, `Tài liệu ${i + 1}`),
          uploaded_by: ctx.userId,
        })
        .execute();
      await recordAudit(trx, {
        organizationId: ctx.organizationId,
        branchId: branch?.current_branch_id ?? null,
        actorType: "user",
        actorUserId: ctx.userId,
        action: "student.document.uploaded",
        targetType: "student",
        targetId: studentId,
        outcome: "success",
        after: { documentId: id, docType, fileId: ref.id },
        ipAddress: meta.ip,
        requestId: meta.requestId,
      });
      await appendTimelineEvent(trx, ctx, {
        type: TIMELINE_OF[level]!,
        studentId,
        occurredOn: today,
        source: "SYSTEM",
        refType: "student_document",
        refId: id,
        params: { docType },
      });
      items.push({ id, fileId: ref.id, scanStatus: "pending" as const });
    }
    return { items };
  });
}

const inUseExpr = sql<boolean>`exists (select 1 from external_assessment_documents l
  join external_assessments ea on ea.id = l.assessment_id
  where l.document_id = d.id and ea.verification_status = 'verified')`;

export async function listDocuments(
  deps: Pick<ServiceDeps, "db" | "clock">,
  ctx: TenantContext,
  studentId: string,
  f: { docType?: StudentDocType | undefined },
): Promise<{ items: StudentDocument[] }> {
  if (!can(ctx, "document.read").allowed) throw NotFoundError();
  await assertStudentLevel(deps.db, ctx, studentId, "S0");
  const levels = await getStudentLevels(deps.db, ctx, studentId);
  if (!levels.has("S1") && !levels.has("S2")) return { items: [] };
  return inStudentTx(deps, ctx, async (trx) => {
    let q = trx
      .selectFrom("student_documents as d")
      .innerJoin("file_objects as fo", "fo.id", "d.file_object_id")
      .innerJoin("users as u", "u.id", "d.uploaded_by")
      .select([
        "d.id",
        "d.doc_type",
        "d.display_name",
        "d.created_at",
        "fo.scan_status",
        "u.display_name as uploader",
        inUseExpr.as("in_use"),
      ])
      .where("d.student_id", "=", studentId)
      .where("d.deleted_at", "is", null)
      .where("d.doc_type", "<>", "student_photo")
      .orderBy("d.created_at", "desc");
    if (f.docType) q = q.where("d.doc_type", "=", f.docType);
    const rows = await q.execute();
    await recordStudentView(trx, ctx, { studentId, section: "documents", now: deps.clock.now() });
    return {
      items: rows.map((r) => ({
        id: r.id,
        docType: r.doc_type as StudentDocType,
        displayName: r.display_name,
        scanStatus: (r.scan_status === "not_required"
          ? "clean"
          : r.scan_status) as StudentDocument["scanStatus"],
        uploadedByName: r.uploader,
        uploadedAt: new Date(r.created_at).toISOString(),
        ...(r.in_use ? { inUse: true } : {}),
      })),
    };
  });
}

async function visibleDocument(trx: Transaction<DB>, id: string) {
  return trx
    .selectFrom("student_documents")
    .select(["id", "student_id", "doc_type", "file_object_id", "deleted_at"])
    .where("id", "=", id)
    .where("doc_type", "<>", "student_photo")
    .where("deleted_at", "is", null)
    .executeTakeFirst();
}

/** GET /student-documents/{id}/download → signed link ≤ 5 minutes; audited every time (FR-052, US4-9). */
export async function downloadDocumentLink(
  deps: Pick<ServiceDeps, "db" | "clock" | "files">,
  ctx: TenantContext,
  id: string,
  meta: Meta,
): Promise<string> {
  if (!can(ctx, "document.read").allowed) throw NotFoundError();
  const doc = await inStudentTx(deps, ctx, (trx) => visibleDocument(trx, id));
  if (!doc) throw NotFoundError();
  // Platform gate: canRead again at this moment + clean content only (409 file_not_ready).
  const token = await fileDownloadLink(deps, ctx, doc.file_object_id, meta);
  await inStudentTx(deps, ctx, async (trx) => {
    const s = await trx
      .selectFrom("students")
      .select("current_branch_id")
      .where("id", "=", doc.student_id)
      .executeTakeFirst();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: s?.current_branch_id ?? null,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "student.document.downloaded",
      targetType: "student",
      targetId: doc.student_id,
      outcome: "success",
      after: { documentId: id, docType: doc.doc_type },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
  });
  return token;
}

export async function deleteDocument(
  deps: Pick<ServiceDeps, "db" | "clock">,
  ctx: TenantContext,
  id: string,
  reason: () => string,
  meta: Meta,
): Promise<void> {
  assertCan(ctx, "document.delete");
  await inStudentTx(deps, ctx, async (trx) => {
    const doc = await visibleDocument(trx, id);
    if (!doc) throw NotFoundError();
    const text = reason().trim();
    if (text.length === 0 || text.length > 200)
      throw ValidationError([{ path: "reason", message: "Lý do 1–200 ký tự" }]);
    const inUse = (
      await sql<{
        in_use: boolean;
      }>`select ${inUseExpr} as in_use from student_documents d where d.id = ${id}::uuid`.execute(trx)
    ).rows[0]?.in_use;
    if (inUse) throw DocumentInUseError();
    await trx
      .updateTable("student_documents")
      .set({ deleted_at: deps.clock.now(), deleted_by: ctx.userId, delete_reason: text })
      .where("id", "=", id)
      .execute();
    const s = await trx
      .selectFrom("students")
      .select("current_branch_id")
      .where("id", "=", doc.student_id)
      .executeTakeFirst();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: s?.current_branch_id ?? null,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "student.document.deleted",
      targetType: "student",
      targetId: doc.student_id,
      outcome: "success",
      after: { documentId: id, docType: doc.doc_type },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
  });
}
