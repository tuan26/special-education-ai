import {
  CorrectExternalAssessmentRequest,
  CreateExternalAssessmentRequest,
  DeleteDocumentRequest,
  DocumentsQuery,
  OpenSensitiveAccessRequest,
  SensitiveAccessQuery,
  ShareRecommendationRequest,
  StudentDocType,
  UnverifiableExternalAssessmentRequest,
  UpdateSharedRecommendationRequest,
  VerifyExternalAssessmentRequest,
} from "@sea/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { ValidationError } from "../../../shared/errors.ts";
import { assertStudentLevel } from "../access/assert.ts";
import {
  closeSensitiveAccess,
  getCurrentSensitiveAccess,
  listSensitiveAccess,
  openSensitiveAccess,
} from "../access/sensitive-access.ts";
import {
  STUDENT_DOCUMENT_MAX_BYTES,
  deleteDocument,
  downloadDocumentLink,
  listDocuments,
  uploadDocuments,
} from "../documents/document-service.ts";
import { STUDENT_PHOTO_MAX_BYTES } from "../documents/photo-purpose.ts";
import { setStudentPhoto } from "../documents/photo-service.ts";
import {
  assessmentStudent,
  correctExternalAssessment,
  createExternalAssessment,
  getExternalAssessment,
  listExternalAssessments,
  markUnverifiable,
  verifyExternalAssessment,
} from "../records/external-assessments.ts";
import {
  listSharedRecommendations,
  recommendationStudent,
  revokeSharedRecommendation,
  shareRecommendation,
  updateSharedRecommendation,
} from "../records/shared-recommendations.ts";

/**
 * US4 routes (T095, contracts/api-v1.md §5, §7). Same order as the US1 routes: path id → per-child level (404 +
 * audit) → body validation, so a request about a child out of scope is a 404 whatever its body (route matrix).
 */
export type RecordsResource = "student" | "external_assessment" | "shared_recommendation" | "document";
type Res = (resource: RecordsResource) => { config: { resource: string } };
const Id = z.object({ id: z.uuid() });
const ZERO = "00000000-0000-0000-0000-000000000000";
const ctx = (req: FastifyRequest) => req.tenant!;
const meta = (req: FastifyRequest) => ({ ip: req.ip, requestId: req.id });
function idOf(req: FastifyRequest): string {
  const r = Id.safeParse(req.params);
  return r.success ? r.data.id : ZERO;
}

const MAX_FILES = 10;

