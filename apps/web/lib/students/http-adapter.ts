"use client";

import {
  AssignableMember as AssignableMemberSchema,
  GuardianRelationship as GuardianRelationshipSchema,
  StudentAssignment as StudentAssignmentSchema,
  TeacherCard as TeacherCardSchema,
  StudentDetail as StudentDetailSchema,
  StudentDraft as StudentDraftSchema,
  StudentDraftList as StudentDraftListSchema,
  StudentSearchResponse,
  SpecialistOverview as SpecialistOverviewSchema,
  BranchTransfer as BranchTransferSchema,
  BranchTransferList as BranchTransferListSchema,
  TransferTargetBranchList,
  MergePreviewResponse,
  MergeStudentResponse,
  GuardianLookupResponse,
  RelationshipHistoryResponse,
  RelationshipStateResponse,
  VerifyRelationshipResponse,
} from "@sea/contracts";
import { z } from "zod";
import { api } from "@/lib/api/instance";
import { isApiError } from "@/lib/api/errors";
import type { StudentDataSource } from "./data-source";
import type {
  AssignableMember,
  BranchOption,
  BranchTransfer,
  CreateStudentInput,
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
 * Real API adapter (contracts/api-v1.md). US1 routes (search, detail, create, drafts, guardians, branches) validate
 * the response with the Zod schemas of packages/contracts; routes of later stories still pass through `body<T>()`
 * until their lane publishes a schema — the method signatures stay the same.
 */
const body = <T>() => z.custom<T>(() => true);

/** 001 `GET /branches` returns `{ items }` with more fields than the picker needs. */
const BranchList = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      code: z.string().optional(),
      name: z.string(),
      status: z.enum(["active", "inactive"]),
    }),
  ),
});

/** API transfer (contracts `BranchTransfer`) → screen model. The child's name is present only when visible (S0). */
function toTransfer(t: z.infer<typeof BranchTransferSchema>): BranchTransfer {
  return {
    id: t.id,
    ...(t.studentName
      ? {
          student: {
            id: t.studentId,
            fullName: t.studentName,
            birthMonth: "",
            isSynthetic: t.studentIsSynthetic ?? false,
          },
        }
      : {}),
    fromBranchName: t.fromBranchName,
    toBranchName: t.toBranchName,
    effectiveOn: t.effectiveOn,
    reasonCode: t.reasonCode as BranchTransfer["reasonCode"],
    status: t.status,
    requestedByName: t.requestedByName ?? "",
    createdAt: t.createdAt,
    canDecide: t.canDecide,
    ...(t.parentRoleReminder !== undefined ? { parentRoleReminder: t.parentRoleReminder } : {}),
  };
}

/**
 * Draft payload = fields of the creation flow only (server schema is strict): empty values and the
 * submit-only keys (`draftId`, `duplicateAcknowledged`) are dropped.
 */
export function draftPayload(input: Partial<CreateStudentInput>): Record<string, unknown> {
  const clean = (o: Record<string, unknown>): Record<string, unknown> =>
    Object.fromEntries(
      Object.entries(o)
        .filter(([k, v]) => k !== "draftId" && k !== "duplicateAcknowledged" && v !== "" && v !== undefined)
        .map(([k, v]) => [k, v && typeof v === "object" ? clean(v as Record<string, unknown>) : v]),
    );
  return clean(input as Record<string, unknown>);
}

