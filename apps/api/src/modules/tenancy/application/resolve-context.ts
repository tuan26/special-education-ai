import type { OrgRole } from "@sea/contracts";
import type { Kysely } from "kysely";
import type { DB } from "../../../db/types.ts";
import type { Scope, TenantContext } from "../../authz/index.ts";
import { withDbContext } from "../../../db/context.ts";

export type ContextFailure = "missing" | "org_suspended" | "membership_inactive" | "role_revoked";

export class TenantContextError extends Error {
  constructor(readonly reason: ContextFailure) {
    super(`tenant context rejected: ${reason}`);
  }
}

export interface SessionContextSource {
  userId: string;
  activeOrganizationId: string | null;
  activeRole: string | null;
  mfaVerifiedAt: Date | null;
  lastAuthAt: Date;
}

/**
 * Builds the TenantContext ONLY from the server-side session (FR-022b). Missing or no-longer-valid
 * context (suspended org, inactive membership, revoked role) is rejected — fail closed.
 */
export async function resolveTenantContext(
  db: Kysely<DB>,
  session: SessionContextSource,
  requestId: string,
): Promise<TenantContext> {
  const orgId = session.activeOrganizationId;
  const role = session.activeRole as OrgRole | null;
  if (!orgId || !role) throw new TenantContextError("missing");

  const result: { error: ContextFailure } | { scopes: Scope[] } = await withDbContext(
    db,
    { organizationId: orgId, userId: session.userId },
    async (trx): Promise<{ error: ContextFailure } | { scopes: Scope[] }> => {
      const org = await trx
        .selectFrom("organizations")
        .select("status")
        .where("id", "=", orgId)
        .executeTakeFirst();
      if (!org || org.status !== "active") return { error: "org_suspended" };
      const membership = await trx
        .selectFrom("memberships")
        .select(["id", "status"])
        .where("user_id", "=", session.userId)
        .executeTakeFirst();
      if (!membership || membership.status !== "active") return { error: "membership_inactive" };
      const assignments = await trx
        .selectFrom("role_assignments")
        .select("branch_id")
        .where("membership_id", "=", membership.id)
        .where("role", "=", role)
        .where("revoked_at", "is", null)
        .execute();
      if (assignments.length === 0) return { error: "role_revoked" };
      const scopes: Scope[] = assignments.map((a) =>
        a.branch_id ? { kind: "branch", branchId: a.branch_id } : { kind: "org" },
      );
      return { scopes };
    },
  );

  if ("error" in result) throw new TenantContextError(result.error);
  return {
    userId: session.userId,
    organizationId: orgId,
    activeRole: role,
    scopes: result.scopes,
    requestId,
    mfaVerified: session.mfaVerifiedAt !== null,
    lastAuthAt: session.lastAuthAt,
  };
}
