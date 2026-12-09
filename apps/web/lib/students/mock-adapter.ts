/**
 * SYNTHETIC adapter (GIẢ LẬP) for prototypes, unit tests and Playwright — NEVER used in production.
 * `useStudentData()` only loads this module when `chooseDataSourceKind()` returns "mock", which requires
 * NEXT_PUBLIC_APP_ENV ∈ {development, test}. It imitates the contract's access rules (teacher/specialist only see
 * assigned children, branch manager only their branch, tabs hidden by role) so screens behave like the real API.
 */
import type { OrgRole } from "@sea/contracts";
import { ApiError } from "@/lib/api/errors";
import type { StudentDataSource } from "./data-source";
import {
  MOCK_ASSIGNABLE,
  MOCK_ASSIGNMENT_HISTORY,
  MOCK_BRANCHES,
  MOCK_DOMAINS,
  MOCK_EXTERNAL,
  MOCK_GUARDIANS,
  MOCK_MERGE_DETAILS,
  MOCK_OUT_OF_SCOPE_PHONE,
  MOCK_RECORDED_BY,
  MOCK_PRIOR_ASSESSMENTS,
  MOCK_PROFILE,
  MOCK_STUDENTS,
  MOCK_TRANSFERS,
  MOCK_UPDATES,
  MOCK_VIEWER,
  mockStudentNumber,
  type MockStudent,
} from "./mock-fixtures";
import { normalizeForSearch } from "./search";
import {
  DOMAIN_CODES,
  type BranchTransfer,
  type CompletenessGroup,
  type GuardianRelationship,
  type RelationshipChange,
  type RelationshipHistoryItem,
  type ImportField,
  type MergeFieldState,
  type MergePreview,
  type StudentAssignment,
  type StudentDraft,
  type StudentListItem,
  type StudentTab,
} from "./types";

export interface MockViewer {
  role: OrgRole | null;
  /** Branch scope for branch roles (first branch when unknown). */
  branchId?: string | null;
}

const ALL_GROUPS: CompletenessGroup[] = [
  "guardian_with_authority",
  "consent_m1",
  "assignees",
  "safety_notes",
  "strength",
  "interest",
  "support_need",
  "development_domains",
];

// Mutable per page load so create/assign actions are visible on the next read.
const state = {
  students: MOCK_STUDENTS.map((s) => ({ ...s })),
  assignments: structuredClone(MOCK_ASSIGNMENT_HISTORY) as Record<number, StudentAssignment[]>,
  transfers: structuredClone(MOCK_TRANSFERS) as BranchTransfer[],
  guardians: structuredClone(MOCK_GUARDIANS) as Record<number, GuardianRelationship[]>,
  history: {} as Record<string, RelationshipHistoryItem[]>,
  drafts: [] as StudentDraft[],
  seq: 100,
};

/** Resets the in-memory store (unit tests). */
export function resetMockStore() {
  state.students = MOCK_STUDENTS.map((s) => ({ ...s }));
  state.assignments = structuredClone(MOCK_ASSIGNMENT_HISTORY);
  state.transfers = structuredClone(MOCK_TRANSFERS);
  state.guardians = structuredClone(MOCK_GUARDIANS);
  state.history = {};
  state.drafts = [];
  state.seq = 100;
}

/** "0900 000 101" → "+84900000101" (the mock stores phones like the API). */
const toE164 = (raw: string) => {
  const d = raw.replace(/[^\d+]/g, "");
  return d.startsWith("+84") ? d : d.startsWith("0") ? `+84${d.slice(1)}` : d;
};

/** Server draft used by the `xung-dot` scenario (T201). */
export const CONFLICT_DRAFT_ID = "draft-xung-dot";
const notFound = () => new ApiError({ status: 404, code: "not_found" });
/**
 * Demo/test scenarios from the address bar (synthetic adapter only): `?gia-lap=cho` keeps loading, `?gia-lap=loi`
 * fails like a server error, `?gia-lap=rong` returns empty lists. Lets every screen show its loading/error/empty state.
 * `?gia-lap=xung-dot` (T201): the server draft `draft-xung-dot` was changed elsewhere after the device draft was saved.
 */
export type MockScenario = "cho" | "loi" | "rong" | "xung-dot" | null;
export function mockScenario(): MockScenario {
  if (typeof window === "undefined") return null;
  const v = new URLSearchParams(window.location.search).get("gia-lap");
  return v === "cho" || v === "loi" || v === "rong" || v === "xung-dot" ? v : null;
}
const empty = () => mockScenario() === "rong";
async function pause() {
  const scenario = mockScenario();
  await new Promise((r) => setTimeout(r, scenario === "cho" ? 600_000 : 120));
  if (scenario === "loi") throw new ApiError({ status: 500, code: "internal_error" });
}