export const httpStudentData: StudentDataSource = {
  kind: "http",
  search: (query): Promise<StudentSearchResult> =>
    api.post("/students/search", { body: query, schema: StudentSearchResponse }),
  getStudent: (id): Promise<StudentDetail> => api.get(`/students/${id}`, { schema: StudentDetailSchema }),
  // US2 (T063): validated with the contract schema; the web type is the same shape (+ prototype-only optional fields).
  getTeacherCard: async (id): Promise<TeacherCard> =>
    api.get(`/students/${id}/teacher-card`, { schema: TeacherCardSchema }),
  // Lane C (T181): validated with the contract, then mapped to the screen model (metadata of verified records only).
  getSpecialistOverview: async (id): Promise<SpecialistOverview> => {
    const o = await api.get(`/students/${id}/specialist-overview`, { schema: SpecialistOverviewSchema });
    return {
      student: o.student,
      domains: o.domains,
      priorAssessments: o.priorAssessments.map((p) => ({
        id: p.id,
        assessorName: p.assessor,
        assessedOn: p.assessedOn,
        ...(p.toolName ? { toolName: p.toolName } : {}),
        summary: p.summary,
        isVerbatim: p.isVerbatim,
        sourceCode: p.sourceCode,
      })),
      externalAssessments: (o.externalSummary ?? []).map((e) => ({
        id: e.assessmentId,
        recordType: e.recordType,
        facilityName: e.facilityName,
        examinedOn: e.examinedOn,
        verificationStatus: "verified" as const,
      })),
      strengths: o.strengths,
      supportNeeds: o.supportNeeds,
      familyPriorities: o.familyPriorities ?? [],
      appliedApproaches: o.appliedApproaches,
      recentUpdates: o.recentUpdates.map((u) => ({
        id: u.id,
        at: u.at,
        actorName: u.actorName ?? "",
        target: u.target as SpecialistOverview["recentUpdates"][number]["target"],
        summary: u.summary,
        ...(u.sourceCode ? { sourceCode: u.sourceCode } : {}),
      })),
    };
  },
  // S1 view (array). The teacher view (primary contact only) is shown on the teacher card, not in this tab.
  listGuardians: (id): Promise<GuardianRelationship[]> =>
    api.get(`/students/${id}/guardians`, { schema: z.array(GuardianRelationshipSchema) }),
  // History is included: owner / branch manager get ended assignments too; other roles only effective ones (§2).
  listAssignments: (id): Promise<StudentAssignment[]> =>
    api.get(`/students/${id}/assignments`, {
      query: { includeEnded: "true" },
      schema: z.array(StudentAssignmentSchema),
    }),
  listAssignable: (id, careRole): Promise<AssignableMember[]> =>
    api.get(`/students/${id}/assignable-members`, {
      query: { careRole },
      schema: z.array(AssignableMemberSchema),
    }),
  addAssignment: (id, input): Promise<StudentAssignment> =>
    api.post(`/students/${id}/assignments`, { body: input, schema: StudentAssignmentSchema }),
  endAssignment: async (aid, input) => {
    await api.post(`/student-assignments/${aid}/end`, { body: input });
  },
  // `purpose=transfer_target` (founder D-36): ACTIVE branches of the organization, id + code + name only (D-38).
  listBranches: async (purpose): Promise<BranchOption[]> => {
    if (purpose === "transfer_target") {
      const targets = await api.get("/branches", { query: { purpose }, schema: TransferTargetBranchList });
      return targets.map((b) => ({
        id: b.id,
        ...(b.code ? { code: b.code } : {}),
        name: b.name,
        status: "active" as const,
      }));
    }
    const r = await api.get("/branches", { schema: BranchList });
    return r.items.map((b) => ({
      id: b.id,
      ...(b.code ? { code: b.code } : {}),
      name: b.name,
      status: b.status,
    }));
  },
  createStudent: async (input): Promise<CreateStudentResult> => {
    try {
      const student = await api.post("/students", { body: input, schema: StudentDetailSchema });
      return {
        kind: "created",
        student: { id: student.id, studentCode: student.studentCode, fullName: student.fullName },
      };
    } catch (error) {
      if (isApiError(error) && error.status === 409 && error.problem) {
        const candidates = (error.problem as { candidates?: DuplicateCandidate[] }).candidates;
        if (candidates) return { kind: "possible_duplicate", candidates };
      }
      throw error;
    }
  },
  saveDraft: async (draft): Promise<StudentDraft> => {
    const req = { body: { payload: draftPayload(draft.payload) }, schema: StudentDraftSchema };
    const d = draft.id
      ? await api.put(`/student-drafts/${draft.id}`, req)
      : await api.post("/student-drafts", req);
    return { ...d, payload: d.payload as Partial<CreateStudentInput> };
  },
  listDrafts: async (): Promise<StudentDraft[]> => {
    const r = await api.get("/student-drafts", { schema: StudentDraftListSchema });
    return r.items.map((d) => ({ ...d, payload: d.payload as Partial<CreateStudentInput> }));
  },
  listTransfers: async () => {
    const r = await api.get("/branch-transfers", {
      query: { status: "pending" },
      schema: BranchTransferListSchema,
    });
    return r.items.map(toTransfer);
  },
  requestTransfer: async (id, input) =>
    toTransfer(await api.post(`/students/${id}/transfers`, { body: input, schema: BranchTransferSchema })),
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
  mergePreview: (sourceId, keptId) =>
    api.post(`/students/${sourceId}/merge-preview`, {
      body: { mergeIntoId: keptId },
      schema: MergePreviewResponse,
    }),
  merge: (sourceId, input) =>
    api.post(`/students/${sourceId}/merge`, { body: input, schema: MergeStudentResponse }),
  // T197: the existing guardian endpoints, every response validated with the contract schema.
  addGuardian: (studentId, input) =>
    api.post(`/students/${studentId}/guardians`, { body: input, schema: GuardianRelationshipSchema }),
  lookupGuardians: (query) => api.post("/guardians/lookup", { body: query, schema: GuardianLookupResponse }),
  relationshipHistory: async (rid) =>
    (await api.get(`/guardian-relationships/${rid}/history`, { schema: RelationshipHistoryResponse })).items,
  updateRelationship: (rid, input) =>
    api.patch(`/guardian-relationships/${rid}`, { body: input, schema: RelationshipStateResponse }),
  restrictRelationship: (rid, input) =>
    api.post(`/guardian-relationships/${rid}/restrict`, { body: input, schema: RelationshipStateResponse }),
  endRelationship: (rid, input) =>
    api.post(`/guardian-relationships/${rid}/end`, { body: input, schema: RelationshipStateResponse }),
  verifyRelationship: async (rid, input) => {
    await api.post(`/guardian-relationships/${rid}/verify`, {
      body: input,
      schema: VerifyRelationshipResponse,
    });
  },
};
