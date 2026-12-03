import type { OrgRole } from "@sea/contracts";
import { sql } from "kysely";
import { withDbContext } from "../../../db/context.ts";
import { ForbiddenError, NotFoundError } from "../../../shared/errors.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { recordAuditDetached } from "../../audit/index.ts";
import { ACTIONS, grantFor, MFA_REQUIRED_ROLES, type Action } from "../../authz/index.ts";
import { computeSessionPolicy } from "../domain/session-policy.ts";
import { reissueSessionTokens, type IssuedTokens } from "../infra/sessions.ts";
import type { AuthState } from "./guard.ts";

/**
 * POST /session/context (T044, T060, FR-019, FR-025a): switch organization/role or platform context.
 * Rotates both tokens and recomputes session lifetime (strictest of the roles in the chosen organization;
 * organization overrides may only shorten). Absolute expiry never moves later than it already is.
 */
type Deps = Pick<ServiceDeps, "db" | "clock">;

interface OrgSessionPolicy {
  maxIdleSeconds?: number;
  maxAbsoluteSeconds?: number;
  allowRememberDevice?: boolean;
}

export async function switchContext(
  deps: Deps,
  auth: AuthState,
  target: { orgId: string; role: OrgRole } | { platform: true },
  meta: { ip: string; requestId: string },
): Promise<IssuedTokens> {
  const now = deps.clock.now();
  const s = auth.session;
  let changes: Parameters<typeof reissueSessionTokens>[3];
  let auditOrg: string | null = null;

  if ("platform" in target) {
    if (!auth.isPlatformAdmin) throw ForbiddenError("tenant_context_required");
    const policy = computeSessionPolicy({ roles: [], platformContext: true, rememberRequested: false });
    changes = {
      active_organization_id: null,
      active_role: null,
      platform_context: true,
      idle_timeout_seconds: policy.idleSeconds,
      remember_device: false,
      absolute_expires_at: minDate(
        s.absolute_expires_at,
        new Date(s.created_at.getTime() + policy.absoluteSeconds * 1000),
      ),
    };
  } else {
    const inOrg = auth.roles.filter((r) => r.organization_id === target.orgId);
    if (!inOrg.some((r) => r.role === target.role)) throw NotFoundError();
    const orgPolicy = await withDbContext(
      deps.db,
      { organizationId: target.orgId, userId: auth.user.id },
      async (trx) =>
        ((
          await trx
            .selectFrom("organizations")
            .select("session_policy")
            .where("id", "=", target.orgId)
            .executeTakeFirst()
        )?.session_policy ?? {}) as OrgSessionPolicy,
    );
    const policy = computeSessionPolicy({
      roles: [...new Set(inOrg.map((r) => r.role))],
      platformContext: false,
      rememberRequested: s.remember_device,
      orgAllowsRemember: orgPolicy.allowRememberDevice ?? true,
      ...(orgPolicy.maxIdleSeconds ? { orgMaxIdleSeconds: orgPolicy.maxIdleSeconds } : {}),
      ...(orgPolicy.maxAbsoluteSeconds ? { orgMaxAbsoluteSeconds: orgPolicy.maxAbsoluteSeconds } : {}),
    });
    changes = {
      active_organization_id: target.orgId,
      active_role: target.role,
      platform_context: false,
      idle_timeout_seconds: policy.idleSeconds,
      remember_device: policy.rememberDevice,
      absolute_expires_at: minDate(
        s.absolute_expires_at,
        new Date(s.created_at.getTime() + policy.absoluteSeconds * 1000),
      ),
    };
    auditOrg = target.orgId;
  }

  const tokens = await withDbContext(deps.db, { organizationId: null, userId: auth.user.id }, (trx) =>
    reissueSessionTokens(trx, s, now, changes),
  );
  await recordAuditDetached(deps.db, {
    organizationId: auditOrg,
    actorType: "user",
    actorUserId: auth.user.id,
    action: "session.context_switched",
    outcome: "success",
    after: "platform" in target ? { platform: true } : { role: target.role },
    targetType: "session",
    targetId: s.id,
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
  return tokens;
}

const minDate = (a: Date, b: Date) => (a.getTime() <= b.getTime() ? a : b);

/** Picks the context automatically when the person has exactly one organization role (fewer steps, U3). */
export function singleContext(auth: AuthState): { orgId: string; role: OrgRole } | null {
  if (auth.isPlatformAdmin || auth.session.active_organization_id) return null;
  const pairs = new Set(auth.roles.map((r) => `${r.organization_id}|${r.role}`));
  if (pairs.size !== 1) return null;
  const r = auth.roles[0]!;
  return { orgId: r.organization_id, role: r.role };
}

export async function enabledModules(deps: Deps, auth: AuthState): Promise<string[]> {
  const orgId = auth.session.active_organization_id;
  if (!orgId) return [];
  return withDbContext(deps.db, { organizationId: orgId, userId: auth.user.id }, async (trx) =>
    (await trx.selectFrom("module_settings").select("module_key").where("enabled", "=", true).execute()).map(
      (r) => r.module_key,
    ),
  );
}

/** GET /session (contracts §1). Organizations and roles are withheld while MFA is pending. */
export async function sessionView(deps: Deps, auth: AuthState) {
  const s = auth.session;
  const activeRole = s.active_role as OrgRole | null;
  const activeValid =
    !!activeRole &&
    auth.roles.some((r) => r.organization_id === s.active_organization_id && r.role === activeRole);
  const roleRows = activeValid
    ? auth.roles.filter((r) => r.organization_id === s.active_organization_id && r.role === activeRole)
    : [];
  const permissions: Action[] = activeValid ? ACTIONS.filter((a) => grantFor(a, activeRole!) !== null) : [];
  const org = activeValid
    ? auth.roles.find((r) => r.organization_id === s.active_organization_id)
    : undefined;
  return {
    user: {
      id: auth.user.id,
      displayName: auth.user.displayName,
      email: auth.user.email,
      emailVerified: auth.user.emailVerified,
      username: auth.user.username,
    },
    mfa: {
      enabled: auth.user.mfaEnabled,
      verified: !!s.mfa_verified_at,
      setupRequired: auth.mfaSetupRequired,
      mandatory: auth.isPlatformAdmin || auth.roles.some((r) => MFA_REQUIRED_ROLES.includes(r.role)),
    },
    mfaPending: auth.mfaPending,
    isPlatformAdmin: auth.mfaPending ? false : auth.isPlatformAdmin,
    platformContext: !auth.mfaPending && s.platform_context && auth.isPlatformAdmin,
    activeOrg: org ? { id: org.organization_id, name: org.organization_name } : null,
    activeRole: activeValid ? activeRole : null,
    roles: auth.mfaPending
      ? []
      : auth.roles.map((r) => ({
          orgId: r.organization_id,
          orgName: r.organization_name,
          role: r.role,
          branchId: r.branch_id,
          branchName: r.branch_name,
        })),
    scopes: roleRows.map((r) =>
      r.branch_id
        ? { kind: "branch" as const, branchId: r.branch_id, branchName: r.branch_name }
        : { kind: "org" as const },
    ),
    permissions,
    enabledModules: auth.mfaPending ? [] : await enabledModules(deps, auth),
    rememberDevice: s.remember_device,
    recovery: {
      missing: auth.recoveryMissing,
      accountCodesRemaining: auth.accountCodesRemaining,
      accountCodesLow: auth.accountCodesRemaining !== null && auth.accountCodesRemaining <= 2,
      mfaCodesRemaining: auth.mfaCodesRemaining,
      mfaCodesLow: auth.mfaCodesRemaining !== null && auth.mfaCodesRemaining <= 2,
    },
  };
}

export type { sql };
