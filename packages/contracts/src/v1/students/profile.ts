import { z } from "zod";
import { DevelopmentDomainCode, SourceCode } from "./common.ts";
import { ExternalRecordType, SharedRecommendation } from "./records.ts";
import { ProfileItemKind } from "./teacher-card.ts";

/**
 * US5 (Lane C, T110) + US8 (T140) — development profile (9 domains), structured items, section states, revisions,
 * prior educational assessments, essential safety / consent review, specialist overview, timeline
 * (contracts/api-v1.md §6, §7; data-model §2.6, §2.9; FR-038 → FR-049, FR-018c, FR-083b).
 * Sources: N1 (external records only), N6 (AI, locked in 002) and SYSTEM are never chosen by hand (FR-042).
 */
const DateOnly = z.iso.date();
const Text = (max: number) => z.string().trim().max(max);

export const ManualSourceCode = z.enum([
  "N2_EDUCATIONAL_ASSESSMENT",
  "N3_TEACHER_OBSERVATION",
  "N4_PARENT_REPORTED",
  "N5_SPECIALIST_JUDGEMENT",
]);
export type ManualSourceCode = z.infer<typeof ManualSourceCode>;
export const DataState = z.enum(["has_data", "unknown", "not_assessed", "no_data"]);

// --- Development profile (FR-038, FR-041 → FR-043) -----------------------------------------------------------
export const DevelopmentDomain = z.object({
  domainCode: DevelopmentDomainCode,
  dataState: DataState,
  currentDescription: z.string().optional(),
  doesWell: z.string().optional(),
  difficulties: z.string().optional(),
  sourceCode: SourceCode.optional(),
  recordedOn: DateOnly.optional(),
  updatedByName: z.string().optional(),
  updatedAt: z.iso.datetime().optional(),
  /** 0 = never saved (send 0 to create). */
  version: z.number().int().min(0),
});
export type DevelopmentDomain = z.infer<typeof DevelopmentDomain>;
export const DevelopmentProfile = z.object({ domains: z.array(DevelopmentDomain), canEdit: z.boolean() });

export const UpdateDevelopmentDomainRequest = z
  .object({
    dataState: DataState,
    currentDescription: Text(2000).optional(),
    doesWell: Text(1000).optional(),
    difficulties: Text(1000).optional(),
    sourceCode: ManualSourceCode.optional(),
    recordedOn: DateOnly.optional(),
    version: z.number().int().min(0),
  })
  .strict();

// --- Structured items (FR-039 → FR-040b, FR-044, FR-047) -----------------------------------------------------
/** Allowed `details` per kind (the database repeats the rule: students_item_details_ok). */
export const ProfileItemDetails = {
  interest: z
    .object({ level: z.enum(["very_much", "likes"]).optional(), usedAsReward: z.boolean().optional() })
    .strict(),
  applied_approach: z.object({ period: Text(100).optional(), resultNote: Text(500).optional() }).strict(),
  helpful_support: z.object({ context: Text(200).optional(), supportNeedId: z.uuid().optional() }).strict(),
  family_priority: z
    .object({ rank: z.number().int().min(1).max(20).optional(), statedByRelationshipId: z.uuid().optional() })
    .strict(),
  safety_note: z.object({ hasHealthContent: z.boolean().optional() }).strict(),
  support_need: z.object({ helpfulSupportIds: z.array(z.uuid()).max(20).optional() }).strict(),
} as const;

export const CreateProfileItemRequest = z
  .object({
    kind: ProfileItemKind,
    content: Text(500).min(1),
    category: z.string().max(40).optional(),
    domainCode: DevelopmentDomainCode.optional(),
    details: z.record(z.string(), z.unknown()).optional(),
    /** Optional for a teacher's quick add (defaults to N3_TEACHER_OBSERVATION); required otherwise. */
    sourceCode: ManualSourceCode.optional(),
    recordedOn: DateOnly.optional(),
    occurredOn: DateOnly.optional(),
    sharedWithTeachers: z.boolean().optional(),
  })
  .strict();
