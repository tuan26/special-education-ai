import type { TenantContext } from "./context.ts";
import type { Action } from "./policy.ts";

/**
 * Per-subject access (e.g. a specific child) provided by later features (FR-008, FR-008a).
 * Default deny: without a registered provider no subject is accessible, so the Parent role
 * grants nothing until guardian verification exists (feature 002).
 */
export interface SubjectAccessProvider {
  subjectType: string;
  canAccess(ctx: TenantContext, subjectId: string, action: Action | string): Promise<boolean>;
}

const providers = new Map<string, SubjectAccessProvider>();

export function registerSubjectAccessProvider(p: SubjectAccessProvider): void {
  if (providers.has(p.subjectType)) throw new Error(`provider already registered: ${p.subjectType}`);
  providers.set(p.subjectType, p);
}

export async function canAccessSubject(
  ctx: TenantContext,
  subjectType: string,
  subjectId: string,
  action: Action | string,
): Promise<boolean> {
  const p = providers.get(subjectType);
  if (!p) return false;
  return p.canAccess(ctx, subjectId, action);
}

/** Test helper only. */
export function resetSubjectAccessProviders(): void {
  providers.clear();
}
