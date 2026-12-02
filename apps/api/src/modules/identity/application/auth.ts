import type { OrgRole } from "@sea/contracts";
import { type Kysely, sql } from "kysely";
import { withDbContext } from "../../../db/context.ts";
import type { DB } from "../../../db/types.ts";
import { AppError, RateLimitedError, UnauthenticatedError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAuditDetached } from "../../audit/index.ts";
import { MFA_REQUIRED_ROLES } from "../../authz/index.ts";
import { getDummyHash, verifyPassword } from "../domain/password.ts";
import { computeSessionPolicy } from "../domain/session-policy.ts";
import { hashToken } from "../domain/tokens.ts";
import {
  createSession,
  findSessionByAccessToken,
  revokeSession,
  rotateRefreshToken,
  sessionExpired,
  touchSession,
  type IssuedTokens,
  type SessionRow,
} from "../infra/sessions.ts";
import { LoginThrottle, loginKeys } from "../infra/throttle.ts";

/** Login / refresh / logout / request authentication use cases (T036, FR-012, FR-016a, FR-017, FR-018). */
export interface RequestMeta {
  ip: string;
  userAgent: string | null;
  requestId: string;
  deviceId: string | null;
}

const summarizeUa = (ua: string | null) => (ua ? ua.slice(0, 120) : null);

export interface LoginResult extends IssuedTokens {
  mfaRequired: boolean;
  mfaSetupRequired: boolean;
  rememberDevice: boolean;
}

async function userRoles(db: Kysely<DB>, userId: string): Promise<OrgRole[]> {
  const res = await sql<{ role: OrgRole }>`select role from auth_user_roles(${userId}::uuid)`.execute(db);
  return [...new Set(res.rows.map((r) => r.role))];
}

async function isKnownDevice(db: Kysely<DB>, userId: string, deviceHash: Buffer | null): Promise<boolean> {
  if (!deviceHash) return false;
  return withDbContext(
    db,
    { organizationId: null, userId },
    async (trx) =>
      !!(await trx
        .selectFrom("known_devices")
        .select("user_id")
        .where("user_id", "=", userId)
        .where("device_id_hash", "=", deviceHash)
        .executeTakeFirst()),
  );
}

async function notify(db: Kysely<DB>, userId: string, eventType: string, now: Date): Promise<void> {
  await withDbContext(db, { organizationId: null, userId }, (trx) =>
    trx
      .insertInto("security_notifications")
      .values({
        id: newId(),
        user_id: userId,
        event_type: eventType,
        created_at: now,
        read_at: null,
        email_sent_at: null,
      })
      .execute(),
  );
}

export async function login(
  db: Kysely<DB>,
  input: { identifier: string; password: string; rememberDevice: boolean },
  meta: RequestMeta,
  now: Date,
): Promise<LoginResult> {
  const throttle = new LoginThrottle(db);
  const keys = loginKeys(input.identifier, meta.ip);
  const gate = await throttle.before(keys, now);
  const deviceHash = meta.deviceId ? hashToken(meta.deviceId) : null;
  const audit = (
    action: string,
    outcome: "success" | "denied" | "failure",
    actor: string | null,
    reason?: string,
  ) =>
    recordAuditDetached(db, {
      organizationId: null,
      actorType: "user",
      actorUserId: actor,
      action,
      outcome,
      reason: reason ?? null,
      ipAddress: meta.ip,
      userAgentSummary: summarizeUa(meta.userAgent),
      requestId: meta.requestId,
    });

  if (gate.blocked) {
    await audit("auth.lockout", "denied", null, "throttled");
    throw RateLimitedError();
  }

  const found = await sql<{ id: string; password_hash: string | null; status: string; mfa_enabled: boolean }>`
    select * from auth_lookup_credentials(${input.identifier.trim()})`.execute(db);
  const user = found.rows[0];
  // Always run argon2 so timing does not reveal whether the account exists (R-16).
  const ok = await verifyPassword(user?.password_hash ?? (await getDummyHash()), input.password).catch(
    () => false,
  );
  const usable = !!user && !!user.password_hash && user.status === "active" && ok;

  // While the account is locked, only a known device may proceed; the response must not reveal
  // whether the password was right (R-16).
  if (gate.accountLocked && !(user && (await isKnownDevice(db, user.id, deviceHash)))) {
    await audit("auth.lockout", "denied", user?.id ?? null, "account_locked");
    throw RateLimitedError();
  }
  if (!usable) {
    const { accountLockedNow } = await throttle.failure(keys, now);
    await audit("auth.login.failed", "failure", user?.id ?? null);
    if (accountLockedNow && user) {
      await notify(db, user.id, "account_locked", now);
      await audit("auth.lockout", "denied", user.id, "distributed_failures");
    }
    throw UnauthenticatedError();
  }

  await throttle.success(keys);
  const roles = await userRoles(db, user.id);
  const policy = computeSessionPolicy({
    roles,
    platformContext: false,
    rememberRequested: input.rememberDevice,
  });
  const tokens = await createSession(db, {
    userId: user.id,
    policy,
    now,
    deviceIdHash: deviceHash,
    userAgent: summarizeUa(meta.userAgent),
    ip: meta.ip,
  });

  if (deviceHash) {
    const isNew = await withDbContext(db, { organizationId: null, userId: user.id }, async (trx) => {
      const prior = await trx
        .selectFrom("known_devices")
        .select(["device_id_hash"])
        .where("user_id", "=", user.id)
        .execute();
      const known = prior.some((d) => d.device_id_hash.equals(deviceHash));
      if (known) {
        await trx
          .updateTable("known_devices")
          .set({ last_seen_at: now })
          .where("user_id", "=", user.id)
          .where("device_id_hash", "=", deviceHash)
          .execute();
      } else {
        await trx
          .insertInto("known_devices")
          .values({ user_id: user.id, device_id_hash: deviceHash, first_seen_at: now, last_seen_at: now })
          .execute();
      }
      // The very first device of an account is not a "new device" alert (activation would always trigger it).
      return !known && prior.length > 0;
    });
    if (isNew) await notify(db, user.id, "new_device_login", now);
  }
  await audit("auth.login.succeeded", "success", user.id);

  return {
    ...tokens,
    rememberDevice: policy.rememberDevice,
    mfaRequired: user.mfa_enabled,
    mfaSetupRequired: !user.mfa_enabled && roles.some((r) => MFA_REQUIRED_ROLES.includes(r)),
  };
}

