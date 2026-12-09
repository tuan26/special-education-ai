/**
 * Allow-list redaction for audit before/after snapshots (FR-027, FR-029, R-11).
 * Only fields registered for a target type are kept; secrets are dropped even if registered.
 */
const allowLists = new Map<string, ReadonlySet<string>>();
// "branchCode" (002 T191, FR-078a) is the one "code" key that is not a secret: the branch code is a public label.
const NEVER = /pass(word)?|token|secret|(?<!^branch)code|hash|otp|cookie/i;

export function registerAuditRedaction(targetType: string, allowedFields: readonly string[]): void {
  allowLists.set(targetType, new Set(allowedFields.filter((f) => !NEVER.test(f))));
}

export function redactSnapshot(
  targetType: string | null,
  value: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (!value) return null;
  const allowed = targetType ? allowLists.get(targetType) : undefined;
  if (!allowed) return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) if (allowed.has(k) && !NEVER.test(k)) out[k] = v;
  return out;
}
