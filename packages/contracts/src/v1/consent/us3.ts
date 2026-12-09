import { z } from "zod";
import { ConsentState, PurposeCode } from "./common.ts";

/**
 * US3 (T080, Lane B) — consent records, withdrawals, relationship verification (V1), intake flow, data request
 * register, consent form versions, data request settings and platform data controls
 * (specs/002-student-profile/contracts/api-v1.md §3 "verify", §4). Synthetic data only outside production.
 */
const Uuid = z.uuid();
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày không hợp lệ (YYYY-MM-DD)");
const Note = z.string().trim().max(300);

export const ConsentMethod = z.enum(["paper_signed", "in_person_minutes", "other_recorded"]);
export type ConsentMethod = z.infer<typeof ConsentMethod>;

/** Each purpose is a separate line (no "agree to everything" box, FR-016). */
export const ConsentItemInput = z.object({ purpose: PurposeCode, decision: z.enum(["granted", "refused"]) });

const uniquePurposes = (items: { purpose: string }[]) =>
  new Set(items.map((i) => i.purpose)).size === items.length;

export const ConsentDecisionInput = z.object({
  formVersionId: Uuid,
  method: ConsentMethod,
  signedOn: IsoDate,
  items: z
    .array(ConsentItemInput)
    .min(1)
    .max(5)
    .refine(uniquePurposes, { message: "Mỗi mục đích chỉ ghi một lần" }),
  scanDocumentId: Uuid.optional(),
  note: Note.optional(),
});
export const RecordConsentRequest = ConsentDecisionInput.extend({ relationshipId: Uuid });
export type RecordConsentRequest = z.infer<typeof RecordConsentRequest>;

export const WithdrawConsentRequest = z.object({
  relationshipId: Uuid,
  purposes: z
    .array(PurposeCode)
    .min(1)
    .max(5)
    .refine((p) => new Set(p).size === p.length, { message: "Mỗi mục đích chỉ ghi một lần" }),
  method: ConsentMethod,
  signedOn: IsoDate,
  note: Note.optional(),
});
export type WithdrawConsentRequest = z.infer<typeof WithdrawConsentRequest>;

export const EvidenceType = z.enum([
  "birth_certificate",
  "guardianship_decision",
  "guardian_id_document",
  "other",
]);
export const VerificationMethod = z.enum(["V1_IN_PERSON_ORIGINALS", "V2_PRIOR_ENROLLMENT_RECORDS"]);

/** FR-027: only evidence TYPES, never document numbers or copies. V2 is accepted by the schema, locked by the service. */
export const VerifyRelationshipRequest = z.object({
  method: VerificationMethod,
  evidenceTypes: z
    .array(EvidenceType)
    .min(1)
    .max(4)
    .refine((e) => new Set(e).size === e.length, { message: "Mỗi loại giấy tờ chỉ chọn một lần" }),
  note: Note.optional(),
});
export type VerifyRelationshipRequest = z.infer<typeof VerifyRelationshipRequest>;

export const VerifyRelationshipResponse = z.object({
  relationshipId: Uuid,
  verificationStatus: z.literal("verified"),
  verificationMethod: VerificationMethod,
  verifiedAt: z.string(),
});

/** FR-016a: verify the relationship (V1) then record the consent in ONE transaction. */
export const IntakeVerifyAndConsentRequest = z.object({
  relationshipId: Uuid,
  verification: VerifyRelationshipRequest,
  consent: ConsentDecisionInput,
});
export type IntakeVerifyAndConsentRequest = z.infer<typeof IntakeVerifyAndConsentRequest>;

export const PurposeStateView = z.object({ state: ConsentState, formVersionId: Uuid.optional() });
export const ConsentStatesView = z.record(PurposeCode, PurposeStateView);

export const ConsentRecordView = z.object({
  id: Uuid,
  kind: z.enum(["decision", "withdrawal"]),
  relationshipId: Uuid,
  guardianName: z.string().optional(),
  formVersionId: Uuid.nullable(),
  formVersionLabel: z.string().nullable(),
  formIsSample: z.boolean().nullable(),
  method: ConsentMethod,
  signedOn: IsoDate,
  recordedByName: z.string().nullable(),
  createdAt: z.string(),
  note: z.string().optional(),
  items: z.array(
    z.object({
      purpose: PurposeCode,
      purposeVersion: z.number().int(),
      decision: z.enum(["granted", "refused", "withdrawn"]),
    }),
  ),
});
export type ConsentRecordView = z.infer<typeof ConsentRecordView>;