export type CreateProfileItemRequest = z.infer<typeof CreateProfileItemRequest>;

export const UpdateProfileItemRequest = z
  .object({
    content: Text(500).min(1).optional(),
    category: z.string().max(40).nullable().optional(),
    domainCode: DevelopmentDomainCode.nullable().optional(),
    details: z.record(z.string(), z.unknown()).optional(),
    sourceCode: ManualSourceCode.optional(),
    occurredOn: DateOnly.optional(),
    version: z.number().int().min(1),
  })
  .strict();
export const EndProfileItemRequest = z.object({ version: z.number().int().min(1) }).strict();
export const ShareFamilyPriorityRequest = z
  .object({ shared: z.boolean(), version: z.number().int().min(1) })
  .strict();
export const EssentialSafetyRequest = z
  .object({ essential: z.boolean(), reasonNote: Text(300).optional(), version: z.number().int().min(1) })
  .strict();
export const ConsentReviewDecisionRequest = z
  .object({
    decision: z.enum(["confirm_basis", "hide"]),
    basisNote: Text(300).optional(),
    version: z.number().int().min(1),
  })
  .strict();

export const ProfileItemView = z.object({
  id: z.uuid(),
  kind: ProfileItemKind,
  content: z.string(),
  category: z.string().optional(),
  domainCode: DevelopmentDomainCode.optional(),
  details: z.record(z.string(), z.unknown()).optional(),
  sourceCode: SourceCode,
  status: z.enum(["active", "ended"]),
  recordedOn: DateOnly,
  occurredOn: DateOnly.optional(),
  sharedWithTeachers: z.boolean().optional(),
  /** Family-sensitive group (S2-GĐ): shown only to specialists / managers (FR-025a). */
  familySensitive: z.boolean().optional(),
  essentialSafety: z.boolean().optional(),
  /** "Cần rà soát" (FR-018c): pending review, or shown minimally after the basis was confirmed. */
  needsReview: z.boolean().optional(),
  reviewStatus: z.enum(["none", "needs_review", "basis_confirmed", "closed_hidden"]).optional(),
  createdByName: z.string().optional(),
  updatedAt: z.iso.datetime(),
  version: z.number().int(),
});
export type ProfileItemView = z.infer<typeof ProfileItemView>;

export const SectionCode = z.enum([
  "strengths",
  "interests",
  "motivators",
  "support_needs",
  "safety_notes",
  "helpful_supports",
  "applied_approaches",
  "environment_factors",
  "family_priorities",
]);
export const SectionState = z.enum(["has_data", "unknown", "not_assessed", "no_data", "none_confirmed"]);
export const SetSectionStateRequest = z.object({ state: SectionState }).strict();
export const ProfileItemsResponse = z.object({
  items: z.array(ProfileItemView),
  /** Explicit state per section the caller may see (FR-043): never guessed. */
  sections: z.array(z.object({ sectionCode: SectionCode, state: SectionState })),
  permissions: z.object({
    quickAdd: z.boolean(),
    editItems: z.boolean(),
    shareFamilyPriority: z.boolean(),
    markEssentialSafety: z.boolean(),
    decideConsentReview: z.boolean(),
  }),
});
export const ProfileItemsQuery = z.object({
  kind: ProfileItemKind.optional(),
  status: z.enum(["active", "ended", "all"]).optional(),
});

// --- Revisions (FR-041) --------------------------------------------------------------------------------------
export const Revision = z.object({
  revisionNo: z.number().int(),
  changedAt: z.iso.datetime(),
  changedByName: z.string().optional(),
  sourceCode: SourceCode.optional(),
  snapshot: z.record(z.string(), z.unknown()),
  /** Compared with the previous revision: added / removed / changed fields. */
  diff: z.array(z.object({ field: z.string(), change: z.enum(["added", "removed", "changed"]) })),
});
export const RevisionsQuery = z.object({
  targetType: z.enum(["development_domain", "profile_item", "shared_recommendation"]),
  targetId: z.uuid(),
});

