import type { OrgRole } from "@sea/contracts";

/**
 * Permission matrix (T028). MUST mirror specs/001-foundation-auth-tenancy/contracts/permissions.md §2;
 * tests/unit/authz/policy-matrix.test.ts parses that table and compares every cell.
 * O = whole organization, B = branches in the actor's scope, self = own resources only, null = denied.
 */
export type Grant = "O" | "B" | "self" | null;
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

export type Action = keyof typeof MATRIX;
export const ACTIONS = Object.keys(MATRIX) as Action[];

export function grantFor(action: Action, role: OrgRole): Grant {
  return MATRIX[action][ROLES.indexOf(role)] ?? null;
}

/** Actions that require a verified second factor in the session (D-16, permissions.md §4). */
export function requiresMfa(action: Action): boolean {
  return (
    (action.startsWith("member.") && action !== "member.read") ||
    action.startsWith("recovery.") ||
    action.startsWith("export.")
  );
}

/** Roles whose holders must use MFA (D-16, FR-014). */
export const MFA_REQUIRED_ROLES: readonly OrgRole[] = ["owner", "branch_manager"];
