import { sql } from "kysely";
import { withDbContext } from "../../../db/context.ts";
import { RateLimitedError, ValidationError } from "../../../shared/errors.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { recordAuditDetached } from "../../audit/index.ts";
import { enqueuePlatformJob } from "../../platform/index.ts";
import { checkPasswordPolicy, hashPassword, PASSWORD_MESSAGES, verifyPassword } from "../domain/password.ts";
import { isLocked, onPairFailure, onWindowedAttempt } from "../domain/throttle.ts";
import { hashToken } from "../domain/tokens.ts";
import { decryptSecret, verifyTotp } from "../domain/totp.ts";
import { ThrottleStore, sourceBlock } from "../infra/throttle.ts";
import type { AuthState } from "./guard.ts";
import { notifySecurityEvent } from "./notify.ts";

/** Password reset by email (T072, FR-013a(a), FR-013d), password change and step-up re-authentication (T075). */
type Deps = Pick<ServiceDeps, "db" | "clock" | "jobs" | "mfaRing">;
type Meta = { ip: string; requestId: string };

function assertPolicy(password: string, ids: { email?: string | null; username?: string | null }) {
  const problems = checkPasswordPolicy(password, ids);
  if (problems.length)
    throw ValidationError(problems.map((p) => ({ path: "newPassword", message: PASSWORD_MESSAGES[p] })));
}

