import { type Action, grantFor, requiresMfa } from "./policy.ts";
import type { TenantContext } from "./context.ts";

export type ResourceRef = { branchId?: string | null; ownerUserId?: string };
export type DenyReason = "no_permission" | "out_of_scope" | "mfa_required" | "recovery_setup_required";
export type Decision = { allowed: true } | { allowed: false; reason: DenyReason };

/** Evaluates the static matrix for the actor's ACTIVE role over the union of its scopes (FR-007). */
export function can(ctx: TenantContext, action: Action, resource?: ResourceRef): Decision {
  const grant = grantFor(action, ctx.activeRole);
  if (grant === null) return { allowed: false, reason: "no_permission" };
  if (requiresMfa(action) && !ctx.mfaVerified) return { allowed: false, reason: "mfa_required" };
  if (requiresMfa(action) && ctx.recoveryReady === false)
    return { allowed: false, reason: "recovery_setup_required" };
  if (grant === "self") {
    return resource?.ownerUserId === ctx.userId
      ? { allowed: true }
      : { allowed: false, reason: "out_of_scope" };
  }
  if (grant === "O") return { allowed: true };
  // grant === "B": an org-wide assignment covers every branch; otherwise the resource branch must be in scope.
  if (ctx.scopes.some((s) => s.kind === "org")) return { allowed: true };
  if (resource === undefined) return { allowed: true }; // listing: caller MUST apply branchFilter()
  const branchId = resource.branchId ?? null;
  const inScope = branchId !== null && ctx.scopes.some((s) => s.kind === "branch" && s.branchId === branchId);
  return inScope ? { allowed: true } : { allowed: false, reason: "out_of_scope" };
}

/** Branch filter for list queries: null = all branches of the organization. */
export function branchFilter(ctx: TenantContext, action: Action): string[] | null {
  const grant = grantFor(action, ctx.activeRole);
  if (grant === "O" || ctx.scopes.some((s) => s.kind === "org")) return null;
  return ctx.scopes.flatMap((s) => (s.kind === "branch" ? [s.branchId] : []));
}
