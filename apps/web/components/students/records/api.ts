"use client";

import {
  CurrentSensitiveAccess,
  DevelopmentProfile,
  ExternalAssessmentDetail,
  ExternalAssessmentList,
  PriorAssessment,
  ProfileItemView,
  ProfileItemsResponse,
  Revision,
  SensitiveAccessSession,
  SharedRecommendation,
  StudentDocument,
  TimelinePage,
  UploadDocumentsResponse,
  ExternalAssessmentMeta,
  type CreateExternalAssessmentRequest,
  type CreatePriorAssessmentRequest,
  type CreateProfileItemRequest,
  type OpenSensitiveAccessRequest,
  type StudentDocType,
  type UpdateDevelopmentDomainRequest,
} from "@sea/contracts";
import { z } from "zod";
import { api } from "@/lib/api/instance";

/**
 * Records / profile / timeline API client (US4, US5, US8 — Lane C, contracts/api-v1.md §5–§7). Real API only, every
 * response validated with the packages/contracts schema. Kept next to the records components so the shared
 * StudentDataSource port of lane A does not change (same pattern as the consent client of lane B).
 */
export type ExternalList = z.infer<typeof ExternalAssessmentList>;
export type ExternalDetail = z.infer<typeof ExternalAssessmentDetail>;
export type DocumentRow = z.infer<typeof StudentDocument>;
export type DevProfile = z.infer<typeof DevelopmentProfile>;
export type ItemsResponse = z.infer<typeof ProfileItemsResponse>;
export type ItemView = z.infer<typeof ProfileItemView>;
export type Prior = z.infer<typeof PriorAssessment>;
export type RevisionRow = z.infer<typeof Revision>;
export type Timeline = z.infer<typeof TimelinePage>;
export type Recommendation = z.infer<typeof SharedRecommendation>;

const PriorList = z.object({ items: z.array(PriorAssessment), canCreate: z.boolean() });
const Documents = z.object({ items: z.array(StudentDocument) });
const Recommendations = z.object({ items: z.array(SharedRecommendation) });
const Revisions = z.object({ items: z.array(Revision) });

export const recordsApi = {
  // External assessments + access with reason (§5)
  listExternal: (sid: string) =>
    api.get(`/students/${sid}/external-assessments`, { schema: ExternalAssessmentList }),
  /** Created "Chờ xác minh" (FR-033b); needs consent M2 and S3M (server). */
  createExternal: (sid: string, body: z.input<typeof CreateExternalAssessmentRequest>) =>
    api.post(`/students/${sid}/external-assessments`, { body, schema: ExternalAssessmentMeta }),
  getExternal: (id: string) => api.get(`/external-assessments/${id}`, { schema: ExternalAssessmentDetail }),
  verifyExternal: (id: string) =>
    api.post(`/external-assessments/${id}/verify`, { body: { documentType: "original" } }),
  openAccess: (sid: string, body: z.input<typeof OpenSensitiveAccessRequest>) =>
    api.post(`/students/${sid}/sensitive-access`, { body, schema: SensitiveAccessSession }),
  // The caller has at most one open window (any child), so "current" is per user, not per child (contract §records).
  currentAccess: () => api.get(`/sensitive-access/current`, { schema: CurrentSensitiveAccess }),
  closeAccess: () => api.delete(`/sensitive-access/current`),
  listRecommendations: async (sid: string) =>
    (await api.get(`/students/${sid}/shared-recommendations`, { schema: Recommendations })).items,
  shareRecommendation: (
    assessmentId: string,
    body: { text: string; sourceVersion: number; confirmFaithful: boolean },
  ) =>
    api.post(`/external-assessments/${assessmentId}/shared-recommendation`, {
      body,
      schema: SharedRecommendation,
    }),
  revokeRecommendation: (id: string) => api.post(`/shared-recommendations/${id}/revoke`, { body: {} }),
  // Documents (§7)
  listDocuments: async (sid: string) =>
    (await api.get(`/students/${sid}/documents`, { schema: Documents })).items,
  uploadDocuments: (sid: string, docType: StudentDocType, files: File[]) => {
    const form = new FormData();
    form.append("docType", docType);
    for (const f of files) form.append("file", f, f.name);
    return api.post(`/students/${sid}/documents`, { body: form, schema: UploadDocumentsResponse });
  },
  downloadUrl: (id: string) => `/api/v1/student-documents/${id}/download`,
  deleteDocument: (id: string, reason: string) =>
    api.delete(`/student-documents/${id}`, { body: { reason } }),
  // Development profile, items, sections, revisions, prior assessments (§6)
  getDevelopment: (sid: string) =>
    api.get(`/students/${sid}/development-profile`, { schema: DevelopmentProfile }),
  updateDomain: (sid: string, code: string, body: z.input<typeof UpdateDevelopmentDomainRequest>) =>
    api.put(`/students/${sid}/development-profile/${code}`, { body }),
  listItems: (sid: string, status: "active" | "all" = "active") =>
    api.get(`/students/${sid}/profile-items`, { query: { status }, schema: ProfileItemsResponse }),
  addItem: (sid: string, body: CreateProfileItemRequest) =>
    api.post(`/students/${sid}/profile-items`, { body, schema: ProfileItemView }),
  endItem: (id: string, version: number) =>
    api.post(`/profile-items/${id}/end`, { body: { version }, schema: ProfileItemView }),
  shareFamilyPriority: (id: string, shared: boolean, version: number) =>
    api.post(`/profile-items/${id}/share-with-teachers`, {
      body: { shared, version },
      schema: ProfileItemView,
    }),
  setEssential: (id: string, body: { essential: boolean; reasonNote?: string; version: number }) =>
    api.post(`/profile-items/${id}/essential-safety`, { body, schema: ProfileItemView }),
  decideReview: (
    id: string,
    body: { decision: "confirm_basis" | "hide"; basisNote?: string; version: number },
  ) => api.post(`/profile-items/${id}/consent-review`, { body, schema: ProfileItemView }),
  setSectionState: (sid: string, section: string, state: string) =>
    api.put(`/students/${sid}/profile-sections/${section}`, { body: { state } }),
  listRevisions: async (
    sid: string,
    targetType: "development_domain" | "profile_item" | "shared_recommendation",
    targetId: string,
  ) =>
    (await api.get(`/students/${sid}/revisions`, { query: { targetType, targetId }, schema: Revisions }))
      .items,
  listPrior: (sid: string) => api.get(`/students/${sid}/prior-assessments`, { schema: PriorList }),
  addPrior: (sid: string, body: z.input<typeof CreatePriorAssessmentRequest>) =>
    api.post(`/students/${sid}/prior-assessments`, { body, schema: PriorAssessment }),
  // Timeline (§7)
  timeline: (sid: string, query: Record<string, string>) =>
    api.get(`/students/${sid}/timeline`, { query, schema: TimelinePage }),
};