/** Always answers the same way (202); limits: 3/hour per account, 10/hour per source (FR-018). */
export async function requestPasswordReset(deps: Deps, email: string, meta: Meta): Promise<void> {
  const now = deps.clock.now();
  const store = new ThrottleStore(deps.db);
  const sourceKey = ThrottleStore.key("forgot-source", sourceBlock(meta.ip));
  const accountKey = ThrottleStore.key("forgot-account", email.trim().toLowerCase());
  const gate = await store.atomic([sourceKey, accountKey], (get, put) => {
    if (isLocked(get(sourceKey), now)) return "source_locked" as const;
    const source = onWindowedAttempt(get(sourceKey), now, 60, 10, 60);
    put(sourceKey, "source", source);
    if (isLocked(source, now)) return "source_locked" as const;
    if (isLocked(get(accountKey), now)) return "account_locked" as const;
    const account = onWindowedAttempt(get(accountKey), now, 60, 3, 60);
    put(accountKey, "account", account);
    return isLocked(account, now) ? ("account_locked" as const) : ("ok" as const);
  });
  if (gate === "source_locked") throw RateLimitedError();
  if (gate === "account_locked") return;
  const user = (
    await sql<{ id: string }>`select id from auth_user_by_email(${email.trim()})`.execute(deps.db)
  ).rows[0];
  if (!user) return;
  await enqueuePlatformJob(
    deps.jobs.queue,
    deps.jobs.ring,
    "identity",
    "credential_link.deliver",
    { userId: user.id, kind: "email_reset" },
    { idempotencyKey: `reset:${user.id}:${Math.floor(now.getTime() / 60_000)}` },
  );
  await recordAuditDetached(deps.db, {
    organizationId: null,
    actorType: "user",
    actorUserId: user.id,
    action: "auth.password.reset_requested",
    outcome: "success",
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
}

export async function completePasswordReset(
  deps: Deps,
  input: { token: string; newPassword: string },
  meta: Meta,
): Promise<void> {
  const now = deps.clock.now();
  const invalid = () =>
    ValidationError([{ path: "token", message: "Liên kết không hợp lệ hoặc đã hết hạn" }]);
  const t = (
    await sql<{
      id: string;
      user_id: string;
      expires_at: Date;
      used_at: Date | null;
    }>`select * from auth_credential_token(${hashToken(input.token)}, 'email_reset')`.execute(deps.db)
  ).rows[0];
  if (!t || t.used_at || t.expires_at.getTime() <= now.getTime()) throw invalid();
  await withDbContext(deps.db, { organizationId: null, userId: t.user_id }, async (trx) => {
    const u = await trx
      .selectFrom("users")
      .select(["email", "username"])
      .where("id", "=", t.user_id)
      .executeTakeFirstOrThrow();
    assertPolicy(input.newPassword, u);
    const claimed = await trx
      .updateTable("credential_tokens")
      .set({ used_at: now })
      .where("id", "=", t.id)
      .where("used_at", "is", null)
      .returning("id")
      .executeTakeFirst();
    if (!claimed) throw invalid();
    await trx
      .updateTable("credential_tokens")
      .set({ used_at: now })
      .where("user_id", "=", t.user_id)
      .where("used_at", "is", null)
      .execute();
    await trx
      .updateTable("users")
      .set({
        password_hash: await hashPassword(input.newPassword),
        password_changed_at: now,
        email_verified_at: now,
      })
      .where("id", "=", t.user_id)
      .execute();
    await trx
      .updateTable("sessions")
      .set({ revoked_at: now, revoked_reason: "password_reset" })
      .where("user_id", "=", t.user_id)
      .where("revoked_at", "is", null)
      .execute();
  });
  await recordAuditDetached(deps.db, {
    organizationId: null,
    actorType: "user",
    actorUserId: t.user_id,
    action: "auth.password.reset_completed",
    outcome: "success",
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
  await notifySecurityEvent(deps, t.user_id, "password_reset");
}

/** Changing the password ends every OTHER session (FR-016). */
export async function changePassword(
  deps: Deps,
  auth: AuthState,
  input: { currentPassword: string; newPassword: string },
  meta: Meta,
): Promise<void> {
  const now = deps.clock.now();
  // Re-review N1: same budget as step-up re-authentication, charged before the current password is checked.
  const store = new ThrottleStore(deps.db);
  const key = ThrottleStore.key("reauth", auth.user.id);
  if ((await store.reserve(key, "pair", (r) => onPairFailure(r, now), now)).blocked) throw RateLimitedError();
  await withDbContext(deps.db, { organizationId: null, userId: auth.user.id }, async (trx) => {
    const u = await trx
      .selectFrom("users")
      .select(["password_hash", "email", "username"])
      .where("id", "=", auth.user.id)
      .executeTakeFirstOrThrow();
    if (!u.password_hash || !(await verifyPassword(u.password_hash, input.currentPassword)))
      throw ValidationError([{ path: "currentPassword", message: "Mật khẩu hiện tại chưa đúng" }]);
    await store.clear(key);
    assertPolicy(input.newPassword, u);
    await trx
      .updateTable("users")
      .set({ password_hash: await hashPassword(input.newPassword), password_changed_at: now })
      .where("id", "=", auth.user.id)
      .execute();
    await trx
      .updateTable("credential_tokens")
      .set({ used_at: now })
      .where("user_id", "=", auth.user.id)
      .where("used_at", "is", null)
      .execute();
    await trx
      .updateTable("sessions")
      .set({ revoked_at: now, revoked_reason: "password_changed" })
      .where("user_id", "=", auth.user.id)
      .where("id", "!=", auth.session.id)
      .where("revoked_at", "is", null)
      .execute();
  });
  await recordAuditDetached(deps.db, {
    organizationId: null,
    actorType: "user",
    actorUserId: auth.user.id,
    action: "auth.password.changed",
    outcome: "success",
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
  await notifySecurityEvent(deps, auth.user.id, "password_changed");
}

/** POST /auth/reauth: password (+ TOTP when MFA is on) refreshes last_auth_at (FR-017 step-up). */
export async function reauthenticate(
  deps: Deps,
  auth: AuthState,
  input: { password: string; code?: string | undefined },
  meta: Meta,
): Promise<void> {
  const now = deps.clock.now();
  const store = new ThrottleStore(deps.db);
  const key = ThrottleStore.key("reauth", auth.user.id);
  // H1: the attempt is charged atomically before the secret is checked.
  if ((await store.reserve(key, "pair", (r) => onPairFailure(r, now), now)).blocked) throw RateLimitedError();
  const ok = await withDbContext(deps.db, { organizationId: null, userId: auth.user.id }, async (trx) => {
    const u = await trx
      .selectFrom("users")
      .select(["password_hash", "mfa_enabled"])
      .where("id", "=", auth.user.id)
      .executeTakeFirstOrThrow();
    if (!u.password_hash || !(await verifyPassword(u.password_hash, input.password))) return false;
    if (u.mfa_enabled) {
      if (!input.code) return false;
      const factors = await trx
        .selectFrom("mfa_factors")
        .selectAll()
        .where("user_id", "=", auth.user.id)
        .where("deleted_at", "is", null)
        .where("confirmed_at", "is not", null)
        .execute();
      const hit = factors
        .map((f) => ({
          f,
          step: verifyTotp(
            decryptSecret(deps.mfaRing, f.secret_enc, f.key_version),
            input.code!.trim(),
            now,
            f.last_used_step === null ? null : Number(f.last_used_step),
          ),
        }))
        .find((x) => x.step !== null);
      if (!hit) return false;
      const used = await trx
        .updateTable("mfa_factors")
        .set({ last_used_step: String(hit.step), last_used_at: now })
        .where("id", "=", hit.f.id)
        .where((eb) => eb.or([eb("last_used_step", "is", null), eb("last_used_step", "<", String(hit.step))]))
        .executeTakeFirst();
      if (Number(used.numUpdatedRows) !== 1) return false;
    }
    await trx
      .updateTable("sessions")
      .set({ last_auth_at: now, ...(u.mfa_enabled ? { mfa_verified_at: now } : {}) })
      .where("id", "=", auth.session.id)
      .execute();
    return true;
  });
  if (!ok) {
    await recordAuditDetached(deps.db, {
      organizationId: null,
      actorType: "user",
      actorUserId: auth.user.id,
      action: "auth.reauth",
      outcome: "failure",
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
    throw ValidationError([{ path: "password", message: "Thông tin xác nhận chưa đúng" }]);
  }
  await store.clear(key);
  await recordAuditDetached(deps.db, {
    organizationId: null,
    actorType: "user",
    actorUserId: auth.user.id,
    action: "auth.reauth",
    outcome: "success",
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
}
