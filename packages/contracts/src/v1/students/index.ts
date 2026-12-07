import type { z } from "zod";
import { AssignableMember, StudentAssignment } from "./assignments.ts";
import { AccessLevel, DevelopmentDomainCode, SourceCode } from "./common.ts";
import { ProfileItem, TeacherCard } from "./teacher-card.ts";
import {
  CreateExternalAssessmentRequest,
  ExternalAssessmentDetail,
  ExternalAssessmentList,
  OpenSensitiveAccessRequest,
  SensitiveAccessLogItem,
  SensitiveAccessSession,
  ShareRecommendationRequest,
  SharedRecommendation,
  StudentDocument,
} from "./records.ts";
import {
  CreateProfileItemRequest,
  DevelopmentProfile,
  PriorAssessment,
  ProfileItemsResponse,
  Revision,
  SpecialistOverview,
  TimelinePage,
  UpdateDevelopmentDomainRequest,
} from "./profile.ts";
import {
  CreateStudentRequest,
  GuardianLookupResponse,
  GuardianRelationship,
  PossibleDuplicateProblem,
  StudentDetail,
  StudentDraft,
  StudentListItem,
  StudentSearchRequest,
} from "./students.ts";
import {
  BranchTransfer,
  BranchTransferList,
  CreateTransferRequest,
  DecideTransferRequest,
  DeleteStudentRequest,
  DependentDataCode,
  MergeStudentRequest,
  MergeStudentResponse,
  TransferTargetBranchList,
} from "./transfers.ts";

export * from "./common.ts";
export * from "./students.ts";
export * from "./assignments.ts";
export * from "./teacher-card.ts";
export * from "./records.ts";
export * from "./profile.ts";
export * from "./transfers.ts";

/**
 * API v1 contract for the `students` area of Feature 002 (specs/002-student-profile/contracts/api-v1.md).
 * Common schemas: T036; each user story adds its own. Every schema that should appear in openapi.json is listed in
 * `studentsComponents`; `scripts/generate-openapi.ts` merges it into the document.
 */
export const studentsComponents: Record<string, z.ZodType> = {
  AccessLevel,
  SourceCode,
  DevelopmentDomainCode,
  StudentListItem,
  StudentSearchRequest,
  StudentDetail,
  CreateStudentRequest,
  PossibleDuplicateProblem,
  StudentDraft,
  GuardianRelationship,
  GuardianLookupResponse,
  StudentAssignment,
  AssignableMember,
  ProfileItem,
  TeacherCard,
  CreateExternalAssessmentRequest,
  ExternalAssessmentDetail,
  ExternalAssessmentList,
  OpenSensitiveAccessRequest,
  SensitiveAccessSession,
  SensitiveAccessLogItem,
  ShareRecommendationRequest,
  SharedRecommendation,
  StudentDocument,
  DevelopmentProfile,
  UpdateDevelopmentDomainRequest,
  CreateProfileItemRequest,
  ProfileItemsResponse,
  Revision,
  PriorAssessment,
  SpecialistOverview,
  TimelinePage,
  MergeStudentRequest,
  MergeStudentResponse,
  DeleteStudentRequest,
  DependentDataCode,
  CreateTransferRequest,
  DecideTransferRequest,
  BranchTransfer,
  BranchTransferList,
  TransferTargetBranchList,
};
