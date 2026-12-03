import type { OrgRole } from "@sea/contracts";

/**
 * Who may assign which role where — a UI mirror of the API's role policy (FR-005, FR-007, FR-010,
 * FR-010a). The server enforces it; the UI only avoids offering choices that would be refused.
 */
export interface ActorContext {
  activeRole: OrgRole | null;
  scopes: readonly ({ kind: "org" } | { kind: "branch"; branchId: string })[];
  permissions: readonly string[];
}

export interface RoleRef {
  role: OrgRole;
  branchId: string | null;
}

export interface BranchLite {
  id: string;
  name: string;
  status?: string;
}

/** Display order for role pickers. */
export const ROLE_ORDER: readonly OrgRole[] = [
  "teacher",
  "specialist",
  "parent",
  "admin_staff",
  "branch_manager",
  "owner",
];
const MANAGER_ASSIGNABLE: readonly OrgRole[] = ["teacher", "specialist", "admin_staff", "parent"];
const MANAGEMENT: readonly OrgRole[] = ["owner", "branch_manager"];
/** Username (no e-mail) accounts are only for teachers, parents and administrative staff. */
export const USERNAME_ROLES: readonly OrgRole[] = ["teacher", "parent", "admin_staff"];

export type BranchRule = "none" | "optional" | "required";

/** Owner is organization-wide only; branch manager and teacher always belong to a branch. */
export function branchRule(role: OrgRole): BranchRule {
  if (role === "owner") return "none";
  if (role === "branch_manager" || role === "teacher") return "required";
  return "optional";
}

const hasOrgScope = (ctx: ActorContext) => ctx.scopes.some((s) => s.kind === "org");
const ownBranches = (ctx: ActorContext) =>
  new Set(ctx.scopes.flatMap((s) => (s.kind === "branch" ? [s.branchId] : [])));

export function canAssign(ctx: ActorContext, r: RoleRef): boolean {
  const rule = branchRule(r.role);
  if (rule === "none" && r.branchId !== null) return false;
  if (rule === "required" && r.branchId === null) return false;
  if (ctx.activeRole === "owner") return true;
  if (ctx.activeRole !== "branch_manager") return false;
  if (!MANAGER_ASSIGNABLE.includes(r.role) || r.branchId === null) return false;
  return hasOrgScope(ctx) || ownBranches(ctx).has(r.branchId);
}

export type AssignMode = "invite" | "username" | "assign";

/** Roles the actor may offer for a given flow (needs the matching permission). */
export function assignableRoles(ctx: ActorContext, mode: AssignMode): OrgRole[] {
  const permission =
    mode === "invite"
      ? "member.invite"
      : mode === "username"
        ? "member.create_username"
        : "member.assign_role";
  if (!ctx.permissions.includes(permission)) return [];
  const base =
    ctx.activeRole === "owner" ? ROLE_ORDER : ctx.activeRole === "branch_manager" ? MANAGER_ASSIGNABLE : [];
  const allowed = mode === "username" ? base.filter((r) => USERNAME_ROLES.includes(r)) : [...base];
  return ROLE_ORDER.filter((r) => allowed.includes(r));
}

/** Branch choices for a role: whether "whole organization" is allowed and which branches. */
export function branchChoices(
  ctx: ActorContext,
  role: OrgRole,
  branches: readonly BranchLite[],
): { orgWide: boolean; branches: BranchLite[] } {
  const active = branches.filter((b) => !b.status || b.status === "active");
  return {
    orgWide: canAssign(ctx, { role, branchId: null }),
    branches:
      branchRule(role) === "none" ? [] : active.filter((b) => canAssign(ctx, { role, branchId: b.id })),
  };
}

/** Mirrors FR-010a: a branch manager may act on someone only when all their roles are non-management roles in the manager's branches. */
export function canManageMember(ctx: ActorContext, targetRoles: readonly RoleRef[]): boolean {
  if (ctx.activeRole === "owner") return true;
  if (ctx.activeRole !== "branch_manager") return false;
  if (targetRoles.length === 0) return false;
  const mine = ownBranches(ctx);
  return targetRoles.every(
    (r) => !MANAGEMENT.includes(r.role) && r.branchId !== null && (hasOrgScope(ctx) || mine.has(r.branchId)),
  );
}

export const can = (ctx: Pick<ActorContext, "permissions">, permission: string) =>
  ctx.permissions.includes(permission);
