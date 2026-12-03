import { type Kysely, type Selectable, sql } from "kysely";
import { withDbContext } from "../../../db/context.ts";
import type { DB, SessionsTable } from "../../../db/types.ts";
import { newId } from "../../../shared/ids.ts";
import { ACCESS_TOKEN_TTL, type ComputedPolicy } from "../domain/session-policy.ts";
import { hashToken, newToken } from "../domain/tokens.ts";

/** Server-side sessions with rotating single-use refresh tokens (T036, R-05, FR-017). */
export type SessionRow = Selectable<SessionsTable>;

export type RevokeReason =
  | "logout"
  | "user_revoked"
  | "password_changed"
  | "password_reset"
  | "deactivated"
  | "role_revoked"
  | "mfa_reset"
  | "mfa_factor_removed"
  | "risk_lockout"
  | "org_suspended"
  | "token_reuse"
  | "device_lost"
  | "incident";

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

const addSeconds = (d: Date, s: number) => new Date(d.getTime() + s * 1000);
const refreshExpiry = (now: Date, idleSeconds: number, absolute: Date) =>
  new Date(Math.min(addSeconds(now, idleSeconds).getTime(), absolute.getTime()));

export async function createSession(
  db: Kysely<DB>,
  input: {
    userId: string;
    policy: ComputedPolicy;
    now: Date;
    deviceIdHash: Buffer | null;
    userAgent: string | null;
    ip: string | null;
  },
): Promise<IssuedTokens & { sessionId: string }> {
  const accessToken = newToken();
  const refreshToken = newToken();
  const sessionId = newId();
  const familyId = newId();
  const absolute = addSeconds(input.now, input.policy.absoluteSeconds);
  const refreshExpiresAt = refreshExpiry(input.now, input.policy.idleSeconds, absolute);
  await withDbContext(db, { organizationId: null, userId: input.userId }, async (trx) => {
    await trx
      .insertInto("sessions")
      .values({
        id: sessionId,
        user_id: input.userId,
        access_token_hash: hashToken(accessToken),
        access_expires_at: addSeconds(input.now, ACCESS_TOKEN_TTL),
        refresh_family_id: familyId,
        active_organization_id: null,
        active_role: null,
        mfa_verified_at: null,
        last_auth_at: input.now,
        created_at: input.now,
        last_seen_at: input.now,
        idle_timeout_seconds: input.policy.idleSeconds,
        absolute_expires_at: absolute,
        remember_device: input.policy.rememberDevice,
        device_id_hash: input.deviceIdHash,
        user_agent_summary: input.userAgent,
        ip_address: input.ip,
        revoked_at: null,
        revoked_reason: null,
      })
      .execute();
    await trx
      .insertInto("refresh_tokens")
      .values({
        id: newId(),
        session_id: sessionId,
        family_id: familyId,
        token_hash: hashToken(refreshToken),
        parent_id: null,
        issued_at: input.now,
        expires_at: refreshExpiresAt,
        used_at: null,
        replaced_by_id: null,
      })
      .execute();
  });
  return { accessToken, refreshToken, refreshExpiresAt, sessionId };
}

export async function findSessionByAccessToken(
  db: Kysely<DB>,
  accessToken: string,
): Promise<SessionRow | null> {
  const res = await sql<SessionRow>`select * from auth_session_by_access(${hashToken(accessToken)})`.execute(
    db,
  );
  return res.rows[0] ?? null;
}

export function sessionExpired(s: SessionRow, now: Date): boolean {
  if (s.revoked_at) return true;
  if (now.getTime() >= s.absolute_expires_at.getTime()) return true;
  return now.getTime() - s.last_seen_at.getTime() > s.idle_timeout_seconds * 1000;
}

/** Updates last_seen at most once a minute to keep the hot path cheap. */
export async function touchSession(db: Kysely<DB>, s: SessionRow, now: Date): Promise<void> {
  if (now.getTime() - s.last_seen_at.getTime() < 60_000) return;
  await withDbContext(db, { organizationId: null, userId: s.user_id }, (trx) =>
    trx.updateTable("sessions").set({ last_seen_at: now }).where("id", "=", s.id).execute(),
  );
}

export async function revokeSession(
  db: Kysely<DB>,
  userId: string,
  sessionId: string,
  reason: RevokeReason,
  now: Date,
): Promise<void> {
  await withDbContext(db, { organizationId: null, userId }, (trx) =>
    trx
      .updateTable("sessions")
      .set({ revoked_at: now, revoked_reason: reason })
      .where("id", "=", sessionId)
      .where("revoked_at", "is", null)
      .execute(),
  );
}

export type RefreshOutcome =
  | { kind: "rotated"; tokens: IssuedTokens; userId: string; sessionId: string }
  | { kind: "race" }
  | { kind: "reuse"; userId: string; sessionId: string }
  | { kind: "invalid" };

/** Concurrent refresh from the same device within this window is treated as a race, not reuse (R-05). */
export const REFRESH_RACE_WINDOW_MS = 10_000;

