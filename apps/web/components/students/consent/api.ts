"use client";

import {
  ConsentFormVersionsResponse,
  DataRequestAssigneesResponse,
  DataRequestListResponse,
  DataRequestView,
  IntakeVerifyAndConsentResponse,
  RecordConsentResponse,
  StudentConsentsResponse,
  WithdrawConsentResponse,
  type CloseDataRequestRequest,
  type CreateDataRequestRequest,
  type IntakeVerifyAndConsentRequest,
  type RecordConsentRequest,
  type UpdateDataRequestRequest,
  type WithdrawConsentRequest,
} from "@sea/contracts";
import type { z } from "zod";
import { api } from "@/lib/api/instance";

/**
 * Consent / data request API client (US3, Lane B — contracts/api-v1.md §4). Real API only, every response validated
 * with the packages/contracts schema. Kept next to the consent components so the shared StudentDataSource port of
 * lane A does not change.
 */
export type StudentConsents = z.infer<typeof StudentConsentsResponse>;
export type DataRequestList = z.infer<typeof DataRequestListResponse>;
export type DataRequest = z.infer<typeof DataRequestView>;
export type FormVersion = z.infer<typeof ConsentFormVersionsResponse>["items"][number];

export const consentApi = {
  getConsents: (studentId: string) =>
    api.get(`/students/${studentId}/consents`, { schema: StudentConsentsResponse }),
  listFormVersions: async () =>
    (await api.get("/consent/form-versions", { schema: ConsentFormVersionsResponse })).items,
  recordConsent: (studentId: string, body: RecordConsentRequest) =>
    api.post(`/students/${studentId}/consents`, { body, schema: RecordConsentResponse }),
  withdraw: (studentId: string, body: WithdrawConsentRequest) =>
    api.post(`/students/${studentId}/consent-withdrawals`, { body, schema: WithdrawConsentResponse }),
  verifyAndConsent: (studentId: string, body: IntakeVerifyAndConsentRequest) =>
    api.post(`/students/${studentId}/intake/verify-and-consent`, {
      body,
      schema: IntakeVerifyAndConsentResponse,
    }),
  listDataRequests: (query: {
    status?: string;
    dueWithinDays?: number;
    assignee?: string;
    studentId?: string;
  }) => api.get("/data-requests", { query, schema: DataRequestListResponse }),
  createDataRequest: (body: CreateDataRequestRequest) =>
    api.post("/data-requests", { body, schema: DataRequestView }),
  updateDataRequest: (id: string, body: UpdateDataRequestRequest) =>
    api.patch(`/data-requests/${id}`, { body, schema: DataRequestView }),
  closeDataRequest: (id: string, body: CloseDataRequestRequest) =>
    api.post(`/data-requests/${id}/close`, { body, schema: DataRequestView }),
  listAssignees: async (id: string) =>
    (await api.get(`/data-requests/${id}/assignees`, { schema: DataRequestAssigneesResponse })).items,
};