export const StudentConsentsResponse = z.object({
  states: ConsentStatesView,
  history: z.array(ConsentRecordView),
});
export type StudentConsentsResponse = z.infer<typeof StudentConsentsResponse>;

export const RecordConsentResponse = z.object({ recordId: Uuid, states: ConsentStatesView });
export const WithdrawConsentResponse = z.object({
  recordId: Uuid,
  /** First follow-up item (contract api-v1 §4); one "withdrawal_followup" item is created per purpose. */
  followupRequestId: Uuid,
  followupRequestIds: z.array(Uuid),
  /** Per purpose: "applied" (revoke / needs-review done now) or "deferred" (applied when the follow-up is processed). */
  followup: z.partialRecord(PurposeCode, z.enum(["applied", "deferred"])).optional(),
  states: ConsentStatesView,
});
export const IntakeVerifyAndConsentResponse = z.object({
  relationshipId: Uuid,
  recordId: Uuid,
  states: ConsentStatesView,
});

export const ConsentPurposeView = z.object({
  code: PurposeCode,
  version: z.number().int(),
  titleVi: z.string(),
  descriptionVi: z.string(),
  legalStatus: z.enum(["sample", "approved"]),
  isAiProcessing: z.boolean(),
});
export const ConsentPurposesResponse = z.object({ items: z.array(ConsentPurposeView) });

export const PurposeVersionRef = z.object({ code: PurposeCode, version: z.number().int().min(1) });
export const ConsentFormVersionView = z.object({
  id: Uuid,
  versionLabel: z.string(),
  bodyText: z.string(),
  purposeVersions: z.array(PurposeVersionRef),
  isSample: z.boolean(),
  effectiveFrom: IsoDate,
  supersededAt: z.string().nullable(),
  createdAt: z.string(),
});
export type ConsentFormVersionView = z.infer<typeof ConsentFormVersionView>;
export const ConsentFormVersionsResponse = z.object({ items: z.array(ConsentFormVersionView) });

export const CreateConsentFormVersionRequest = z.object({
  versionLabel: z.string().trim().min(1).max(40),
  bodyText: z.string().trim().min(1).max(20_000),
  purposeVersions: z
    .array(PurposeVersionRef)
    .min(1)
    .max(5)
    .refine(uniqueCodes, { message: "Mỗi mục đích chỉ một phiên bản" }),
  effectiveFrom: IsoDate,
  /** Stays true ("MẪU — CHƯA DUYỆT PHÁP LÝ") until NB-03 approves the wording. */
  isSample: z.boolean().default(true),
});
function uniqueCodes(p: { code: string }[]) {
  return new Set(p.map((x) => x.code)).size === p.length;
}

export const OutdatedConsentsQuery = z.object({ formVersionId: Uuid.optional() });
export const OutdatedConsentItem = z.object({
  studentId: Uuid,
  displayName: z.string(),
  branchId: Uuid,
  isSynthetic: z.boolean(),
  formVersionId: Uuid,
  formVersionLabel: z.string(),
  purposes: z.array(PurposeCode),
});
export const OutdatedConsentsResponse = z.object({
  currentFormVersionId: Uuid.nullable(),
  items: z.array(OutdatedConsentItem),
});

// ---- Data request register (FR-018a) ------------------------------------------------------------------------
export const DataRequestType = z.enum([
  "access",
  "rectification",
  "export",
  "erasure",
  "withdrawal_followup",
]);
export const DataRequestStatus = z.enum([
  "new",
  "verifying_requester",
  "in_progress",
  "completed",
  "rejected",
]);
export const DataRequestChannel = z.enum(["in_person", "paper", "phone", "email", "system"]);
export const RunbookStep = z.string().regex(/^R[1-6](\.[0-9]{1,2})?$/, "Bước runbook dạng R1…R6 hoặc R4.2");

