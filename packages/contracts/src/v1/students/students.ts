import { z } from "zod";

/**
 * US1 (T052) — children, enrollments, drafts, guardians (contracts/api-v1.md §1, §3). Field names follow the web
 * prototype types (apps/web/lib/students/types.ts). Response rule: a field the caller has no level for is ABSENT.
 */
const DateOnly = z.iso.date();
const Text = (max: number) => z.string().trim().max(max);

export const EnrollmentStatus = z.enum(["intake", "active", "paused", "withdrawn", "merged"]);
export type EnrollmentStatus = z.infer<typeof EnrollmentStatus>;
export const CareRole = z.enum(["lead_teacher", "teacher", "lead_specialist", "consulting_specialist"]);
export type CareRole = z.infer<typeof CareRole>;
export const DobPrecision = z.enum(["day", "month"]);
export const Gender = z.enum(["female", "male", "other", "unspecified"]);
export const RelationType = z.enum([
  "mother",
  "father",
  "grandparent",
  "sibling",
  "legal_guardian",
  "other_caregiver",
]);
export type RelationType = z.infer<typeof RelationType>;

/** FR-009 list flags. Only roles that manage children (owner, branch manager, admin staff) may filter by them. */
export const StudentFlag = z.enum([
  "no_assignee",
  "no_consent",
  "s3_unverified",
  "incomplete",
  "guardian_unverified",
  "open_dsr",
]);
export const StudentTab = z.enum([
  "overview",
  "guardians",
  "external_records",
  "development",
  "strengths_needs",
  "history",
  "documents",
]);
export const CompletenessGroup = z.enum([
  "guardian_with_authority",
  "consent_m1",
  "assignees",
  "safety_notes",
  "strength",
  "interest",
  "support_need",
  "development_domains",
]);
export const StudentWarningCode = z.enum([
  "no_consent_authority_guardian",
  "restricted_guardian",
  "s3_unverified",
  "needs_consent_review",
  "incomplete_required_groups",
]);

export const AssigneeRef = z.object({
  membershipId: z.uuid(),
  displayName: z.string(),
  careRole: CareRole,
});

export const Completeness = z.object({
  done: z.number().int().min(0).max(8),
  total: z.literal(8),
  missing: z.array(z.object({ group: CompletenessGroup, actionHint: z.string().optional() })),
});

export const StudentListItem = z.object({
  id: z.uuid(),
  studentCode: z.string(),
  fullName: z.string(),
  preferredName: z.string().optional(),
  birthMonth: DateOnly,
  branchId: z.uuid(),
  branchName: z.string(),
  status: EnrollmentStatus,
  photoUrl: z.string().optional(),
  isSynthetic: z.boolean(),
  assignees: z.array(AssigneeRef),
  completeness: Completeness.pick({ done: true, total: true }).optional(),
  flags: z.array(StudentFlag).optional(),
});
export type StudentListItem = z.infer<typeof StudentListItem>;