// --- Prior educational assessments (FR-038a) -----------------------------------------------------------------
export const CreatePriorAssessmentRequest = z
  .object({
    assessor: Text(200).min(1),
    assessedOn: DateOnly,
    toolName: Text(120).optional(),
    summary: Text(4000).min(1),
    isVerbatim: z.boolean().default(false),
    documentId: z.uuid().optional(),
  })
  .strict();
export const CorrectPriorAssessmentRequest = CreatePriorAssessmentRequest.extend({
  correctionReason: Text(300).min(1),
});
export const PriorAssessment = z.object({
  id: z.uuid(),
  assessor: z.string(),
  assessedOn: DateOnly,
  toolName: z.string().optional(),
  summary: z.string(),
  isVerbatim: z.boolean(),
  sourceCode: z.literal("N2_EDUCATIONAL_ASSESSMENT"),
  documentId: z.uuid().optional(),
  correctsId: z.uuid().optional(),
  correctionReason: z.string().optional(),
  correctedById: z.uuid().optional(),
  createdByName: z.string().optional(),
  createdAt: z.iso.datetime(),
});

// --- Specialist overview (FR-083b) ---------------------------------------------------------------------------
export const SpecialistOverview = z.object({
  student: z.object({
    id: z.uuid(),
    fullName: z.string(),
    preferredName: z.string().optional(),
    birthMonth: DateOnly,
    status: z.string(),
    branchName: z.string(),
    isSynthetic: z.boolean(),
  }),
  safetyNotes: z.array(ProfileItemView),
  strengths: z.array(ProfileItemView),
  interests: z.array(ProfileItemView),
  motivators: z.array(ProfileItemView),
  supportNeeds: z.array(ProfileItemView),
  helpfulSupports: z.array(ProfileItemView),
  appliedApproaches: z.array(ProfileItemView),
  familyPriorities: z.array(ProfileItemView).optional(),
  environmentFactors: z.array(ProfileItemView).optional(),
  domains: z.array(DevelopmentDomain),
  /** S3M metadata summary of VERIFIED records only ("Theo [cơ sở], ngày …"); never content. */
  externalSummary: z
    .array(
      z.object({
        recordType: ExternalRecordType,
        assessmentId: z.uuid(),
        facilityName: z.string(),
        examinedOn: DateOnly,
      }),
    )
    .optional(),
  unverifiedExternalCount: z.number().int().optional(),
  sharedRecommendations: z.array(SharedRecommendation),
  priorAssessments: z.array(PriorAssessment),
  completeness: z.object({
    done: z.number().int(),
    total: z.literal(8),
    missing: z.array(z.object({ group: z.string(), actionHint: z.string() })),
  }),
  recentUpdates: z.array(
    z.object({
      id: z.uuid(),
      at: z.iso.datetime(),
      actorName: z.string().optional(),
      target: z.string(),
      summary: z.string(),
      sourceCode: SourceCode.optional(),
    }),
  ),
});
export type SpecialistOverview = z.infer<typeof SpecialistOverview>;

// --- Timeline (FR-045 → FR-049) ------------------------------------------------------------------------------
export const TimelineQuery = z.object({
  types: z
    .union([z.string(), z.array(z.string())])
    .transform((v) => (Array.isArray(v) ? v : v.split(",")).filter(Boolean))
    .optional(),
  from: DateOnly.optional(),
  to: DateOnly.optional(),
  domainCode: DevelopmentDomainCode.optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});
export const TimelineEvent = z.object({
  id: z.uuid(),
  type: z.string(),
  ownerFeature: z.string(),
  occurredOn: DateOnly,
  recordedAt: z.iso.datetime(),
  source: SourceCode,
  actorName: z.string().optional(),
  summaryKey: z.string(),
  params: z.record(z.string(), z.union([z.string(), z.number()])),
  refType: z.string().nullable(),
  refId: z.uuid().nullable(),
  domainCode: z.string().nullable(),
  /** Milestone text (S2, typed by a teacher/specialist) — the only free text a timeline item may show. */
  milestoneText: z.string().optional(),
});
export const TimelinePage = z.object({ items: z.array(TimelineEvent), nextCursor: z.string().nullable() });
