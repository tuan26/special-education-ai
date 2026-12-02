import type { OrgRole } from "@sea/contracts";
import type { TenantContext } from "../../authz/index.ts";

/**
 * Role assignment rules (FR-005, FR-007, FR-010, FR-010a, R-10), pure so they can be tested exhaustively.
 * - Owner: any role in the organization (owner only org-wide; branch_manager/teacher need a branch).
 * - Branch manager: only teacher/specialist/admin_staff/parent, only on a branch in their own scope.
 * - Everyone else: nothing.
 */
export interface RoleRef {
  role: OrgRole;
  branchId: string | null;
}

const MANAGER_ASSIGNABLE: readonly OrgRole[] = ["teacher", "specialist", "admin_staff", "parent"];
const MANAGEMENT: readonly OrgRole[] = ["owner", "branch_manager"];
/** Username accounts are for people without email: teachers, parents, administrative staff (permissions.md). */
export const USERNAME_ROLES: readonly OrgRole[] = ["teacher", "parent", "admin_staff"];

export function scopeValid(r: RoleRef): boolean {
  if (r.role === "owner") return r.branchId === null;
  if (r.role === "branch_manager" || r.role === "teacher") return r.branchId !== null;
  return true;
}

const managerBranches = (ctx: TenantContext) =>
  new Set(ctx.scopes.flatMap((s) => (s.kind === "branch" ? [s.branchId] : [])));
const hasOrgScope = (ctx: TenantContext) => ctx.scopes.some((s) => s.kind === "org");

export function canAssign(ctx: TenantContext, r: RoleRef): boolean {
  if (!scopeValid(r)) return false;
  if (ctx.activeRole === "owner") return true;
  if (ctx.activeRole !== "branch_manager") return false;
  if (!MANAGER_ASSIGNABLE.includes(r.role) || r.branchId === null) return false;
  return hasOrgScope(ctx) || managerBranches(ctx).has(r.branchId);
}

/**
 * FR-010a: a branch manager may change or deactivate someone only if ALL of that person's roles in the
 * organization lie inside the manager's branches and none is a management role. Owners may act on anyone.
 */
export function canManageMember(ctx: TenantContext, targetRoles: readonly RoleRef[]): boolean {
  if (ctx.activeRole === "owner") return true;
  if (ctx.activeRole !== "branch_manager") return false;
  if (targetRoles.length === 0) return false;
  const mine = managerBranches(ctx);
  return targetRoles.every(
    (r) => !MANAGEMENT.includes(r.role) && r.branchId !== null && (hasOrgScope(ctx) || mine.has(r.branchId)),
  );
}
