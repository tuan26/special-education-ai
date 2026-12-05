"use client";

import { z } from "zod";
import { api } from "@/lib/api/instance";
import { isApiError } from "@/lib/api/errors";
import type { StudentDataSource } from "./data-source";
import type {
  AssignableMember,
  BranchOption,
  BranchTransfer,
  CreateStudentResult,
  DuplicateCandidate,
  GuardianRelationship,
  ImportBatch,
  ImportPreview,
  MappingSuggestion,
  SpecialistOverview,
  StudentAssignment,
  StudentDetail,
  StudentDraft,
  StudentSearchResult,
  TeacherCard,
} from "./types";

/**
 * Real API adapter (contracts/api-v1.md). Until lane A publishes Zod schemas in packages/contracts (T036), bodies
 * pass through `body<T>()`; lane A replaces each with the contract schema — the method signatures stay the same.
 */
const body = <T>() => z.custom<T>(() => true);

export const httpStudentData: StudentDataSource = {
  kind: "http",
  search: (query) => api.post("/students/search", { body: query, schema: body<StudentSearchResult>() }),
  getStudent: (id) => api.get(`/students/${id}`, { schema: body<StudentDetail>() }),
  getTeacherCard: (id) => api.get(`/students/${id}/teacher-card`, { schema: body<TeacherCard>() }),
  getSpecialistOverview: (id) =>
    api.get(`/students/${id}/specialist-overview`, { schema: body<SpecialistOverview>() }),
  listGuardians: (id) => api.get(`/students/${id}/guardians`, { schema: body<GuardianRelationship[]>() }),
  listAssignments: (id) => api.get(`/students/${id}/assignments`, { schema: body<StudentAssignment[]>() }),
  // Not in contracts/api-v1.md yet: lane A decides between this route and 001 `GET /members?role&branchId`.
  listAssignable: (id, careRole) =>
    api.get(`/students/${id}/assignable-members`, {
      query: { careRole },
      schema: body<AssignableMember[]>(),
    }),
  addAssignment: (id, input) =>
    api.post(`/students/${id}/assignments`, { body: input, schema: body<StudentAssignment>() }),
  endAssignment: async (aid, input) => {
    await api.post(`/student-assignments/${aid}/end`, { body: input });
  },
  listBranches: (purpose) =>
    api.get("/branches", { ...(purpose ? { query: { purpose } } : {}), schema: body<BranchOption[]>() }),
  createStudent: async (input): Promise<CreateStudentResult> => {
    try {
      const student = await api.post("/students", {
        body: input,
        schema: body<{ id: string; studentCode: string; fullName: string }>(),
      });
      return { kind: "created", student };
    } catch (error) {
      if (isApiError(error) && error.status === 409 && error.problem) {
        const candidates = (error.problem as { candidates?: DuplicateCandidate[] }).candidates;
        if (candidates) return { kind: "possible_duplicate", candidates };
      }
      throw error;
    }
  },
  saveDraft: (draft) =>
    draft.id
      ? api.put(`/student-drafts/${draft.id}`, { body: draft.payload, schema: body<StudentDraft>() })
      : api.post("/student-drafts", { body: draft.payload, schema: body<StudentDraft>() }),
  listTransfers: () =>
    api.get("/branch-transfers", { query: { status: "pending" }, schema: body<BranchTransfer[]>() }),
  requestTransfer: (id, input) =>
    api.post(`/students/${id}/transfers`, { body: input, schema: body<BranchTransfer>() }),
  decideTransfer: async (tid, decision) => {
    await api.post(`/branch-transfers/${tid}/${decision}`, { body: {} });
  },
  importTemplateUrl: async () => "/api/v1/imports/template",
  uploadImport: (file) => {
    const form = new FormData();
    form.set("file", file);
    return api.post("/imports", { body: form, schema: body<ImportBatch>() });
  },
  getMappingSuggestion: (bid) =>
    api.get(`/imports/${bid}/mapping-suggestion`, { schema: body<MappingSuggestion>() }),
  confirmMapping: async (bid, mapping) => {
    await api.post(`/imports/${bid}/mapping`, { body: { mapping } });
    return api.get(`/imports/${bid}/rows`, { schema: body<ImportPreview>() });
  },
};