export const StudentSearchRequest = z
  .object({
    q: Text(120).min(2).optional(),
    branchId: z.uuid().optional(),
    status: z.array(EnrollmentStatus).max(5).optional(),
    careMembershipId: z.uuid().optional(),
    flags: z.array(StudentFlag).max(6).optional(),
    cursor: z
      .string()
      .regex(/^\d{1,6}$/)
      .optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export const StudentSearchResponse = z.object({
  items: z.array(StudentListItem),
  nextCursor: z.string().nullable(),
});

export const StudentDetail = StudentListItem.extend({
  /** S1 fields — absent without S1. */
  dateOfBirth: DateOnly.optional(),
  dobPrecision: DobPrecision.optional(),
  gender: Gender.optional(),
  homeLanguage: z.string().optional(),
  groupLabel: z.string().optional(),
  adminNote: z.string().optional(),
  startsOn: DateOnly.optional(),
  /** Code of the record this one was merged into (status `merged`). */
  mergedIntoCode: z.string().optional(),
  tabs: z.array(StudentTab),
  completeness: Completeness,
  warnings: z.array(z.object({ code: StudentWarningCode })),
  version: z.number().int(),
});
export type StudentDetail = z.infer<typeof StudentDetail>;

/**
 * FR-082: the guardian step, if filled, needs exactly these 3 fields (or an existing guardian id). The FR-012 flags
 * are optional (additive, Lane H): omitted → no consent authority, may be contacted (previous behaviour).
 */
export const GuardianInput = z.object({
  fullName: Text(120).min(1),
  phone: Text(20).min(8),
  relationType: RelationType,
  guardianId: z.uuid().optional(),
  hasConsentAuthority: z.boolean().optional(),
  mayBeContacted: z.boolean().optional(),
});

export const CreateStudentRequest = z
  .object({
    fullName: Text(120).min(1),
    dateOfBirth: DateOnly,
    dobPrecision: DobPrecision,
    branchId: z.uuid(),
    startsOn: DateOnly,
    preferredName: Text(60).min(1).optional(),
    gender: Gender.optional(),
    homeLanguage: Text(60).min(1).optional(),
    groupLabel: Text(60).min(1).optional(),
    adminNote: Text(1000).min(1).optional(),
    guardian: GuardianInput.optional(),
    duplicateAcknowledged: z.boolean().optional(),
    draftId: z.uuid().optional(),
  })
  .strict();
export type CreateStudentRequest = z.infer<typeof CreateStudentRequest>;

/** 409 possible_duplicate: out-of-scope candidates carry only the code and branch name (FR-005). */
export const DuplicateCandidate = z.object({
  studentId: z.uuid().optional(),
  studentCode: z.string(),
  branchName: z.string(),
  inScope: z.boolean(),
});
export const PossibleDuplicateProblem = z.object({
  type: z.string(),
  title: z.string(),
  status: z.literal(409),
  code: z.literal("possible_duplicate"),
  candidates: z.array(DuplicateCandidate),
});

export const UpdateStudentRequest = z
  .object({
    fullName: Text(120).min(1).optional(),
    preferredName: Text(60).nullable().optional(),
    dateOfBirth: DateOnly.optional(),
    dobPrecision: DobPrecision.optional(),
    gender: Gender.nullable().optional(),
    homeLanguage: Text(60).nullable().optional(),
    groupLabel: Text(60).nullable().optional(),
    adminNote: Text(1000).nullable().optional(),
    duplicateAcknowledged: z.boolean().optional(),
    version: z.number().int().min(1),
  })
  .strict();

/** FR-003 quick reasons (codes; free text only in reasonNote). */
export const StatusReasonCode = z.enum([
  "intake_done",
  "family_request",
  "health",
  "moved",
  "finished_program",
  "returning",
  "admin_correction",
  "other",
]);
export const ChangeStatusRequest = z
  .object({
    status: z.enum(["intake", "active", "paused", "withdrawn"]),
    effectiveOn: DateOnly,
    reasonCode: StatusReasonCode,
    reasonNote: Text(300).min(1).optional(),
  })
  .strict();

export const Enrollment = z.object({
  id: z.uuid(),
  branchId: z.uuid(),
  branchName: z.string(),
  status: EnrollmentStatus,
  startsOn: DateOnly,
  endsOn: DateOnly.optional(),
  endReasonCode: z.string().optional(),
});
export const EnrollmentList = z.object({ items: z.array(Enrollment) });

export const StudentDraftPayload = CreateStudentRequest.partial().omit({ draftId: true }).strict();
export const StudentDraftRequest = z.object({ payload: z.record(z.string(), z.unknown()) }).strict();
export const StudentDraft = z.object({
  id: z.uuid(),
  payload: z.record(z.string(), z.unknown()),
  updatedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
});
export const StudentDraftList = z.object({ items: z.array(StudentDraft) });

/**
 * Additive (T197, FR-011): `name` searches only guardians the caller may already see (in scope); a name search never
 * reveals that someone exists elsewhere in the organization (`existsOutOfScope` stays false for it).
 */
export const GuardianLookupRequest = z
  .object({
    phone: Text(20).min(8).optional(),
    email: Text(254).min(3).optional(),
    name: Text(120).min(2).optional(),
  })
  .strict()
  .refine((v) => v.phone !== undefined || v.email !== undefined || v.name !== undefined, {
    message: "Nhập số điện thoại, email hoặc tên",
  });
export const GuardianSummary = z.object({
  id: z.uuid(),
  fullName: z.string(),
  phone: z.string(),
  email: z.string().optional(),
});
export const GuardianLookupResponse = z.object({
  inScope: z.array(GuardianSummary),
  existsOutOfScope: z.boolean(),
});

export const AddGuardianRequest = z
  .object({
    guardianId: z.uuid().optional(),
    guardian: z
      .object({
        fullName: Text(120).min(1),
        phone: Text(20).min(8),
        email: Text(254).min(3).optional(),
        address: Text(300).min(1).optional(),
        contactNote: Text(300).min(1).optional(),
      })
      .strict()
      .optional(),
    relationType: RelationType,
    hasConsentAuthority: z.boolean().default(false),
    mayBeContacted: z.boolean().default(true),
    isPrimaryContact: z.boolean().default(false),
  })
  .strict()
  .refine((v) => (v.guardianId === undefined) !== (v.guardian === undefined), {
    message: "Chọn người giám hộ đã có hoặc nhập người giám hộ mới",
  });

export const GuardianRelationship = z.object({
  id: z.uuid(),
  guardian: z.object({
    id: z.uuid(),
    fullName: z.string(),
    phone: z.string().optional(),
    email: z.string().optional(),
  }),
  relationType: RelationType,
  hasConsentAuthority: z.boolean(),
  mayBeContacted: z.boolean(),
  isPrimaryContact: z.boolean(),
  status: z.enum(["active", "restricted", "ended"]),
  verificationStatus: z.enum(["unverified", "verified"]),
  verifiedAt: z.iso.datetime().optional(),
  verifiedByName: z.string().optional(),
  /** Optimistic-lock version for PATCH /guardian-relationships/{rid} (additive, Lane H). */
  version: z.number().int().min(1),
  accountLinks: z.array(
    z.object({
      id: z.uuid(),
      status: z.enum(["pending", "verified", "rejected", "revoked"]),
      accountName: z.string(),
    }),
  ),
});
/** Teacher view of `GET /students/{id}/guardians` (permissions §2: primary contact name + restricted flag only). */
export const TeacherGuardianView = z.object({
  primaryContactName: z.string().nullable(),
  hasRestrictedGuardian: z.boolean(),
});

export const StudentSettings = z.object({
  codePrefix: z.string().regex(/^[A-Z0-9]{1,6}$/),
  codePadding: z.number().int().min(3).max(8),
  secondVerifierRequired: z.boolean(),
  version: z.number().int(),
});
export const UpdateStudentSettingsRequest = StudentSettings.strict();