export class AccessTokenExpiredError extends AppError {
  constructor() {
    super(401, "access_token_expired", "Phiên cần được làm mới");
  }
}

/** Resolves the session for an access token. Revocation takes effect on the next request (no JWT). */
export async function authenticate(
  db: Kysely<DB>,
  accessToken: string | undefined,
  now: Date,
): Promise<SessionRow> {
  if (!accessToken) throw UnauthenticatedError();
  const s = await findSessionByAccessToken(db, accessToken);
  if (!s || sessionExpired(s, now)) throw UnauthenticatedError();
  if (now.getTime() >= s.access_expires_at.getTime()) throw new AccessTokenExpiredError();
  await touchSession(db, s, now);
  return s;
}

export async function refresh(
  db: Kysely<DB>,
  refreshToken: string | undefined,
  meta: RequestMeta,
  now: Date,
): Promise<IssuedTokens> {
  if (!refreshToken) throw UnauthenticatedError();
  const deviceHash = meta.deviceId ? hashToken(meta.deviceId) : null;
  const out = await rotateRefreshToken(db, refreshToken, deviceHash, now);
  switch (out.kind) {
    case "rotated":
      return out.tokens;
    case "race":
      throw new AppError(409, "conflict", "Phiên vừa được làm mới ở một yêu cầu khác");
    case "reuse":
      await revokeSession(db, out.userId, out.sessionId, "token_reuse", now);
      await notify(db, out.userId, "token_reuse", now);
      await recordAuditDetached(db, {
        organizationId: null,
        actorType: "user",
        actorUserId: out.userId,
        action: "auth.token_reuse_detected",
        outcome: "denied",
        targetType: "session",
        targetId: out.sessionId,
        ipAddress: meta.ip,
        userAgentSummary: summarizeUa(meta.userAgent),
        requestId: meta.requestId,
      });
      throw UnauthenticatedError();
    default:
      throw UnauthenticatedError();
  }
}

export async function logout(
  db: Kysely<DB>,
  accessToken: string | undefined,
  meta: RequestMeta,
  now: Date,
): Promise<void> {
  if (!accessToken) return;
  const s = await findSessionByAccessToken(db, accessToken);
  if (!s || s.revoked_at) return;
  await revokeSession(db, s.user_id, s.id, "logout", now);
  await recordAuditDetached(db, {
    organizationId: null,
    actorType: "user",
    actorUserId: s.user_id,
    action: "auth.logout",
    outcome: "success",
    targetType: "session",
    targetId: s.id,
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
}

/** Minimal session view (contracts GET /session). Organizations and roles are withheld until MFA is complete. */
export async function sessionView(db: Kysely<DB>, s: SessionRow) {
  return withDbContext(db, { organizationId: null, userId: s.user_id }, async (trx) => {
    const u = await trx
      .selectFrom("users")
      .select(["id", "display_name", "mfa_enabled"])
      .where("id", "=", s.user_id)
      .executeTakeFirstOrThrow();
    const roles = await sql<{
      organization_id: string;
      role: OrgRole;
      branch_id: string | null;
    }>`select * from auth_user_roles(${s.user_id}::uuid)`.execute(trx);
    const needsSetup = !u.mfa_enabled && roles.rows.some((r) => MFA_REQUIRED_ROLES.includes(r.role));
    const mfaPending = needsSetup || (u.mfa_enabled && !s.mfa_verified_at);
    return {
      user: { id: u.id, displayName: u.display_name },
      mfaPending,
      activeOrg: s.active_organization_id,
      activeRole: s.active_role,
      roles: mfaPending
        ? []
        : roles.rows.map((r) => ({ orgId: r.organization_id, role: r.role, branchId: r.branch_id })),
    };
  });
}
