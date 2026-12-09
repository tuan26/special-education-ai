import { z } from "zod";

/**
 * US4 (Lane C, T095) — external assessments (S3M metadata / S3 content), access with reason, shared recommendations,
 * documents (contracts/api-v1.md §5, §7; data-model §2.5, §2.7, §2.8; FR-031 → FR-037, FR-033a → FR-033c, FR-050 →
 * FR-053). Rules carried by the shapes:
 * - There is no field or endpoint that generates, edits or infers a result (FR-032): content is typed verbatim by a
 *   person and never changes after verification (corrections create a new record).
 * - `content` is present only for a caller with S3; otherwise `contentLocked` says why (never an empty content).
 * - Teachers read shared recommendations without `source` (FR-033c).
 */
const DateOnly = z.iso.date();
const Text = (max: number) => z.string().trim().max(max);

export const ExternalRecordType = z.enum([
  "diagnosis",
  "developmental_assessment",
  "specialty_assessment",
  "other",
]);
export const ExternalSpecialty = z.enum(["language", "motor", "hearing", "vision", "other"]);
export const FacilityType = z.enum(["hospital", "clinic", "assessment_center", "other"]);
export const ProvidedBy = z.enum(["guardian", "facility_direct"]);
export const ExternalVerificationStatus = z.enum(["unverified", "verified", "unverifiable", "superseded"]);

/** Verbatim content (S3). `recommendationsOriginal` is the facility's own text, copied as written. */
export const ExternalAssessmentContentInput = z
  .object({
    verbatimResult: z.string().min(1).max(20000),
    isPartialTranscription: z.boolean().default(false),
    recommendationsOriginal: z.string().max(8000).optional(),
    toolName: Text(120).optional(),
    classificationCode: Text(40).optional(),
    centerSpecialistNote: z.string().max(2000).optional(),
  })
  .strict();

export const CreateExternalAssessmentRequest = z
  .object({
    recordType: ExternalRecordType,
    specialty: ExternalSpecialty.optional(),
    facilityName: Text(200).min(1),
    facilityType: FacilityType,
    examinedOn: DateOnly,
    providedBy: ProvidedBy,
    content: ExternalAssessmentContentInput,
    documentIds: z.array(z.uuid()).max(10).default([]),
    /** "Thêm hồ sơ mới thay thế": the verified record this one replaces (it becomes `superseded`). */
    supersedesId: z.uuid().optional(),
  })
  .strict();
export type CreateExternalAssessmentRequest = z.infer<typeof CreateExternalAssessmentRequest>;

export const CorrectExternalAssessmentRequest = z
  .object({
    reason: Text(300).min(1),
    content: ExternalAssessmentContentInput,
    documentIds: z.array(z.uuid()).max(10).default([]),
  })
  .strict();
export const VerifyExternalAssessmentRequest = z
  .object({ documentType: z.enum(["original", "certified_copy"]), note: Text(300).optional() })
  .strict();
export const UnverifiableExternalAssessmentRequest = z.object({ note: Text(300).min(1) }).strict();

/** S3M metadata (FR-033): what managers / consulting specialists see without opening with a reason. */
export const ExternalAssessmentMeta = z.object({
  id: z.uuid(),
  recordType: ExternalRecordType,
  specialty: ExternalSpecialty.optional(),
  facilityName: z.string(),
  facilityType: FacilityType,
  examinedOn: DateOnly,
  providedBy: ProvidedBy,
  /** Always "Cơ sở bên ngoài" (FR-031): never a conclusion of the centre or of the system. */
  sourceCode: z.literal("N1_EXTERNAL_PROFESSIONAL"),
  verificationStatus: ExternalVerificationStatus,
  verifiedByName: z.string().optional(),
  verifiedAt: z.iso.datetime().optional(),
  verificationDocumentType: z.enum(["original", "certified_copy"]).optional(),
  correctsId: z.uuid().optional(),
  supersededById: z.uuid().optional(),
  createdByName: z.string(),
  createdAt: z.iso.datetime(),
  version: z.number().int(),
});
export type ExternalAssessmentMeta = z.infer<typeof ExternalAssessmentMeta>;

export const ExternalAssessmentContent = z.object({
  verbatimResult: z.string(),
  isPartialTranscription: z.boolean(),
  recommendationsOriginal: z.string().optional(),
  toolName: z.string().optional(),
  classificationCode: z.string().optional(),
  centerSpecialistNote: z.string().optional(),
  correctionReason: z.string().optional(),
});

export const DocumentScanStatus = z.enum(["pending", "clean", "infected", "failed"]);
export const StudentDocType = z.enum([
  "external_assessment",
  "other_medical",
  "consent_form",
  "prior_education_record",
  "child_work",
  "administrative",
]);
export type StudentDocType = z.infer<typeof StudentDocType>;

