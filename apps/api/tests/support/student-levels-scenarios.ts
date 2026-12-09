import type { OrgRole } from "@sea/contracts";
import type {
  CareRole,
  ConsentPurposeState,
  EnrollmentStatus,
  StudentAccessFacts,
} from "../../src/modules/students/access/levels.ts";

/**
 * Shared scenario set for T009 (levels-matrix, unit) and T010 (parity TS ↔ SQL, isolation).
 * A scenario = (relation of the caller to the child) × (child condition: status, consent M1/M2, follow-up handler)
 * × (valid "access with reason" session or not). Everything is synthetic.
 *
 * RELATIONS maps every row of specs/002-student-profile/contracts/permissions.md §3 (role + relation text) to one or
 * more relation keys; NEGATIVE_RELATIONS are broken/forged contexts that must always yield ∅.
 */
export type RelationKey =
  | "owner"
  | "bm_in"
  | "bm_out"
  | "sp_lead"
  | "sp_consult"
  | "sp_none"
  | "t_lead"
  | "t_assigned"
  | "t_none"
  | "hc_in"
  | "parent_ok"
  | "parent_pending"
  | "parent_rejected"
  | "parent_revoked"
  | "parent_rel_restricted"
  | "parent_rel_ended"
  | "parent_rel_unverified"
  | "sp_assignment_ended"
  | "sp_assignment_future"
  // negative contexts (not rows of §3)
  | "sp_consult_deactivated"
  | "sp_consult_role_revoked"
  | "sp_consult_other_branch"
  | "hc_out"
  | "owner_no_role"
  | "forged_owner";

/** §3 rows: `${role}|${relation text}` exactly as written in the contract. */
export const TABLE_ROWS: Record<string, RelationKey[]> = {
  "owner|—": ["owner"],
  "branch_manager|CN của trẻ trong phạm vi": ["bm_in"],
  "branch_manager|CN ngoài phạm vi": ["bm_out"],
  "specialist|`lead_specialist` hiệu lực": ["sp_lead"],
  "specialist|`consulting_specialist` hiệu lực": ["sp_consult"],
  // an ended or not-yet-started assignment is "không phân công"
  "specialist|không phân công, CN trong phạm vi": ["sp_none", "sp_assignment_ended", "sp_assignment_future"],
  "teacher|`lead_teacher`/`teacher` hiệu lực": ["t_lead", "t_assigned"],
  "teacher|không phân công": ["t_none"],
  "admin_staff|CN trong phạm vi": ["hc_in"],
  "parent|liên kết + quan hệ đã xác minh, vai trò bao phủ CN": ["parent_ok"],
  "parent|liên kết `pending/rejected/revoked`, quan hệ `restricted/ended/unverified`": [
    "parent_pending",
    "parent_rejected",
    "parent_revoked",
    "parent_rel_restricted",
    "parent_rel_ended",
    "parent_rel_unverified",
  ],
};

export const NEGATIVE_RELATIONS: RelationKey[] = [
  "sp_consult_deactivated",
  "sp_consult_role_revoked",
  "sp_consult_other_branch",
  "hc_out",
  "owner_no_role",
  "forged_owner",
];

export const ALL_RELATIONS: RelationKey[] = [...Object.values(TABLE_ROWS).flat(), ...NEGATIVE_RELATIONS];
// (sp_assignment_ended / sp_assignment_future hold an assignment row that is not effective → same as sp_none.)

/** Role the caller acts in for each relation (null = no active role in the context). */
export const RELATION_ROLE: Record<RelationKey, OrgRole | null> = {
  owner: "owner",
  bm_in: "branch_manager",
  bm_out: "branch_manager",
  sp_lead: "specialist",
  sp_consult: "specialist",
  sp_none: "specialist",
  t_lead: "teacher",
  t_assigned: "teacher",
  t_none: "teacher",
  hc_in: "admin_staff",
  parent_ok: "parent",
  parent_pending: "parent",
  parent_rejected: "parent",
  parent_revoked: "parent",
  parent_rel_restricted: "parent",
  parent_rel_ended: "parent",
  parent_rel_unverified: "parent",
  sp_consult_deactivated: "specialist",
  sp_consult_role_revoked: "specialist",
  sp_consult_other_branch: "specialist",
  sp_assignment_ended: "specialist",
  sp_assignment_future: "specialist",
  hc_out: "admin_staff",
  owner_no_role: null,
  forged_owner: "owner", // a teacher claiming the owner role it does not hold
};

