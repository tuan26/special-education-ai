import type { OrgRole } from "@sea/contracts";

/**
 * Permission matrix (T028). MUST mirror specs/001-foundation-auth-tenancy/contracts/permissions.md §2;
 * tests/unit/authz/policy-matrix.test.ts parses that table and compares every cell.
 * O = whole organization, B = branches in the actor's scope, self = own resources only, null = denied.
 *
 * 002 (T027) adds per-child grants (specs/002-student-profile/contracts/permissions.md §1–§2):
 * PC = assigned to the child · PCL = lead specialist · PCT = consulting specialist · LK = verified guardian link ·
 * R = valid "access with reason" session. They pass `can()` at ROLE level only; the per-child decision is made by
 * `assertStudentLevel` (students/access) and, independently, by RLS `app_student_levels`. Default deny.
 */
export type Grant = "O" | "B" | "self" | "PC" | "PCL" | "PCT" | "LK" | "R" | null;
export type NonNullGrant = Exclude<Grant, null>;
/** Parenthesised notes of the 002 table: "(chỉ S0)", "(trẻ của mình)", "(nguồn)", "(đích)". */
export type GrantQualifier = "s0_only" | "own_child" | "source_branch" | "target_branch";
/** One alternative of a cell: ALL grants must hold ("PCT+R"). */
export interface GrantAlternative {
  readonly grants: readonly NonNullGrant[];
  readonly qualifier?: GrantQualifier;
}
/** A cell: any alternative suffices ("PCL; PCT+R"); "by_level" = decided by the child's level (document.read). */
export type GrantCell = readonly GrantAlternative[] | "by_level" | null;
/** Grants evaluated per child (SubjectAccessProvider "student"), not by organization/branch scope. */
export const PER_CHILD_GRANTS: readonly NonNullGrant[] = ["PC", "PCL", "PCT", "LK", "R"];
export const ROLES: readonly OrgRole[] = [
  "owner",
  "branch_manager",
  "specialist",
  "teacher",
  "parent",
  "admin_staff",
];

type Row = readonly [
  owner: Grant,
  branchManager: Grant,
  specialist: Grant,
  teacher: Grant,
  parent: Grant,
  adminStaff: Grant,
];

const MATRIX = {
  "org.read": ["O", "O", "O", "O", "O", "O"],
  "org.update": ["O", null, null, null, null, null],
  "module.read": ["O", "O", "O", "O", "O", "O"],
  "branch.read": ["O", "B", "B", "B", null, "B"],
  "branch.create": ["O", null, null, null, null, null],
  "branch.update": ["O", "B", null, null, null, null],
  "branch.set_status": ["O", null, null, null, null, null],
  "member.read": ["O", "B", "B", null, null, "B"],
  "member.invite": ["O", "B", null, null, null, null],
  "member.create_username": ["O", "B", null, null, null, null],
  "member.assign_role": ["O", "B", null, null, null, null],
  "member.deactivate": ["O", "B", null, null, null, null],
  "recovery.org_assist": ["O", "B", null, null, null, null],
  "member.replace_account": ["O", "B", null, null, null, null],
  "audit.read": ["O", "B", null, null, null, null],
  "export.org_admin": ["O", null, null, null, null, null],
  "export.audit_events": ["O", "B", null, null, null, null],
  "session.manage_own": ["self", "self", "self", "self", "self", "self"],
  "mfa.manage_own": ["self", "self", "self", "self", "self", "self"],
} as const satisfies Record<string, Row>;

/**
 * 002 matrix (T027). MUST mirror specs/002-student-profile/contracts/permissions.md §2 (compared cell by cell).
 * Compact cell notation: alternatives separated by ";", conjunction by "+", qualifier after ":"; "-" = denied.
 * Order: owner, branch_manager, specialist, teacher, parent, admin_staff.
 */
