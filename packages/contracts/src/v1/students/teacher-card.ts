import { z } from "zod";
import { DevelopmentDomainCode, SourceCode } from "./common.ts";
import { AssigneeRef, EnrollmentStatus } from "./students.ts";

/**
 * US2 (T063) — `GET /students/{id}/teacher-card` (FR-083, FQ-1; contracts/api-v1.md §6 + §1a). Only S0 and S2 content:
 * never S1 (except the teacher's primary-contact name via `students_teacher_contact`), S2F, S3M or S3.
 */
const DateOnly = z.iso.date();

export const ProfileItemKind = z.enum([
  "strength",
  "interest",
  "motivator",
  "support_need",
  "safety_note",
  "helpful_support",
  "applied_approach",
  "environment_factor",
  "family_priority",
  "milestone",
]);
export type ProfileItemKind = z.infer<typeof ProfileItemKind>;

/** Structured profile item (data-model §2.6). `details` keys are limited per kind by the database. */
export const ProfileItem = z.object({
  id: z.uuid(),
  kind: ProfileItemKind,
  content: z.string(),
  category: z.string().optional(),
  domainCode: DevelopmentDomainCode.optional(),
  details: z.record(z.string(), z.unknown()).optional(),
  sourceCode: SourceCode,
  status: z.enum(["active", "ended"]),
  recordedOn: DateOnly.optional(),
  essentialSafety: z.boolean().optional(),
});
export type ProfileItem = z.infer<typeof ProfileItem>;

/** FR-033c: text the lead specialist chose to share — never results, codes or the source record. */
export const SharedRecommendationSummary = z.object({
  id: z.uuid(),
  text: z.string(),
  facilityName: z.string(),
  examinedOn: DateOnly,
});

/** FQ-1 "hồ sơ phát triển phù hợp với nhiệm vụ": domains that have information (no `no_data` rows). */
export const TeacherCardDomain = z.object({
  domainCode: DevelopmentDomainCode,
  dataState: z.enum(["has_data", "unknown", "not_assessed"]),
  doesWell: z.string().optional(),
  difficulties: z.string().optional(),
  sourceCode: SourceCode.optional(),
  recordedOn: DateOnly.optional(),
});

const Count = z.number().int().min(0);

export const TeacherCard = z.object({
  student: z.object({
    id: z.uuid(),
    studentCode: z.string(),
    fullName: z.string(),
    preferredName: z.string().optional(),
    birthMonth: DateOnly,
    photoUrl: z.string().optional(),
    isSynthetic: z.boolean(),
    branchName: z.string(),
    status: EnrollmentStatus,
  }),
  /**
   * false when the caller sees the child (S0) but not the profile (no S2: e.g. unassigned branch specialist, admin
   * staff, or M1 withdrawn): every profile list is then empty and the UI says the profile is not available.
   */
  profileVisible: z.boolean(),
  /** "none_confirmed" = "Không có lưu ý" was confirmed (FR-043) — differs from "no_data". */
  safetyState: z.enum(["has_data", "none_confirmed", "no_data"]),
  /** All active safety notes, essential ones first. */
  safetyNotes: z.array(ProfileItem),
  /** Top 3 each (FR-083), most relevant first; `counts` gives the totals for "xem thêm". */
  interests: z.array(ProfileItem),
  strengths: z.array(ProfileItem),
  motivators: z.array(ProfileItem),
  helpfulSupports: z.array(ProfileItem),
  appliedApproaches: z.array(ProfileItem),
  /** Support needs in effect (all active). */
  supportNeeds: z.array(ProfileItem),
  developmentDomains: z.array(TeacherCardDomain),
  counts: z.object({
    interests: Count,
    strengths: Count,
    motivators: Count,
    helpfulSupports: Count,
    appliedApproaches: Count,
  }),
  assignees: z.array(AssigneeRef),
  sharedRecommendations: z.array(SharedRecommendationSummary),
  /** Teacher: primary contact name only (S1 holders use the guardians tab and also get it here). */
  primaryContactName: z.string().optional(),
  hasRestrictedGuardian: z.boolean().optional(),
});
export type TeacherCard = z.infer<typeof TeacherCard>;