export async function rotateRefreshToken(
  db: Kysely<DB>,
  refreshToken: string,
  deviceIdHash: Buffer | null,
  now: Date,
): Promise<RefreshOutcome> {
  const found = await sql<{
    token_id: string;
    session_id: string;
    family_id: string;
    expires_at: Date;
    used_at: Date | null;
    user_id: string;
  }>`
    select * from auth_refresh_lookup(${hashToken(refreshToken)})`.execute(db);
  const t = found.rows[0];
  if (!t) return { kind: "invalid" };

  return withDbContext(
    db,
    { organizationId: null, userId: t.user_id },
    async (trx): Promise<RefreshOutcome> => {
      const s = (await trx
        .selectFrom("sessions")
        .selectAll()
        .where("id", "=", t.session_id)
        .forUpdate()
        .executeTakeFirst()) as SessionRow | undefined;
      if (!s || sessionExpired(s, now) || s.refresh_family_id !== t.family_id) return { kind: "invalid" };
      // Security review M2: re-read the token under the session lock. A parallel refresh that won the lock
      // has committed by now, so the loser sees used_at and is classified as race (same device) or reuse.
      const cur = await trx
        .selectFrom("refresh_tokens")
        .select(["used_at", "expires_at", "used_device_hash"])
        .where("id", "=", t.token_id)
        .executeTakeFirst();
      if (!cur) return { kind: "invalid" };
      t.used_at = cur.used_at;
      t.expires_at = cur.expires_at;

      const claimed =
        t.used_at === null && t.expires_at.getTime() > now.getTime()
          ? await trx
              .updateTable("refresh_tokens")
              .set({ used_at: now, used_device_hash: deviceIdHash })
              .where("id", "=", t.token_id)
              .where("used_at", "is", null)
              .returning("id")
              .executeTakeFirst()
          : undefined;
      if (!claimed) {
        if (t.used_at === null) return { kind: "invalid" }; // expired, never used
        // A race only when this request AND the one that consumed the token both come from the session's device.
        const sameDevice =
          !!deviceIdHash &&
          !!s.device_id_hash &&
          s.device_id_hash.equals(deviceIdHash) &&
          !!cur.used_device_hash &&
          cur.used_device_hash.equals(deviceIdHash);
        if (sameDevice && now.getTime() - t.used_at.getTime() <= REFRESH_RACE_WINDOW_MS)
          return { kind: "race" };
        return { kind: "reuse", userId: t.user_id, sessionId: s.id };
      }

      const accessToken = newToken();
      const newRefresh = newToken();
      const newId_ = newId();
      const refreshExpiresAt = refreshExpiry(now, s.idle_timeout_seconds, s.absolute_expires_at);
      await trx
        .insertInto("refresh_tokens")
        .values({
          id: newId_,
          session_id: s.id,
          family_id: s.refresh_family_id,
          token_hash: hashToken(newRefresh),
          parent_id: t.token_id,
          issued_at: now,
          expires_at: refreshExpiresAt,
          used_at: null,
          replaced_by_id: null,
        })
        .execute();
      await trx
        .updateTable("refresh_tokens")
        .set({ replaced_by_id: newId_ })
        .where("id", "=", t.token_id)
        .execute();
      await trx
        .updateTable("sessions")
        .set({
          access_token_hash: hashToken(accessToken),
          access_expires_at: addSeconds(now, ACCESS_TOKEN_TTL),
          last_seen_at: now,
        })
        .where("id", "=", s.id)
        .execute();
      return {
        kind: "rotated",
        tokens: { accessToken, refreshToken: newRefresh, refreshExpiresAt },
        userId: t.user_id,
        sessionId: s.id,
      };
    },
  );
}

/**
 * Re-issues both tokens for an existing session (context switch, FR-017): outstanding refresh tokens are
 * consumed so an old token replayed later is treated as reuse (outside the same-device race window).
 */
export async function reissueSessionTokens(
  trx: import("kysely").Transaction<DB>,
  s: SessionRow,
  now: Date,
  changes: Partial<{
    active_organization_id: string | null;
    active_role: string | null;
    platform_context: boolean;
    idle_timeout_seconds: number;
    absolute_expires_at: Date;
    remember_device: boolean;
  }>,
): Promise<IssuedTokens> {
  const accessToken = newToken();
  const refreshToken = newToken();
  const tokenId = newId();
  const idle = changes.idle_timeout_seconds ?? s.idle_timeout_seconds;
  const absolute = changes.absolute_expires_at ?? s.absolute_expires_at;
  const refreshExpiresAt = refreshExpiry(now, idle, absolute);
  await trx
    .insertInto("refresh_tokens")
    .values({
      id: tokenId,
      session_id: s.id,
      family_id: s.refresh_family_id,
      token_hash: hashToken(refreshToken),
      parent_id: null,
      issued_at: now,
      expires_at: refreshExpiresAt,
      used_at: null,
      replaced_by_id: null,
    })
    .execute();
  await trx
    .updateTable("refresh_tokens")
    // Consumed by the session itself (authenticated request), so a tab refreshing right after still counts as a race.
    .set({ used_at: now, replaced_by_id: tokenId, used_device_hash: s.device_id_hash })
    .where("session_id", "=", s.id)
    .where("used_at", "is", null)
    .where("id", "!=", tokenId)
    .execute();
  await trx
    .updateTable("sessions")
    .set({
      ...changes,
      access_token_hash: hashToken(accessToken),
      access_expires_at: addSeconds(now, ACCESS_TOKEN_TTL),
      last_seen_at: now,
    })
    .where("id", "=", s.id)
    .execute();
  return { accessToken, refreshToken, refreshExpiresAt };
}