const MATRIX_002_SPEC = {
  "student.read_minimal": ["O", "B", "PC; B:s0_only", "PC", "-", "B"],
  "student.read_admin": ["O", "B", "PC", "-", "-", "B"],
  "student.create": ["O", "B", "-", "-", "-", "B"],
  "student.update_basic": ["O", "B", "-", "-", "-", "B"],
  "student.set_status": ["O", "B", "-", "-", "-", "B"],
  "student.merge": ["O", "B", "-", "-", "-", "-"],
  "student.delete_mistaken": ["O", "B", "-", "-", "-", "-"],
  "student.draft.manage": ["self", "self", "-", "-", "-", "self"],
  "guardian.manage": ["O", "B", "-", "-", "-", "B"],
  "guardian.verify_relationship": ["O", "B", "-", "-", "-", "-"],
  "guardian_link.create": ["O", "B", "-", "-", "-", "B"],
  "guardian_link.decide": ["O", "B", "-", "-", "-", "-"],
  "guardian.read_my_children": ["-", "-", "-", "-", "LK", "-"],
  "assignment.manage": ["O", "B", "-", "-", "-", "-"],
  "consent.record": ["O", "B", "-", "-", "-", "B"],
  "consent.read_state": ["O", "B", "PC", "-", "LK:own_child", "B"],
  "consent.form.manage": ["O", "-", "-", "-", "-", "-"],
  "dsr.record": ["O", "B", "-", "-", "-", "B"],
  "dsr.process": ["O", "B", "-", "-", "-", "-"],
  "profile.read": ["O", "B", "PC", "PC", "-", "-"],
  "profile.read_family": ["O", "B", "PC", "-", "-", "-"],
  "profile.edit_domains": ["-", "-", "PCL", "-", "-", "-"],
  "profile.add_quick_items": ["-", "-", "PC", "PC", "-", "-"],
  "profile.edit_items": ["-", "-", "PC", "-", "-", "-"],
  "profile.share_family_priority": ["O", "B", "PCL", "-", "-", "-"],
  "profile.mark_essential_safety": ["O", "B", "PCL", "-", "-", "-"],
  "consent_review.decide": ["O", "B", "-", "-", "-", "-"],
  "prior_assessment.create": ["-", "-", "PCL", "-", "-", "-"],
  "s3.read_meta": ["O", "B", "PC", "-", "-", "-"],
  "s3.read_content": ["R", "R", "PCL; PCT+R", "-", "-", "-"],
  "s3.create": ["O", "B", "PC", "-", "-", "-"],
  "s3.verify": ["R", "-", "PCL; PCT+R", "-", "-", "-"],
  "s3.share_recommendation": ["-", "-", "PCL", "-", "-", "-"],
  "shared_recommendation.read": ["O", "B", "PC", "PC", "-", "-"],
  "sensitive_access.open": ["O", "B", "PCT", "-", "-", "-"],
  "sensitive_access.list_all": ["O", "-", "-", "-", "-", "-"],
  "document.upload": ["O", "B", "PC", "-", "-", "B"],
  "document.read": ["L", "L", "L", "L", "L", "L"],
  "document.delete": ["O", "B", "-", "-", "-", "-"],
  "timeline.read": ["O", "B", "PC", "PC", "-", "-"],
  "milestone.add": ["-", "-", "PC", "PC", "-", "-"],
  "import.run": ["O", "B", "-", "-", "-", "B"],
  "import.undo": ["O", "self", "-", "-", "-", "self"],
  "export.students_list": ["O", "B", "-", "-", "-", "-"],
  "export.students_pseudonymized": ["O", "B", "-", "-", "-", "-"],
  "export.student_bundle": ["O", "B", "-", "-", "-", "-"],
  "transfer.request": ["O", "B:source_branch", "-", "-", "-", "-"],
  "transfer.decide": ["O", "B:target_branch", "-", "-", "-", "-"],
  "access_log.read": ["O", "B", "-", "-", "-", "-"],
  "student_settings.manage": ["O", "-", "-", "-", "-", "-"],
} as const satisfies Record<string, readonly [string, string, string, string, string, string]>;

function parseSpecCell(spec: string): GrantCell {
  if (spec === "-") return null;
  if (spec === "L") return "by_level";
  return spec.split(";").map((alt) => {
    const [grants, qualifier] = alt.trim().split(":");
    const g = grants!.split("+").map((x) => x.trim() as NonNullGrant);
    return qualifier ? { grants: g, qualifier: qualifier as GrantQualifier } : { grants: g };
  });
}

export type Action001 = keyof typeof MATRIX;
export type Action002 = keyof typeof MATRIX_002_SPEC;
export type Action = Action001 | Action002;
export const ACTIONS_002 = Object.keys(MATRIX_002_SPEC) as Action002[];
export const ACTIONS = [...(Object.keys(MATRIX) as Action001[]), ...ACTIONS_002] as Action[];

const MATRIX_002 = new Map<Action002, readonly GrantCell[]>(
  ACTIONS_002.map((a) => [a, MATRIX_002_SPEC[a].map(parseSpecCell)]),
);

const is002 = (action: Action): action is Action002 => MATRIX_002.has(action as Action002);

/** Full cell for an action × role (alternatives, qualifiers). 001 cells are single-grant alternatives. */
export function grantRuleFor(action: Action, role: OrgRole): GrantCell {
  const i = ROLES.indexOf(role);
  if (i < 0) return null;
  if (is002(action)) return MATRIX_002.get(action)![i] ?? null;
  const g = (MATRIX as Record<string, readonly Grant[]>)[action]?.[i] ?? null;
  return g === null ? null : [{ grants: [g] }];
}

/**
 * Single grant (001 contract). For a composite 002 cell this is the first grant of the first alternative;
 * "by_level" is reported as "PC" (per-child, decided by levels). Use grantRuleFor() for the full rule.
 */
export function grantFor(action: Action, role: OrgRole): Grant {
  const cell = grantRuleFor(action, role);
  if (cell === null) return null;
  if (cell === "by_level") return "PC";
  return cell[0]?.grants[0] ?? null;
}

/** 002 actions that additionally require MFA (permissions.md §2, D-16 extension). */
const MFA_ACTIONS_002: ReadonlySet<string> = new Set([
  "student.merge",
  "student.delete_mistaken",
  "guardian.verify_relationship",
  "guardian_link.decide",
]);

/** Actions that require a verified second factor in the session (D-16, permissions.md §4). */
export function requiresMfa(action: Action): boolean {
  return (
    (action.startsWith("member.") && action !== "member.read") ||
    action.startsWith("recovery.") ||
    action.startsWith("export.") ||
    MFA_ACTIONS_002.has(action)
  );
}

/** 002 actions marked 🔐: recent re-authentication (≤ 15 minutes) required (permissions.md §2). */
const REAUTH_ACTIONS_002: ReadonlySet<string> = new Set([
  "student.merge",
  "student.delete_mistaken",
  "import.undo",
]);
export function requiresRecentAuth(action: Action): boolean {
  return REAUTH_ACTIONS_002.has(action);
}

/** Roles whose holders must use MFA (D-16, FR-014). */
export const MFA_REQUIRED_ROLES: readonly OrgRole[] = ["owner", "branch_manager"];
