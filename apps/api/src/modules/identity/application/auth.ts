import type { OrgRole } from "@sea/contracts";
import { type Kysely, sql } from "kysely";
import { withDbContext } from "../../../db/context.ts";
import type { DB } from "../../../db/types.ts";
import { AppError, RateLimitedError, UnauthenticatedError } from "../../../shared/errors.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { recordAuditDetached } from "../../audit/index.ts";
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
import { notifySecurityEvent } from "./notify.ts";
import { sendUnlockLink } from "./unlock.ts";

/** Login / refresh / logout / request authentication use cases (T036, FR-012, FR-016a, FR-017, FR-018). */
export interface RequestMeta {
  ip: string;
  userAgent: string | null;
  requestId: string;
  deviceId: string | null;
}

type Deps = Pick<ServiceDeps, "db" | "clock" | "jobs">;
const summarizeUa = (ua: string | null) => (ua ? ua.slice(0, 120) : null);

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

/**
 * Opens a session after a successful credential check (login, activation, recovery).
 * Devices (FR-016a): the first device of an account is recorded and audited but not alerted; every later
 * unknown device triggers a security notification. MFA resets or recovery never suppress the alert:
 * only "no device ever recorded for this account" does. The device cookie is never an authenticator.
 */
export async function openSession(
  deps: Deps,
  userId: string,
  rememberRequested: boolean,
  meta: RequestMeta,
): Promise<IssuedTokens & { rememberDevice: boolean }> {
  const now = deps.clock.now();
  const roles = await userRoles(deps.db, userId);
  const policy = computeSessionPolicy({ roles, platformContext: false, rememberRequested });
  const deviceHash = meta.deviceId ? hashToken(meta.deviceId) : null;
  const tokens = await createSession(deps.db, {
    userId,
    policy,
    now,
    deviceIdHash: deviceHash,
    userAgent: summarizeUa(meta.userAgent),
    ip: meta.ip,
  });
  if (deviceHash) {
    const device = await withDbContext(deps.db, { organizationId: null, userId }, async (trx) => {
      const prior = await trx
        .selectFrom("known_devices")
        .select(["device_id_hash"])
        .where("user_id", "=", userId)
        .execute();
      const known = prior.some((d) => d.device_id_hash.equals(deviceHash));
      if (known) {
        await trx
          .updateTable("known_devices")
          .set({ last_seen_at: now })
          .where("user_id", "=", userId)
          .where("device_id_hash", "=", deviceHash)
          .execute();
        return "known" as const;
      }
      await trx
        .insertInto("known_devices")
        .values({ user_id: userId, device_id_hash: deviceHash, first_seen_at: now, last_seen_at: now })
        .execute();
      return prior.length === 0 ? ("first" as const) : ("new" as const);
    });
    if (device !== "known") {
      await recordAuditDetached(deps.db, {
        organizationId: null,
        actorType: "user",
        actorUserId: userId,
        action: device === "first" ? "auth.device.first_registered" : "auth.device.new",
        outcome: "success",
        ipAddress: meta.ip,
        userAgentSummary: summarizeUa(meta.userAgent),
        requestId: meta.requestId,
      });
    }
    if (device === "new") await notifySecurityEvent(deps, userId, "new_device_login");
  }
  return { ...tokens, rememberDevice: policy.rememberDevice };
}

export async function login(
  deps: Deps,
  input: { identifier: string; password: string; rememberDevice: boolean },
  meta: RequestMeta,
): Promise<{ userId: string; tokens: IssuedTokens & { rememberDevice: boolean } }> {
  const { db } = deps;
  const now = deps.clock.now();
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
  const user = (
    await sql<{ id: string; password_hash: string | null; status: string; mfa_enabled: boolean }>`
    select * from auth_lookup_credentials(${input.identifier.trim()})`.execute(db)
  ).rows[0];
  // Always run argon2 so timing does not reveal whether the account exists (R-16).
  const ok = await verifyPassword(user?.password_hash ?? (await getDummyHash()), input.password).catch(
    () => false,
  );
  const usable = !!user && !!user.password_hash && user.status === "active" && ok;

  // While the account is locked, only a known device may proceed; the answer never reveals the password was right.
  if (gate.accountLocked && !(user && (await isKnownDevice(db, user.id, deviceHash)))) {
    await audit("auth.lockout", "denied", user?.id ?? null, "account_locked");
    throw RateLimitedError();
  }
  if (!usable) {
    const { accountLockedNow } = await throttle.failure(keys, now);
    await audit("auth.login.failed", "failure", user?.id ?? null);
    if (accountLockedNow && user) {
      await notifySecurityEvent(deps, user.id, "account_locked");
      await sendUnlockLink(deps, user.id);
      await audit("auth.lockout", "denied", user.id, "distributed_failures");
    }
    throw UnauthenticatedError();
  }
  await throttle.success(keys);
  const tokens = await openSession(deps, user.id, input.rememberDevice, meta);
  await audit("auth.login.succeeded", "success", user.id);
  return { userId: user.id, tokens };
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
  deps: Deps,
  refreshToken: string | undefined,
  meta: RequestMeta,
): Promise<IssuedTokens> {
  if (!refreshToken) throw UnauthenticatedError();
  const now = deps.clock.now();
  const deviceHash = meta.deviceId ? hashToken(meta.deviceId) : null;
  const out = await rotateRefreshToken(deps.db, refreshToken, deviceHash, now);
  switch (out.kind) {
    case "rotated":
      return out.tokens;
    case "race":
      throw new AppError(409, "conflict", "Phiên vừa được làm mới ở một yêu cầu khác");
    case "reuse":
      await revokeSession(deps.db, out.userId, out.sessionId, "token_reuse", now);
      await notifySecurityEvent(deps, out.userId, "token_reuse");
      await recordAuditDetached(deps.db, {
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

export async function logout(deps: Deps, accessToken: string | undefined, meta: RequestMeta): Promise<void> {
  if (!accessToken) return;
  const s = await findSessionByAccessToken(deps.db, accessToken);
  if (!s || s.revoked_at) return;
  await revokeSession(deps.db, s.user_id, s.id, "logout", deps.clock.now());
  await recordAuditDetached(deps.db, {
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