export const DataRequestView = z.object({
  id: Uuid,
  studentId: Uuid,
  studentName: z.string(),
  isSynthetic: z.boolean(),
  requestType: DataRequestType,
  requesterRelationshipId: Uuid.nullable(),
  requesterName: z.string().nullable(),
  requesterVerified: z.boolean(),
  channel: DataRequestChannel,
  receivedOn: IsoDate,
  dueOn: IsoDate,
  /** overdue / due within the warning window / later / closed (FR-018a worklist). */
  dueState: z.enum(["overdue", "due_soon", "ok", "closed"]),
  assigneeUserId: Uuid.nullable(),
  assigneeName: z.string().nullable(),
  status: DataRequestStatus,
  relatedPurposeCode: PurposeCode.nullable(),
  resolutionNote: z.string().nullable(),
  runbookStep: z.string().nullable(),
  closedAt: z.string().nullable(),
  version: z.number().int(),
  createdAt: z.string(),
});
export type DataRequestView = z.infer<typeof DataRequestView>;
export const DataRequestListResponse = z.object({
  items: z.array(DataRequestView),
  warningDays: z.number().int(),
  canProcess: z.boolean(),
});

export const DataRequestQuery = z.object({
  status: z.enum(["open", "closed", ...DataRequestStatus.options]).optional(),
  dueWithinDays: z.coerce.number().int().min(0).max(365).optional(),
  assignee: z.union([z.literal("me"), Uuid]).optional(),
  studentId: Uuid.optional(),
});

export const CreateDataRequestRequest = z.object({
  studentId: Uuid,
  type: z.enum(["access", "rectification", "export", "erasure"]),
  requesterRelationshipId: Uuid,
  channel: z.enum(["in_person", "paper", "phone", "email"]),
  receivedOn: IsoDate,
  requesterVerified: z.boolean(),
});
export type CreateDataRequestRequest = z.infer<typeof CreateDataRequestRequest>;

export const UpdateDataRequestRequest = z.object({
  assigneeUserId: Uuid.nullable().optional(),
  status: z.enum(["new", "verifying_requester", "in_progress"]).optional(),
  requesterVerified: z.boolean().optional(),
  runbookStep: RunbookStep.nullable().optional(),
  version: z.number().int().min(1),
});
export type UpdateDataRequestRequest = z.infer<typeof UpdateDataRequestRequest>;

export const CloseDataRequestRequest = z.object({
  outcome: z.enum(["completed", "rejected"]),
  /** Result or refusal reason — never record content (FR-018a). */
  resolutionNote: z.string().trim().min(3).max(1000),
  version: z.number().int().min(1).optional(),
});
export type CloseDataRequestRequest = z.infer<typeof CloseDataRequestRequest>;

export const DataRequestAssignee = z.object({ userId: Uuid, displayName: z.string(), role: z.string() });
export const DataRequestAssigneesResponse = z.object({ items: z.array(DataRequestAssignee) });

export const DataRequestSettings = z.object({
  dsrDueDays: z.number().int().min(1).max(90),
  dsrWarningDays: z.number().int().min(1).max(30),
});
export type DataRequestSettings = z.infer<typeof DataRequestSettings>;

// ---- Platform data controls (FR-027b, FR-069) ----------------------------------------------------------------
export const DataControlsView = z.object({
  organizationId: Uuid,
  realDataEnabled: z.boolean(),
  guardianV2Enabled: z.boolean(),
  bulkVerificationEnabled: z.boolean(),
  reason: z.string().nullable(),
  updatedAt: z.string().nullable(),
});
/** Exact confirmation phrase typed by the platform administrator. */
export const DATA_CONTROLS_CONFIRM_TEXT = "XÁC NHẬN";
export const SetDataControlsRequest = z.object({
  realDataEnabled: z.boolean().optional(),
  guardianV2Enabled: z.boolean().optional(),
  bulkVerificationEnabled: z.boolean().optional(),
  reason: z.string().trim().min(10).max(500),
  confirmText: z.literal(DATA_CONTROLS_CONFIRM_TEXT),
});
export type SetDataControlsRequest = z.infer<typeof SetDataControlsRequest>;