export const StudentDocument = z.object({
  id: z.uuid(),
  docType: StudentDocType,
  displayName: z.string(),
  scanStatus: DocumentScanStatus,
  uploadedByName: z.string(),
  uploadedAt: z.iso.datetime(),
  /** Basis of a verified external assessment in effect: soft delete is refused (FR-053). */
  inUse: z.boolean().optional(),
});
export type StudentDocument = z.infer<typeof StudentDocument>;

export const ExternalAssessmentDetail = ExternalAssessmentMeta.extend({
  content: ExternalAssessmentContent.optional(),
  /** Present instead of `content` when the caller has metadata only (FR-033a). */
  contentLocked: z.literal("reason_required").optional(),
  documents: z.array(StudentDocument).optional(),
  canVerify: z.boolean(),
  canShareRecommendation: z.boolean(),
});
export type ExternalAssessmentDetail = z.infer<typeof ExternalAssessmentDetail>;

/** FR-037: summary per record type from the latest VERIFIED record only, always "Theo [cơ sở], ngày …". */
export const ExternalAssessmentList = z.object({
  items: z.array(ExternalAssessmentMeta),
  summary: z.array(
    z.object({
      recordType: ExternalRecordType,
      assessmentId: z.uuid(),
      facilityName: z.string(),
      examinedOn: DateOnly,
    }),
  ),
  sensitiveAccess: z
    .object({ active: z.boolean(), expiresAt: z.iso.datetime().optional(), canOpen: z.boolean() })
    .optional(),
});

// --- Access with reason (FR-033a, FQ-2) ---------------------------------------------------------------------
export const SensitiveAccessReason = z.enum([
  "verify_record",
  "data_request",
  "complaint_or_safety",
  "coordination_no_specialist",
  "full_export",
]);
export const OpenSensitiveAccessRequest = z
  .object({ reasonCode: SensitiveAccessReason, note: Text(200).min(10), dataRequestId: z.uuid().optional() })
  .strict();
export const SensitiveAccessSession = z.object({
  sessionId: z.uuid(),
  studentId: z.uuid(),
  reasonCode: SensitiveAccessReason,
  startedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
});
export type SensitiveAccessSession = z.infer<typeof SensitiveAccessSession>;
export const CurrentSensitiveAccess = z.object({ session: SensitiveAccessSession.nullable() });
export const SensitiveAccessLogItem = SensitiveAccessSession.extend({
  userId: z.uuid(),
  userName: z.string(),
  activeRole: z.enum(["owner", "branch_manager", "specialist"]),
  note: z.string(),
  endedAt: z.iso.datetime().optional(),
  endReason: z.enum(["left", "expired", "switched_student", "logout"]).optional(),
});
export const SensitiveAccessQuery = z.object({
  from: DateOnly.optional(),
  to: DateOnly.optional(),
  userId: z.uuid().optional(),
  studentId: z.uuid().optional(),
});

// --- Shared recommendations (FR-033c, FQ-7) -----------------------------------------------------------------
export const ShareRecommendationRequest = z
  .object({
    text: Text(1000).min(1),
    sourceVersion: z.number().int().min(1),
    /** Must be true ("không làm sai lệch nội dung chuyên môn"); missing/false → 422 confirmation_required. */
    confirmFaithful: z.boolean().optional(),
  })
  .strict();
export const UpdateSharedRecommendationRequest = z
  .object({
    text: Text(1000).min(1),
    version: z.number().int().min(1),
    sourceVersion: z.number().int().min(1).optional(),
    confirmFaithful: z.boolean().optional(),
  })
  .strict();
export const SharedRecommendation = z.object({
  id: z.uuid(),
  text: z.string(),
  facilityName: z.string(),
  examinedOn: DateOnly,
  sharedAt: z.iso.datetime(),
  version: z.number().int(),
  /** Only for callers with S3M: link to the source record and the version it was shared from. */
  source: z.object({ assessmentId: z.uuid(), sourceVersion: z.number().int() }).optional(),
});
export type SharedRecommendation = z.infer<typeof SharedRecommendation>;

// --- Documents (FR-050 → FR-053) ----------------------------------------------------------------------------
export const UploadDocumentsResponse = z.object({
  items: z.array(z.object({ id: z.uuid(), fileId: z.uuid(), scanStatus: z.literal("pending") })),
});
export const DeleteDocumentRequest = z.object({ reason: Text(200).min(1) }).strict();
export const DocumentsQuery = z.object({ docType: StudentDocType.optional() });
