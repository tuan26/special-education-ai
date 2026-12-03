import type { OrgRole } from "@sea/contracts";
import type { FastifyRequest } from "fastify";
import { sql } from "kysely";
import { withDbContext } from "../../../db/context.ts";
import { AppError, ForbiddenError } from "../../../shared/errors.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { MFA_REQUIRED_ROLES } from "../../authz/index.ts";
import { recoveryMethodsMissing } from "../domain/recovery-policy.ts";
import type { SessionRow } from "../infra/sessions.ts";
import { authenticate } from "./auth.ts";

export const ACCESS_COOKIE = "__Host-at";
/** Step-up window (FR-017): sensitive actions need authentication within the last 15 minutes. */
export const REAUTH_WINDOW_MS = 15 * 60 * 1000;

export interface RoleRow {
  organization_id: string;
  organization_name: string;
  role: OrgRole;
  branch_id: string | null;
  branch_name: string | null;
}

export interface AuthState {
  session: SessionRow;
  user: {
    id: string;
    email: string | null;
    emailVerified: boolean;
    username: string | null;
    displayName: string;
    mfaEnabled: boolean;
  };
  isPlatformAdmin: boolean;
  roles: RoleRow[];
  mfaSetupRequired: boolean;
  mfaVerifyRequired: boolean;
  /** True while the session may only use /auth/mfa/*, logout and GET /session (permissions.md §4). */
  mfaPending: boolean;
  /** Recovery methods still missing for this account (FR-013c(a)); empty when compliant or not required. */
  recoveryMissing: ("recovery_codes" | "email_or_second_device")[];
  /** Unused MFA recovery codes when MFA is on (CHK015: reminder at ≤ 2), otherwise null. */
  mfaCodesRemaining: number | null;
  accountCodesRemaining: number | null;
}

declare module "fastify" {
  interface FastifyRequest {
    auth?: AuthState;
  }
}

export async function loadAuthState(deps: Pick<ServiceDeps, "db">, session: SessionRow): Promise<AuthState> {
  return withDbContext(deps.db, { organizationId: null, userId: session.user_id }, async (trx) => {
    const u = await trx
      .selectFrom("users")
      .select(["id", "email", "username", "display_name", "mfa_enabled", "status", "email_verified_at"])
      .where("id", "=", session.user_id)
      .executeTakeFirstOrThrow();
    const roles = (await sql<RoleRow>`select * from auth_user_roles(${session.user_id}::uuid)`.execute(trx))
      .rows;
    const isPlatformAdmin =
      (await sql<{ ok: boolean }>`select auth_is_platform_admin(${session.user_id}::uuid) as ok`.execute(trx))
        .rows[0]?.ok ?? false;
    const mfaSetupRequired =
      !u.mfa_enabled && (isPlatformAdmin || roles.some((r) => MFA_REQUIRED_ROLES.includes(r.role)));
    const mfaVerifyRequired = u.mfa_enabled && !session.mfa_verified_at;
    const factors = (
      await trx
        .selectFrom("mfa_factors")
        .select("id")
        .where("user_id", "=", u.id)
        .where("deleted_at", "is", null)
        .where("confirmed_at", "is not", null)
        .execute()
    ).length;
    const mfaCodes = (
      await trx
        .selectFrom("mfa_recovery_codes")
        .select("id")
        .where("user_id", "=", u.id)
        .where("used_at", "is", null)
        .execute()
    ).length;
    const accountCodes = u.username
      ? (
          await trx
            .selectFrom("account_recovery_codes")
            .select("id")
            .where("user_id", "=", u.id)
            .where("used_at", "is", null)
            .execute()
        ).length
      : null;
    const orgCount = new Set(roles.map((r) => r.organization_id)).size;
    const recoveryMissing = recoveryMethodsMissing({
      needsTwoMethods:
        isPlatformAdmin || orgCount > 1 || roles.some((r) => MFA_REQUIRED_ROLES.includes(r.role)),
      hasRecoveryCodes: mfaCodes > 0 || (accountCodes ?? 0) > 0,
      hasVerifiedEmail: !!u.email && !!u.email_verified_at,
      authenticatorCount: factors,
      accountCodesRemaining: accountCodes,
    });
    return {
      session,
      user: {
        id: u.id,
        email: u.email,
        emailVerified: !!u.email && !!u.email_verified_at,
        username: u.username,
        displayName: u.display_name,
        mfaEnabled: u.mfa_enabled,
      },
      isPlatformAdmin,
      roles,
      mfaSetupRequired,
      mfaVerifyRequired,
      mfaPending: mfaSetupRequired || mfaVerifyRequired,
      recoveryMissing,
      accountCodesRemaining: accountCodes,
      mfaCodesRemaining: u.mfa_enabled ? mfaCodes : null,
    };
  });
}

/** Authenticates the request and enforces the MFA gate unless the route is one of the allowed MFA routes. */
export async function requireAuth(
  deps: Pick<ServiceDeps, "db" | "clock">,
  req: FastifyRequest,
  opts: { allowMfaPending?: boolean } = {},
): Promise<AuthState> {
  if (!req.auth) {
    const session = await authenticate(deps.db, req.cookies[ACCESS_COOKIE], deps.clock.now());
    req.auth = await loadAuthState(deps, session);
  }
  if (req.auth.mfaPending && !opts.allowMfaPending) throw ForbiddenError("mfa_required");
  return req.auth;
}

export function requireRecentAuth(auth: AuthState, now: Date): void {
  if (now.getTime() - auth.session.last_auth_at.getTime() > REAUTH_WINDOW_MS) {
    throw new AppError(403, "reauth_required", "Vui lòng xác nhận lại mật khẩu để tiếp tục");
  }
}
