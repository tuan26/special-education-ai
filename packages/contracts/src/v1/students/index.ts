import type { z } from "zod";
import { AssignableMember, StudentAccessResponse, StudentAssignment } from "./assignments.ts";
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
  CreateGuardianLinkRequest,
  EndRelationshipRequest,
  GuardianLink,
  LinkableParentsResponse,
  MyChildrenResponse,
  RejectGuardianLinkRequest,
  RelationshipHistoryResponse,
  RelationshipStateResponse,
  RestrictRelationshipRequest,
  RevokeGuardianLinkRequest,
  UpdateRelationshipRequest,
  VerifyGuardianLinkRequest,
} from "./guardians.ts";
import { AccessLogPage } from "./access-log.ts";
import { ExportRequest, FullExportCreated, FullExportRequest } from "./exports.ts";
import {
  CreateStudentRequest,
  GuardianLookupRequest,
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
  MergePreviewRequest,
  MergePreviewResponse,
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
export * from "./guardians.ts";
export * from "./access-log.ts";
export * from "./exports.ts";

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
  // T195 (Lane I, D-40)
  MergePreviewRequest,
  MergePreviewResponse,
  DeleteStudentRequest,
  DependentDataCode,
  CreateTransferRequest,
  DecideTransferRequest,
  BranchTransfer,
  BranchTransferList,
  TransferTargetBranchList,
  // US6 / US9 / US11 (Lane E)
  RestrictRelationshipRequest,
  EndRelationshipRequest,
  UpdateRelationshipRequest,
  RelationshipStateResponse,
  CreateGuardianLinkRequest,
  VerifyGuardianLinkRequest,
  RejectGuardianLinkRequest,
  RevokeGuardianLinkRequest,
  GuardianLink,
  LinkableParentsResponse,
  MyChildrenResponse,
  // T197 (Lane I)
  GuardianLookupRequest,
  RelationshipHistoryResponse,
  AccessLogPage,
  ExportRequest,
  FullExportRequest,
  FullExportCreated,
  // T056 (Lane F)
  StudentAccessResponse,
};