function tabsFor(role: OrgRole | null): StudentTab[] {
  switch (role) {
    case "owner":
    case "branch_manager":
    case "specialist":
      return [
        "overview",
        "guardians",
        "external_records",
        "development",
        "strengths_needs",
        "history",
        "documents",
      ];
    case "teacher":
      return ["overview", "development", "strengths_needs", "history", "documents"];
    case "admin_staff":
      return ["overview", "guardians", "history", "documents"];
    default:
      return [];
  }
}

export function createMockStudentData(viewer: MockViewer): StudentDataSource {
  const me =
    viewer.role === "teacher"
      ? MOCK_VIEWER.teacher.membershipId
      : viewer.role === "specialist"
        ? MOCK_VIEWER.specialist.membershipId
        : null;
  const branchScope =
    viewer.role === "branch_manager"
      ? (MOCK_BRANCHES.find((b) => b.id === viewer.branchId)?.id ?? MOCK_BRANCHES[0]!.id)
      : null;

  const assigneesOf = (s: MockStudent) => {
    const n = mockStudentNumber(s.id);
    const history = state.assignments[n];
    if (!history) return s.assignees;
    return history
      .filter((a) => !a.endsOn)
      .map((a) => ({ membershipId: a.membershipId, displayName: a.displayName, careRole: a.careRole }));
  };

  const visible = () =>
    state.students.filter((s) => {
      if (!viewer.role || viewer.role === "parent") return false;
      if (me) return assigneesOf(s).some((a) => a.membershipId === me);
      if (branchScope) return s.branch.id === branchScope;
      return true;
    });

  const find = (sid: string) => {
    const s = visible().find((x) => x.id === sid);
    if (!s) throw notFound();
    return s;
  };

  const isManager =
    viewer.role === "owner" || viewer.role === "branch_manager" || viewer.role === "admin_staff";

  // T197 helpers (guardian tab). Owner / branch manager / admin staff hold guardian.manage.
  const isGuardianManager = isManager;
  const actorName = () => (viewer.role === "admin_staff" ? "Hành chính Hoa Sen (GIẢ LẬP)" : MOCK_RECORDED_BY);
  const guardianScope = (sid: string) => {
    if (!isGuardianManager) throw notFound();
    return find(sid);
  };
  /** Guardians of the children the viewer can see (the in-scope lookup of FR-011). */
  const allGuardians = () => {
    const seen = new Map<string, GuardianRelationship["guardian"]>();
    for (const s of visible())
      for (const r of state.guardians[mockStudentNumber(s.id)] ?? []) seen.set(r.guardian.id, r.guardian);
    return [...seen.values()];
  };
  const findRelationship = (rid: string) => {
    if (!isGuardianManager) throw notFound();
    for (const s of visible()) {
      const rel = (state.guardians[mockStudentNumber(s.id)] ?? []).find((r) => r.id === rid);
      if (rel) return rel;
    }
    throw notFound();
  };
  const seededHistory = (rel: GuardianRelationship): RelationshipHistoryItem[] => [
    {
      id: `${rel.id}-h1`,
      occurredAt: "2026-09-07T02:00:00Z",
      change: "created",
      actorName: MOCK_RECORDED_BY,
    },
    ...(rel.verificationStatus === "verified"
      ? [
          {
            id: `${rel.id}-h2`,
            occurredAt: rel.verifiedAt ?? "2026-09-08T02:00:00Z",
            change: "verified" as const,
            actorName: rel.verifiedByName ?? MOCK_RECORDED_BY,
          },
        ]
      : []),
    ...(rel.status === "restricted"
      ? [
          {
            id: `${rel.id}-h3`,
            occurredAt: "2026-10-02T02:00:00Z",
            change: "restricted" as const,
            actorName: MOCK_RECORDED_BY,
          },
        ]
      : []),
  ];
  const record = (rid: string, change: RelationshipChange) => {
    const rel = findRelationship(rid);
    const list = (state.history[rid] ??= change === "created" ? [] : seededHistory(rel));
    state.seq += 1;
    list.push({
      id: `${rid}-c${state.seq}`,
      occurredAt: new Date(Date.now() + state.seq).toISOString(),
      change,
      actorName: actorName(),
    });
  };
  const relState = (rel: GuardianRelationship, affectedLinks: number) => ({
    relationshipId: rel.id,
    status: rel.status,
    verificationStatus: rel.verificationStatus,
    version: rel.version,
    affectedLinks,
  });

  const toItem = (s: MockStudent): StudentListItem => ({
    id: s.id,
    studentCode: s.studentCode,
    fullName: s.fullName,
    ...(s.preferredName ? { preferredName: s.preferredName } : {}),
    birthMonth: s.birthMonth,
    branchId: s.branch.id,
    branchName: s.branch.name,
    status: s.status,
    isSynthetic: true,
    assignees: assigneesOf(s),
    // Completeness and flags are management information (FR-009a); teachers do not get them.
    ...(isManager ? { completeness: { done: 8 - s.missing.length, total: 8 as const }, flags: s.flags } : {}),
  });

  const card = (s: MockStudent) => ({
    id: s.id,
    fullName: s.fullName,
    ...(s.preferredName ? { preferredName: s.preferredName } : {}),
    birthMonth: s.birthMonth,
    isSynthetic: true,
    branchName: s.branch.name,
  });

  /** Same classification as the database plan (migration 0030): same / kept / fill / conflict. */
  const mergeState = (merged: string | null, kept: string | null): MergeFieldState =>
    (merged ?? "") === (kept ?? "") ? "same" : !merged ? "kept" : !kept ? "fill" : "conflict";
  const mergeFields = (src: MockStudent, dst: MockStudent) => {
    const extra = (x: MockStudent) => MOCK_MERGE_DETAILS[mockStudentNumber(x.id)] ?? {};
    const values = (x: MockStudent): Record<string, string | null> => ({
      full_name: x.fullName,
      preferred_name: x.preferredName ?? null,
      date_of_birth: x.dateOfBirth,
      home_language: extra(x).homeLanguage ?? null,
      group_label: x.groupLabel ?? null,
      admin_note: extra(x).adminNote ?? null,
    });
    const a = values(src);
    const b = values(dst);
    return Object.keys(a)
      .map((field) => ({
        field,
        state: mergeState(a[field] ?? null, b[field] ?? null),
        keptValue: b[field] ?? null,
        mergedValue: a[field] ?? null,
      }))
      .filter((f) => !(f.state === "same" && f.keptValue === null));
  };
  const mergeToken = (src: MockStudent, dst: MockStudent) => `gia-lap.${src.id}.${dst.id}.${state.seq}`;

  const profile = (s: MockStudent, kind: string) =>
    (MOCK_PROFILE[mockStudentNumber(s.id)] ?? []).filter((i) => i.kind === kind && i.status === "active");

  return {
    kind: "mock",

    async search(query) {
      await pause();
      const q = query.q && query.q.trim().length >= 2 ? normalizeForSearch(query.q) : null;
      const items = visible()
        .filter(
          (s) =>
            !q || normalizeForSearch(`${s.fullName} ${s.preferredName ?? ""} ${s.studentCode}`).includes(q),
        )
        .filter((s) => !query.branchId || s.branch.id === query.branchId)
        .filter((s) => !query.status?.length || query.status.includes(s.status))
        .filter((s) => !query.flags?.length || query.flags.every((f) => s.flags.includes(f)))
        // Alphabetical by given name (Vietnamese order) — never by progress (FR-081a).
        .sort((a, b) =>
          (a.fullName.split(" ").at(-1) ?? "").localeCompare(b.fullName.split(" ").at(-1) ?? "", "vi"),
        )
        .map(toItem);
      return { items: empty() ? [] : items, nextCursor: null };
    },

    async getStudent(sid) {
      await pause();
      const s = find(sid);
      const showS1 = viewer.role !== "teacher";
      return {
        ...toItem(s),
        ...(showS1
          ? {
              dateOfBirth: s.dateOfBirth,
              dobPrecision: "day" as const,
              startsOn: s.startsOn,
              groupLabel: s.groupLabel ?? "",
            }
          : {}),
        tabs: tabsFor(viewer.role),
        completeness: {
          done: 8 - s.missing.length,
          total: 8,
          missing: ALL_GROUPS.filter((g) => s.missing.includes(g)).map((group) => ({ group })),
        },
        warnings:
          s.missing.includes("guardian_with_authority") && s.status !== "intake"
            ? [{ code: "no_consent_authority_guardian" as const }]
            : mockStudentNumber(s.id) === 1 && isManager
              ? [{ code: "restricted_guardian" as const }]
              : [],
        version: 1,
        ...(s.mergedIntoCode ? { mergedIntoCode: s.mergedIntoCode } : {}),
      };
    },

    async getTeacherCard(sid) {
      await pause();
      const s = find(sid);
      const safety = profile(s, "safety_note");
      const n = mockStudentNumber(s.id);
      const all = {
        interests: profile(s, "interest"),
        strengths: profile(s, "strength"),
        helpfulSupports: profile(s, "helpful_support"),
        motivators: profile(s, "motivator"),
        appliedApproaches: profile(s, "applied_approach"),
      };
      return {
        student: card(s),
        profileVisible: true,
        safetyNotes: safety,
        interests: all.interests.slice(0, 3),
        strengths: all.strengths.slice(0, 3),
        supportNeeds: profile(s, "support_need"),
        helpfulSupports: all.helpfulSupports.slice(0, 3),
        motivators: all.motivators.slice(0, 3),
        appliedApproaches: all.appliedApproaches.slice(0, 3),
        counts: Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v.length])),
        developmentDomains: (MOCK_DOMAINS[n] ?? []).filter((dm) => dm.dataState !== "no_data"),
        assignees: assigneesOf(s),
        sharedRecommendations:
          n === 1
            ? [
                {
                  text: "Nói ngắn, kèm hình ảnh; cho bé thời gian 5 giây để trả lời.",
                  facilityName: "Trung tâm Ngôn ngữ Sao Mai (GIẢ LẬP)",
                  examinedOn: "2026-10-21",
                },
              ]
            : [],
        safetyState: safety.length
          ? "has_data"
          : s.missing.includes("safety_notes")
            ? "no_data"
            : "none_confirmed",
        primaryContactName:
          state.guardians[n]?.find((g) => g.isPrimaryContact)?.guardian.fullName ?? "Phụ huynh (GIẢ LẬP)",
        hasRestrictedGuardian: state.guardians[n]?.some((g) => g.status === "restricted") ?? false,
      };
    },

    async mergePreview(sid, keptId): Promise<MergePreview> {
      await pause();
      if (viewer.role !== "owner" && viewer.role !== "branch_manager") throw notFound();
      const src = find(sid);
      const dst = find(keptId);
      if (src.id === dst.id || src.status === "merged" || dst.status === "merged")
        throw new ApiError({ status: 409, code: "invalid_transition" });
      const n = mockStudentNumber(src.id);
      const keptAssignees = assigneesOf(dst);
      const summary = (x: MockStudent) => ({
        id: x.id,
        studentCode: x.studentCode,
        fullName: x.fullName,
        branchName: x.branch.name,
        status: x.status,
      });
      return {
        kept: summary(dst),
        merged: summary(src),
        fields: mergeFields(src, dst),
        history: {
          timelineEvents: 3,
          profileItems: (MOCK_PROFILE[n] ?? []).length,
          externalAssessments: (MOCK_EXTERNAL[n] ?? []).length,
          documents: 0,
          guardianRelationships: (state.guardians[n] ?? []).length,
          assignments: assigneesOf(src).length,
        },
        guardians: (state.guardians[n] ?? [])
          .filter((g) => g.status !== "ended")
          .map((g) => ({
            relationshipId: g.id,
            guardianName: g.guardian.fullName,
            outcome: "move" as const,
            verificationLowered: false,
            restrictionKept: false,
          })),
        consentRecords: 0,
        assignments: assigneesOf(src).map((a, i) => ({
          assignmentId: `${src.id}-a${i}`,
          memberName: a.displayName,
          careRole: a.careRole,
          outcome: keptAssignees.some((k) => k.membershipId === a.membershipId && k.careRole === a.careRole)
            ? ("duplicate" as const)
            : ("move" as const),
        })),
        previewToken: mergeToken(src, dst),
        expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      };
    },

    async merge(sid, input) {
      await pause();
      if (viewer.role !== "owner" && viewer.role !== "branch_manager") throw notFound();
      const src = find(sid);
      const dst = find(input.mergeIntoId);
      if (input.previewToken !== mergeToken(src, dst))
        throw new ApiError({ status: 409, code: "merge_preview_stale" });
      const fields = mergeFields(src, dst);
      const missing = fields.filter((f) => f.state === "conflict" && !input.choices[f.field]);
      if (missing.length) throw new ApiError({ status: 400, code: "validation_failed" });
      const taken = fields
        .filter((f) =>
          f.state === "conflict"
            ? input.choices[f.field] === "merged"
            : f.state === "fill" && !input.skipFill.includes(f.field),
        )
        .map((f) => f.field);
      const kept = state.students.find((x) => x.id === dst.id)!;
      if (taken.includes("full_name")) kept.fullName = src.fullName;
      if (taken.includes("preferred_name") && src.preferredName) kept.preferredName = src.preferredName;
      if (taken.includes("date_of_birth")) {
        kept.dateOfBirth = src.dateOfBirth;
        kept.birthMonth = src.birthMonth;
      }
      if (taken.includes("group_label") && src.groupLabel) kept.groupLabel = src.groupLabel;
      const gone = state.students.find((x) => x.id === src.id)!;
      gone.status = "merged";
      gone.mergedIntoCode = kept.studentCode;
      state.seq += 1;
      return { mergedId: src.id, mergedIntoId: dst.id, moved: { timelineEvents: 3 }, takenFromMerged: taken };
    },

    async getSpecialistOverview(sid) {
      await pause();
      if (viewer.role === "teacher" || viewer.role === "admin_staff") throw notFound();
      const s = find(sid);
      const n = mockStudentNumber(s.id);
      return {
        student: card(s),
        domains:
          MOCK_DOMAINS[n] ??
          DOMAIN_CODES.map((domainCode) => ({ domainCode, dataState: "no_data" as const })),
        priorAssessments: MOCK_PRIOR_ASSESSMENTS[n] ?? [],
        externalAssessments: MOCK_EXTERNAL[n] ?? [],
        strengths: profile(s, "strength"),
        supportNeeds: profile(s, "support_need"),
        familyPriorities: profile(s, "family_priority"),
        appliedApproaches: profile(s, "applied_approach"),
        recentUpdates: MOCK_UPDATES[n] ?? [],
      };
    },

    async listGuardians(sid) {
      await pause();
      if (viewer.role === "teacher") throw notFound();
      if (empty()) return [];
      return structuredClone(state.guardians[mockStudentNumber(find(sid).id)] ?? []);
    },

    // T197 — same rules as the API: guardian.manage roles only, new relationships unverified, optimistic version.
    async addGuardian(sid, input) {
      await pause();
      const s = guardianScope(sid);
      const n = mockStudentNumber(s.id);
      const list = (state.guardians[n] ??= []);
      let guardian: GuardianRelationship["guardian"];
      if (input.guardianId) {
        const known = allGuardians().find((g) => g.id === input.guardianId);
        if (!known) throw notFound();
        if (list.some((r) => r.guardian.id === known.id && r.status !== "ended"))
          throw new ApiError({ status: 409, code: "conflict" });
        guardian = known;
      } else {
        state.seq += 1;
        guardian = {
          id: `00000000-0000-7002-8000-${String(900000 + state.seq).padStart(12, "0")}`,
          fullName: input.guardian!.fullName,
          phone: toE164(input.guardian!.phone),
          ...(input.guardian!.email ? { email: input.guardian!.email } : {}),
        };
      }
      if (input.isPrimaryContact) for (const r of list) r.isPrimaryContact = false;
      state.seq += 1;
      const rel: GuardianRelationship = {
        id: `00000000-0000-7002-8000-${String(910000 + state.seq).padStart(12, "0")}`,
        guardian,
        relationType: input.relationType,
        hasConsentAuthority: input.hasConsentAuthority,
        mayBeContacted: input.mayBeContacted,
        isPrimaryContact: input.isPrimaryContact,
        status: "active",
        verificationStatus: "unverified",
        version: 1,
        accountLinks: [],
      };
      list.push(rel);
      record(rel.id, "created");
      return structuredClone(rel);
    },

    async lookupGuardians(q) {
      await pause();
      if (!isGuardianManager) throw notFound();
      const phone = q.phone ? toE164(q.phone) : null;
      const name = q.name ? normalizeForSearch(q.name) : null;
      const inScope = allGuardians()
        .filter(
          (g) =>
            (phone && g.phone === phone) ||
            (q.email && g.email === q.email.toLowerCase()) ||
            (name && normalizeForSearch(g.fullName).includes(name)),
        )
        .map((g) => ({
          id: g.id,
          fullName: g.fullName,
          phone: g.phone ?? "",
          ...(g.email ? { email: g.email } : {}),
        }));
      return { inScope, existsOutOfScope: !inScope.length && phone === MOCK_OUT_OF_SCOPE_PHONE };
    },

    async relationshipHistory(rid) {
      await pause();
      const rel = findRelationship(rid);
      return structuredClone(state.history[rid] ?? seededHistory(rel)).sort((a, b) =>
        b.occurredAt.localeCompare(a.occurredAt),
      );
    },

    async updateRelationship(rid, input) {
      await pause();
      const rel = findRelationship(rid);
      if (input.version !== rel.version) throw new ApiError({ status: 409, code: "version_conflict" });
      const reverify =
        rel.verificationStatus === "verified" &&
        ((input.relationType !== undefined && input.relationType !== rel.relationType) ||
          (input.hasConsentAuthority !== undefined && input.hasConsentAuthority !== rel.hasConsentAuthority));
      if (input.isPrimaryContact)
        for (const list of Object.values(state.guardians))
          if (list.includes(rel)) for (const r of list) r.isPrimaryContact = r === rel;
      if (input.relationType) rel.relationType = input.relationType;
      if (input.hasConsentAuthority !== undefined) rel.hasConsentAuthority = input.hasConsentAuthority;
      if (input.mayBeContacted !== undefined) rel.mayBeContacted = input.mayBeContacted;
      rel.version += 1;
      record(rid, "updated");
      if (reverify) {
        rel.verificationStatus = "unverified";
        delete rel.verifiedAt;
        delete rel.verifiedByName;
        record(rid, "unverified");
      }
      return relState(rel, 0);
    },

    async restrictRelationship(rid) {
      await pause();
      const rel = findRelationship(rid);
      if (rel.status !== "active") throw new ApiError({ status: 409, code: "invalid_transition" });
      rel.status = "restricted";
      rel.version += 1;
      const affected = rel.accountLinks.filter((l) => l.status === "verified" || l.status === "pending");
      for (const l of affected) l.status = "revoked";
      record(rid, "restricted");
      return relState(rel, affected.length);
    },

    async endRelationship(rid) {
      await pause();
      const rel = findRelationship(rid);
      if (rel.status === "ended") throw new ApiError({ status: 409, code: "invalid_transition" });
      rel.status = "ended";
      rel.isPrimaryContact = false;
      rel.version += 1;
      const affected = rel.accountLinks.filter((l) => l.status === "verified" || l.status === "pending");
      for (const l of affected) l.status = "revoked";
      record(rid, "ended");
      return relState(rel, affected.length);
    },

    async verifyRelationship(rid, input) {
      await pause();
      if (viewer.role !== "owner" && viewer.role !== "branch_manager") throw notFound();
      const rel = findRelationship(rid);
      if (!input.evidenceTypes.length) throw new ApiError({ status: 400, code: "validation_failed" });
      if (rel.status !== "active" || rel.verificationStatus === "verified")
        throw new ApiError({ status: 409, code: "invalid_transition" });
      rel.verificationStatus = "verified";
      rel.verifiedAt = new Date().toISOString();
      rel.verifiedByName = actorName();
      rel.version += 1;
      record(rid, "verified");
    },

    async listAssignments(sid) {
      await pause();
      const s = find(sid);
      const n = mockStudentNumber(s.id);
      return (
        state.assignments[n] ??
        s.assignees.map((a, i) => ({ id: `${s.id}-a${i}`, ...a, startsOn: s.startsOn }))
      ).map((a) => ({ ...a }));
    },

    async listAssignable(sid, careRole) {
      await pause();
      find(sid);
      const role = careRole === "lead_teacher" || careRole === "teacher" ? "teacher" : "specialist";
      return MOCK_ASSIGNABLE.filter((m) => m.role === role);
    },

    async addAssignment(sid, input) {
      await pause();
      const s = find(sid);
      const n = mockStudentNumber(s.id);
      const list: StudentAssignment[] =
        state.assignments[n] ??
        s.assignees.map((a, i) => ({ id: `${s.id}-a${i}`, ...a, startsOn: s.startsOn }));
      const isLead = input.careRole === "lead_teacher" || input.careRole === "lead_specialist";
      if (isLead && list.some((a) => a.careRole === input.careRole && !a.endsOn))
        throw new ApiError({ status: 409, code: "conflict" });
      const member = MOCK_ASSIGNABLE.find((m) => m.membershipId === input.membershipId);
      if (!member) throw new ApiError({ status: 422, code: "validation_failed" });
      const created = {
        id: `${s.id}-a${state.seq++}`,
        membershipId: member.membershipId,
        displayName: member.displayName,
        careRole: input.careRole,
        startsOn: input.startsOn,
      };
      state.assignments[n] = [...list, created];
      return created;
    },

    async endAssignment(aid, input) {
      await pause();
      for (const list of Object.values(state.assignments)) {
        const a = list.find((x) => x.id === aid);
        if (a) {
          a.endsOn = input.endsOn;
          return;
        }
      }
      throw notFound();
    },

    async listBranches(purpose) {
      await pause();
      if (purpose === "transfer_target") return MOCK_BRANCHES;
      return branchScope ? MOCK_BRANCHES.filter((b) => b.id === branchScope) : MOCK_BRANCHES;
    },

    async listTransfers() {
      await pause();
      if (!isManager || empty()) return [];
      return state.transfers.filter((t) => t.status === "pending").map((t) => ({ ...t }));
    },

    async requestTransfer(sid, input) {
      await pause();
      const s = find(sid);
      const to = MOCK_BRANCHES.find((b) => b.id === input.toBranchId);
      if (!to || to.status === "inactive" || to.id === s.branch.id)
        throw new ApiError({ status: 422, code: "validation_failed" });
      // Owner manages both branches → applied at once; a branch manager's request waits for the other branch.
      const applied = viewer.role === "owner";
      const transfer = {
        id: `transfer-${state.seq++}`,
        student: {
          id: s.id,
          fullName: s.fullName,
          ...(s.preferredName ? { preferredName: s.preferredName } : {}),
          birthMonth: s.birthMonth,
          isSynthetic: true,
        },
        fromBranchName: s.branch.name,
        toBranchName: to.name,
        effectiveOn: input.effectiveOn,
        reasonCode: input.reasonCode,
        status: applied ? ("applied" as const) : ("pending" as const),
        requestedByName: viewer.role === "owner" ? "Chủ trung tâm (giả lập)" : "Quản lý chi nhánh (giả lập)",
        createdAt: new Date().toISOString(),
      };
      if (applied) s.branch = to;
      state.transfers.push(transfer);
      return transfer;
    },

    async decideTransfer(tid, decision) {
      await pause();
      const t = state.transfers.find((x) => x.id === tid);
      if (!t || t.status !== "pending") throw notFound();
      t.status = decision === "accept" ? "applied" : "rejected";
      if (decision === "accept") {
        const s = state.students.find((x) => x.id === t.student?.id);
        const to = MOCK_BRANCHES.find((b) => b.name === t.toBranchName);
        if (s && to) s.branch = to;
      }
    },

    async createStudent(input) {
      await pause();
      const key = normalizeForSearch(input.fullName);
      const dup = state.students.find(
        (s) => normalizeForSearch(s.fullName) === key && s.dateOfBirth === input.dateOfBirth,
      );
      if (dup && !input.duplicateAcknowledged) {
        return {
          kind: "possible_duplicate",
          candidates: [
            { studentId: dup.id, studentCode: dup.studentCode, branchName: dup.branch.name, inScope: true },
          ],
        };
      }
      const n = 200 + state.seq++;
      const branch = MOCK_BRANCHES.find((b) => b.id === input.branchId) ?? MOCK_BRANCHES[0]!;
      const created: MockStudent = {
        id: `00000000-0000-7002-8000-${String(n).padStart(12, "0")}`,
        studentCode: `HS${String(n).padStart(5, "0")}`,
        fullName: input.fullName,
        ...(input.preferredName ? { preferredName: input.preferredName } : {}),
        birthMonth: `${input.dateOfBirth.slice(0, 7)}-01`,
        dateOfBirth: input.dateOfBirth,
        branch,
        status: "intake",
        startsOn: input.startsOn,
        assignees: [],
        missing: [...ALL_GROUPS],
        flags: ["no_assignee", "incomplete", "no_consent", "guardian_unverified"],
      };
      state.students.push(created);
      return {
        kind: "created",
        student: { id: created.id, studentCode: created.studentCode, fullName: created.fullName },
      };
    },

    async saveDraft(draft) {
      await pause();
      const now = new Date();
      const saved: StudentDraft = {
        id: draft.id ?? `draft-${state.seq++}`,
        payload: draft.payload,
        updatedAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + 7 * 86_400_000).toISOString(),
      };
      state.drafts = [...state.drafts.filter((d) => d.id !== saved.id), saved];
      return saved;
    },

    async listDrafts() {
      await pause();
      if (mockScenario() === "xung-dot" && !state.drafts.some((d) => d.id === CONFLICT_DRAFT_ID)) {
        const now = new Date();
        state.drafts.push({
          id: CONFLICT_DRAFT_ID,
          payload: { fullName: "Bản trên máy chủ (GIẢ LẬP)", dateOfBirth: "2020-01-15" },
          updatedAt: now.toISOString(),
          expiresAt: new Date(now.getTime() + 7 * 86_400_000).toISOString(),
        });
      }
      return state.drafts.map((d) => structuredClone(d));
    },

    async importTemplateUrl() {
      const csv =
        "﻿Họ và tên;Ngày sinh;Chi nhánh;Ngày bắt đầu học;Tên thường gọi;Họ tên người giám hộ;Số điện thoại;Quan hệ\n" +
        "Nguyễn Văn Mẫu (GIẢ LẬP);15/03/2020;Chi nhánh Hoa Sen (GIẢ LẬP);07/09/2026;Bin;Nguyễn Thị Mẫu (GIẢ LẬP);0900000000;Mẹ\n";
      return `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`;
    },

    async uploadImport(file) {
      await pause();
      return {
        batchId: `batch-${state.seq++}`,
        fileName: file.name,
        status: "needs_mapping",
        isSynthetic: true,
      };
    },

    async getMappingSuggestion() {
      await pause();
      return {
        requiredFields: ["fullName", "dateOfBirth", "branch", "startsOn"],
        columns: [
          { column: "Họ tên trẻ", sample: "Nguyễn An Khang (GIẢ LẬP)", suggested: "fullName" },
          { column: "Ngày sinh", sample: "12/04/2020", suggested: "dateOfBirth" },
          { column: "Cơ sở", sample: "Hoa Sen", suggested: "branch" },
          { column: "Ngày vào học", sample: "07/09/2026", suggested: "startsOn" },
          { column: "Tên ở nhà", sample: "Su", suggested: "preferredName" },
          { column: "Phụ huynh", sample: "Nguyễn Thị Mẫu (GIẢ LẬP)", suggested: "guardianName" },
          { column: "SĐT", sample: "0900000000", suggested: "guardianPhone" },
          { column: "Bé thích", sample: "Bóng bay, nhạc", suggested: "interests" },
          { column: "Ghi chú khác", sample: "—", suggested: null },
        ],
      };
    },

    async confirmMapping(_bid, mapping) {
      await pause();
      const mapped = new Set(Object.values(mapping).filter(Boolean) as ImportField[]);
      const missing = (["fullName", "dateOfBirth", "branch", "startsOn"] as ImportField[]).filter(
        (f) => !mapped.has(f),
      );
      if (missing.length) throw new ApiError({ status: 422, code: "validation_failed" });
      const interestCol = Object.entries(mapping).find(([, f]) => f === "interests")?.[0] ?? "Bé thích";
      return {
        counts: { total: 150, ok: 141, warning: 6, error: 3, rejectedFields: 6 },
        rows: [
          {
            rowNumber: 2,
            status: "ok",
            displayName: "Nguyễn An Khang (GIẢ LẬP)",
            errors: [],
            rejectedFields: [],
          },
          {
            rowNumber: 3,
            status: "ok",
            displayName: "Trịnh Bảo Châu (GIẢ LẬP)",
            errors: [],
            rejectedFields: [],
          },
          {
            rowNumber: 7,
            status: "warning",
            displayName: "Mai Gia Huy (GIẢ LẬP)",
            errors: [],
            rejectedFields: [{ column: interestCol, field: "interests", reason: "consent_m1_required" }],
          },
          {
            rowNumber: 12,
            status: "warning",
            displayName: "Lâm Khả Hân (GIẢ LẬP)",
            errors: [{ column: "Họ tên trẻ", reason: "possible_duplicate" }],
            rejectedFields: [],
          },
          {
            rowNumber: 19,
            status: "error",
            displayName: "Tạ Minh Nhật (GIẢ LẬP)",
            errors: [{ column: "Ngày sinh", reason: "invalid_date" }],
            rejectedFields: [],
          },
          {
            rowNumber: 23,
            status: "error",
            displayName: "(trống)",
            errors: [{ column: "Họ tên trẻ", reason: "missing_required" }],
            rejectedFields: [],
          },
          {
            rowNumber: 41,
            status: "error",
            displayName: "Cao Thùy Dung (GIẢ LẬP)",
            errors: [
              { column: "Cơ sở", reason: "unknown_branch" },
              { column: "SĐT", reason: "invalid_phone" },
            ],
            rejectedFields: [],
          },
        ],
      };
    },
  };
}