/** Relations for which a sensitive_access_sessions row can exist (CHECK active_role ∈ owner/BM/specialist). */
export const SESSION_CAPABLE = (k: RelationKey) => {
  const r = RELATION_ROLE[k];
  return r === "owner" || r === "branch_manager" || r === "specialist";
};

export interface ConsentCombo {
  M1: ConsentPurposeState;
  M2: ConsentPurposeState;
}
export interface ChildCondition {
  key: string;
  status: EnrollmentStatus;
  consent: ConsentCombo;
  /** Caller who is the assignee of the open withdrawal follow-up(s) of the withdrawn/conflicting purposes. */
  handler: RelationKey | null;
}

const ok: ConsentCombo = { M1: "granted", M2: "granted" };
const COMBOS: ConsentCombo[] = [
  ok,
  { M1: "withdrawn", M2: "granted" },
  { M1: "conflict", M2: "granted" },
  { M1: "granted", M2: "withdrawn" },
  { M1: "granted", M2: "conflict" },
  { M1: "withdrawn", M2: "withdrawn" },
  { M1: "refused", M2: "refused" },
  { M1: "none", M2: "none" },
  { M1: "refused", M2: "none" },
];
const STATUSES: EnrollmentStatus[] = ["intake", "active", "paused", "withdrawn", "merged"];
const HANDLERS: RelationKey[] = ["sp_consult", "bm_in", "t_lead", "hc_in", "sp_lead"];

export const CHILD_CONDITIONS: ChildCondition[] = [
  ...STATUSES.map((status) => ({ key: `status-${status}`, status, consent: ok, handler: null })),
  ...COMBOS.slice(1).map((consent) => ({
    key: `consent-${consent.M1}-${consent.M2}`,
    status: "active" as const,
    consent,
    handler: null,
  })),
  ...HANDLERS.flatMap(
    (handler) =>
      [
        {
          key: `handler-${handler}-w`,
          status: "active" as const,
          consent: { M1: "withdrawn", M2: "withdrawn" },
          handler,
        },
        {
          key: `handler-${handler}-c`,
          status: "active" as const,
          consent: { M1: "conflict", M2: "conflict" },
          handler,
        },
      ] as ChildCondition[],
  ),
];

export interface Scenario {
  relation: RelationKey;
  child: ChildCondition;
  session: boolean;
}

export function* scenarios(): Generator<Scenario> {
  for (const child of CHILD_CONDITIONS)
    for (const relation of ALL_RELATIONS)
      for (const session of [false, true]) yield { relation, child, session };
}

const CARE: Partial<Record<RelationKey, CareRole[]>> = {
  sp_lead: ["lead_specialist"],
  sp_consult: ["consulting_specialist"],
  t_lead: ["lead_teacher"],
  t_assigned: ["teacher"],
  // negative variants hold a consulting assignment in the DB, but their context is broken:
  sp_consult_deactivated: ["consulting_specialist"],
  sp_consult_role_revoked: ["consulting_specialist"],
  sp_consult_other_branch: ["consulting_specialist"],
};

/** Facts a correct loader must produce for the scenario (input of computeStudentLevels). */
export function factsOf(s: Scenario): StudentAccessFacts {
  const k = s.relation;
  const handler = s.child.handler === k;
  return {
    activeRole: RELATION_ROLE[k],
    student: { enrollmentStatus: s.child.status },
    membershipActive: k !== "sp_consult_deactivated",
    activeRoleCoversBranch: ![
      "bm_out",
      "sp_consult_role_revoked",
      "sp_consult_other_branch",
      "hc_out",
      "forged_owner",
    ].includes(k),
    careRoles: CARE[k] ?? [],
    reasonSessionValid: s.session,
    parentLinkVerified: k === "parent_ok",
    consent: { M1_EDUCATION_RECORD: s.child.consent.M1, M2_HEALTH_RECORD: s.child.consent.M2 },
    withdrawalHandlerFor: { M1_EDUCATION_RECORD: handler, M2_HEALTH_RECORD: handler },
  };
}