export function recordsRoutes(r: FastifyInstance, deps: ServiceDeps, res: Res): void {
  // --- External assessments -----------------------------------------------------------------------------
  r.get("/api/v1/students/:id/external-assessments", res("student"), async (req) =>
    listExternalAssessments(deps, ctx(req), idOf(req), meta(req)),
  );
  r.post("/api/v1/students/:id/external-assessments", res("student"), async (req, reply) => {
    const id = idOf(req);
    await assertStudentLevel(deps.db, ctx(req), id, "S3M");
    const body = CreateExternalAssessmentRequest.parse(req.body);
    return reply.code(201).send(await createExternalAssessment(deps, ctx(req), id, body, meta(req)));
  });
  r.get("/api/v1/external-assessments/:id", res("external_assessment"), async (req) =>
    getExternalAssessment(deps, ctx(req), idOf(req), meta(req)),
  );
  r.post("/api/v1/external-assessments/:id/verify", res("external_assessment"), async (req) => {
    const id = idOf(req);
    await assessmentStudent(deps, ctx(req), id);
    return verifyExternalAssessment(
      deps,
      ctx(req),
      id,
      VerifyExternalAssessmentRequest.parse(req.body),
      meta(req),
    );
  });
  r.post("/api/v1/external-assessments/:id/unverifiable", res("external_assessment"), async (req) => {
    const id = idOf(req);
    await assessmentStudent(deps, ctx(req), id);
    return markUnverifiable(
      deps,
      ctx(req),
      id,
      UnverifiableExternalAssessmentRequest.parse(req.body),
      meta(req),
    );
  });
  r.post("/api/v1/external-assessments/:id/corrections", res("external_assessment"), async (req, reply) => {
    const id = idOf(req);
    await assessmentStudent(deps, ctx(req), id);
    const body = CorrectExternalAssessmentRequest.parse(req.body);
    return reply.code(201).send(await correctExternalAssessment(deps, ctx(req), id, body, meta(req)));
  });

  // --- Shared recommendations ---------------------------------------------------------------------------
  r.post(
    "/api/v1/external-assessments/:id/shared-recommendation",
    res("external_assessment"),
    async (req, reply) => {
      const id = idOf(req);
      const studentId = await assessmentStudent(deps, ctx(req), id);
      await assertStudentLevel(deps.db, ctx(req), studentId, "S3");
      const body = ShareRecommendationRequest.parse(req.body);
      return reply.code(201).send(await shareRecommendation(deps, ctx(req), id, studentId, body, meta(req)));
    },
  );
  r.get("/api/v1/students/:id/shared-recommendations", res("student"), async (req) =>
    listSharedRecommendations(deps, ctx(req), idOf(req)),
  );
  r.patch("/api/v1/shared-recommendations/:id", res("shared_recommendation"), async (req) => {
    const id = idOf(req);
    const body = UpdateSharedRecommendationRequest.safeParse(req.body);
    // Visibility first (404 for someone else's recommendation whatever the body).
    if (!body.success) {
      await recommendationStudent(deps, ctx(req), id);
      throw ValidationError(body.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
    }
    return updateSharedRecommendation(deps, ctx(req), id, body.data, meta(req));
  });
  r.post("/api/v1/shared-recommendations/:id/revoke", res("shared_recommendation"), async (req, reply) => {
    await revokeSharedRecommendation(deps, ctx(req), idOf(req), meta(req));
    return reply.code(204).send();
  });

  // --- Access with reason -------------------------------------------------------------------------------
  r.post("/api/v1/students/:id/sensitive-access", res("student"), async (req, reply) => {
    const id = idOf(req);
    const parsed = OpenSensitiveAccessRequest.safeParse(req.body);
    if (!parsed.success) {
      // FQ-2: an invalid body from someone without the grant is still a 404 (the reason is not the question).
      await assertStudentLevel(deps.db, ctx(req), id, "S3M");
      throw ValidationError(parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
    }
    return reply.code(201).send(await openSensitiveAccess(deps, ctx(req), id, parsed.data, meta(req)));
  });
  r.get("/api/v1/sensitive-access/current", res("student"), async (req) =>
    getCurrentSensitiveAccess(deps, ctx(req)),
  );
  r.delete("/api/v1/sensitive-access/current", res("student"), async (req, reply) => {
    await closeSensitiveAccess(deps, ctx(req), meta(req));
    return reply.code(204).send();
  });
  r.get("/api/v1/sensitive-access", res("student"), async (req) =>
    listSensitiveAccess(deps, ctx(req), SensitiveAccessQuery.parse(req.query)),
  );

  // --- Documents ----------------------------------------------------------------------------------------
  r.post("/api/v1/students/:id/documents", res("student"), async (req, reply) => {
    const id = idOf(req);
    await assertStudentLevel(deps.db, ctx(req), id, "S0");
    if (!req.isMultipart()) throw ValidationError([{ path: "file", message: "Hãy chọn tệp" }]);
    let docType: string | undefined;
    const files: { bytes: Buffer; declaredName?: string }[] = [];
    try {
      for await (const part of req.parts({
        limits: { fileSize: STUDENT_DOCUMENT_MAX_BYTES, files: MAX_FILES, fields: 5 },
      })) {
        if (part.type === "field") {
          if (part.fieldname === "docType") docType = String(part.value);
        } else {
          const bytes = await part.toBuffer();
          if (part.file.truncated)
            throw ValidationError([{ path: "file", message: "Tệp quá lớn (tối đa 20 MB)" }]);
          files.push({ bytes, declaredName: part.filename });
        }
      }
    } catch (e) {
      if (
        (e as { statusCode?: number }).statusCode === 413 ||
        (e as { code?: string }).code?.startsWith("FST_")
      )
        throw ValidationError([
          { path: "file", message: "Tệp quá lớn hoặc quá nhiều tệp (tối đa 10 tệp, 20 MB/tệp)" },
        ]);
      throw e;
    }
    const type = StudentDocType.safeParse(docType);
    if (!type.success) throw ValidationError([{ path: "docType", message: "Chọn loại tài liệu" }]);
    return reply.code(201).send(await uploadDocuments(deps, ctx(req), id, type.data, files, meta(req)));
  });
  r.put("/api/v1/students/:id/photo", res("student"), async (req, reply) => {
    const id = idOf(req);
    await assertStudentLevel(deps.db, ctx(req), id, "S1");
    if (!req.isMultipart()) throw ValidationError([{ path: "file", message: "Hãy chọn ảnh" }]);
    let file: { bytes: Buffer; declaredName?: string } | undefined;
    try {
      for await (const part of req.parts({
        limits: { fileSize: STUDENT_PHOTO_MAX_BYTES, files: 1, fields: 0 },
      })) {
        if (part.type !== "file") continue;
        const bytes = await part.toBuffer();
        if (part.file.truncated)
          throw ValidationError([{ path: "file", message: "Ảnh quá lớn (tối đa 20 MB)" }]);
        file = { bytes, declaredName: part.filename };
      }
    } catch (e) {
      if (
        (e as { statusCode?: number }).statusCode === 413 ||
        (e as { code?: string }).code?.startsWith("FST_")
      )
        throw ValidationError([{ path: "file", message: "Chỉ một ảnh, tối đa 20 MB" }]);
      throw e;
    }
    if (!file) throw ValidationError([{ path: "file", message: "Hãy chọn ảnh" }]);
    return reply.code(201).send(await setStudentPhoto(deps, ctx(req), id, file, meta(req)));
  });
  r.get("/api/v1/students/:id/documents", res("student"), async (req) =>
    listDocuments(deps, ctx(req), idOf(req), DocumentsQuery.parse(req.query)),
  );
  r.get("/api/v1/student-documents/:id/download", res("document"), async (req, reply) => {
    const token = await downloadDocumentLink(deps, ctx(req), idOf(req), meta(req));
    return reply.redirect(`/api/v1/files/blob?t=${encodeURIComponent(token)}`, 302);
  });
  r.delete("/api/v1/student-documents/:id", res("document"), async (req, reply) => {
    await deleteDocument(
      deps,
      ctx(req),
      idOf(req),
      () => DeleteDocumentRequest.parse(req.body).reason,
      meta(req),
    );
    return reply.code(204).send();
  });
}
