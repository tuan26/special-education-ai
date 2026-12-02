/**
 * Detects client-supplied organization identifiers that differ from the session context (T027, FR-022b).
 * Tenant routes never take the organization from client input; a mismatching value is treated as forgery.
 */
const ORG_KEYS = new Set(["organizationId", "orgId", "organization_id", "org_id", "x-organization-id"]);

export function findForeignOrganizationId(input: unknown, contextOrgId: string, depth = 0): string | null {
  if (depth > 4 || input === null || typeof input !== "object") return null;
  if (Array.isArray(input)) {
    for (const v of input) {
      const hit = findForeignOrganizationId(v, contextOrgId, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  for (const [k, v] of Object.entries(input)) {
    if (ORG_KEYS.has(k) && typeof v === "string" && v !== contextOrgId) return v;
    const hit = findForeignOrganizationId(v, contextOrgId, depth + 1);
    if (hit) return hit;
  }
  return null;
}
