import { type Action, type NonNullGrant, PER_CHILD_GRANTS, grantRuleFor, requiresMfa } from "./policy.ts";
import type { TenantContext } from "./context.ts";

export type ResourceRef = { branchId?: string | null; ownerUserId?: string };
export type DenyReason = "no_permission" | "out_of_scope" | "mfa_required" | "recovery_setup_required";
export type Decision = { allowed: true } | { allowed: false; reason: DenyReason };

function grantHolds(ctx: TenantContext, grant: NonNullGrant, resource?: ResourceRef): boolean {
  // Per-child grants (002) pass at role level; assertStudentLevel decides for the specific child.
  if (PER_CHILD_GRANTS.includes(grant)) return true;
  if (grant === "self") return resource?.ownerUserId === ctx.userId;
  if (grant === "O") return true;
  // grant === "B": an org-wide assignment covers every branch; otherwise the resource branch must be in scope.
  if (ctx.scopes.some((s) => s.kind === "org")) return true;
  if (resource === undefined) return true; // listing: caller MUST apply branchFilter()
  const branchId = resource.branchId ?? null;
  return branchId !== null && ctx.scopes.some((s) => s.kind === "branch" && s.branchId === branchId);
}

/** Evaluates the static matrix for the actor's ACTIVE role over the union of its scopes (FR-007). */
export function can(ctx: TenantContext, action: Action, resource?: ResourceRef): Decision {
  const cell = grantRuleFor(action, ctx.activeRole);
  if (cell === null) return { allowed: false, reason: "no_permission" };
  if (requiresMfa(action) && !ctx.mfaVerified) return { allowed: false, reason: "mfa_required" };
  if (requiresMfa(action) && ctx.recoveryReady === false)
    return { allowed: false, reason: "recovery_setup_required" };
  if (cell === "by_level") return { allowed: true }; // decided by the child's level (document.read)
  const ok = cell.some((alt) => alt.grants.every((g) => grantHolds(ctx, g, resource)));
  return ok ? { allowed: true } : { allowed: false, reason: "out_of_scope" };
}

/** Branch filter for list queries: null = all branches of the organization. */
export function branchFilter(ctx: TenantContext, action: Action): string[] | null {
  const cell = grantRuleFor(action, ctx.activeRole);
  const orgWide = Array.isArray(cell) && cell.some((alt) => alt.grants.includes("O"));
  if (orgWide || ctx.scopes.some((s) => s.kind === "org")) return null;
  return ctx.scopes.flatMap((s) => (s.kind === "branch" ? [s.branchId] : []));
}
