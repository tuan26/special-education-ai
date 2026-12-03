import type { Kysely, Transaction } from "kysely";
import { withDbContext } from "../../../../db/context.ts";
import type { DB } from "../../../../db/types.ts";
import {
  AppError,
  ForbiddenError,
  NotFoundError,
  RateLimitedError,
  ValidationError,
} from "../../../../shared/errors.ts";
import type { ServiceDeps } from "../../../../shared/deps.ts";
import { newId } from "../../../../shared/ids.ts";
import { recordAuditDetached } from "../../../audit/index.ts";
import { isLocked, onPairFailure, onWindowedAttempt } from "../../domain/throttle.ts";
import { hashPassword, verifyPassword } from "../../domain/password.ts";
import {
  decryptSecret,
  encryptSecret,
  newOneTimeCode,
  newTotpSecret,
  normalizeCode,
  otpauthUri,
  secretDisplay,
  verifyTotp,
} from "../../domain/totp.ts";
import { revokeSession } from "../../infra/sessions.ts";
import { ThrottleStore } from "../../infra/throttle.ts";
import type { AuthState } from "../guard.ts";
import { notifySecurityEvent } from "../notify.ts";

/** TOTP MFA with up to two devices and 10 single-use recovery codes (T048, FR-013a(d), FR-014, R-06). */
export const MAX_FACTORS = 2;
export const RECOVERY_CODE_COUNT = 10;
const PENDING_FACTOR_TTL_MS = 15 * 60 * 1000;
const ISSUER = "Giáo dục Đặc biệt";

type Deps = Pick<ServiceDeps, "db" | "clock" | "jobs" | "mfaRing">;

const userCtx = <T>(deps: Deps, userId: string, fn: (trx: Transaction<DB>) => Promise<T>) =>
  withDbContext(deps.db, { organizationId: null, userId }, fn);

async function confirmedFactors(trx: Transaction<DB>, userId: string) {
  return trx
    .selectFrom("mfa_factors")
    .selectAll()
    .where("user_id", "=", userId)
    .where("deleted_at", "is", null)
    .where("confirmed_at", "is not", null)
    .orderBy("created_at")
    .execute();
}

async function newRecoveryCodes(trx: Transaction<DB>, userId: string, now: Date): Promise<string[]> {
  await trx
    .updateTable("mfa_recovery_codes")
    .set({ used_at: now })
    .where("user_id", "=", userId)
    .where("used_at", "is", null)
    .execute();
  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, () => newOneTimeCode(3, 4));
  for (const code of codes) {
    await trx
      .insertInto("mfa_recovery_codes")
      .values({
        id: newId(),
        user_id: userId,
        code_hash: await hashPassword(normalizeCode(code)),
        used_at: null,
        created_at: now,
      })
      .execute();
  }
  return codes;
}

export async function listFactors(deps: Deps, auth: AuthState) {
  return userCtx(deps, auth.user.id, async (trx) =>
    (await confirmedFactors(trx, auth.user.id)).map((f) => ({
      id: f.id,
      label: f.label,
      createdAt: f.created_at,
      lastUsedAt: f.last_used_at,
    })),
  );
}

/** Starts enrolment of a (first or second) device. The secret is shown once and stored encrypted. */
export async function startEnrolment(deps: Deps, auth: AuthState, label: string) {
  const now = deps.clock.now();
  return userCtx(deps, auth.user.id, async (trx) => {
    const existing = await confirmedFactors(trx, auth.user.id);
    if (existing.length >= MAX_FACTORS) throw new AppError(409, "conflict", "Đã có đủ 2 thiết bị xác thực");
    await trx
      .updateTable("mfa_factors")
      .set({ deleted_at: now })
      .where("user_id", "=", auth.user.id)
      .where("confirmed_at", "is", null)
      .where("deleted_at", "is", null)
      .execute();
    const secret = newTotpSecret();
    const { enc, version } = encryptSecret(deps.mfaRing, secret);
    const id = newId();
    await trx
      .insertInto("mfa_factors")
      .values({
        id,
        user_id: auth.user.id,
        label,
        secret_enc: enc,
        key_version: version,
        last_used_step: null,
        created_at: now,
        last_used_at: null,
        deleted_at: null,
        confirmed_at: null,
      })
      .execute();
    return {
      factorId: id,
      otpauthUri: otpauthUri(secret, auth.user.email ?? auth.user.username ?? auth.user.id, ISSUER),
      secretDisplay: secretDisplay(secret),
    };
  });
}

/** Confirms a device with a valid code. The first device enables MFA and returns recovery codes (shown once). */
export async function confirmEnrolment(
  deps: Deps,
  auth: AuthState,
  input: { factorId?: string; code: string },
  meta: { ip: string; requestId: string },
) {
  const now = deps.clock.now();
  const result = await userCtx(deps, auth.user.id, async (trx) => {
    let q = trx
      .selectFrom("mfa_factors")
      .selectAll()
      .where("user_id", "=", auth.user.id)
      .where("deleted_at", "is", null)
      .where("confirmed_at", "is", null);
    if (input.factorId) q = q.where("id", "=", input.factorId);
    const pending = await q.orderBy("created_at", "desc").executeTakeFirst();
    if (!pending || now.getTime() - pending.created_at.getTime() > PENDING_FACTOR_TTL_MS)
      throw NotFoundError();
    const step = verifyTotp(
      decryptSecret(deps.mfaRing, pending.secret_enc, pending.key_version),
      input.code.trim(),
      now,
      null,
    );
    if (step === null) throw ValidationError([{ path: "code", message: "Mã chưa đúng hoặc đã hết hạn" }]);
    const first = (await confirmedFactors(trx, auth.user.id)).length === 0;
    await trx
      .updateTable("mfa_factors")
      .set({ confirmed_at: now, last_used_step: String(step), last_used_at: now })
      .where("id", "=", pending.id)
      .execute();
    let recoveryCodes: string[] | null = null;
    if (first) {
      await trx.updateTable("users").set({ mfa_enabled: true }).where("id", "=", auth.user.id).execute();
      recoveryCodes = await newRecoveryCodes(trx, auth.user.id, now);
    }
    await trx
      .updateTable("sessions")
      .set({ mfa_verified_at: now, last_auth_at: now })
      .where("id", "=", auth.session.id)
      .execute();
    return { first, recoveryCodes };
  });
  await recordAuditDetached(deps.db, {
    organizationId: null,
    actorType: "user",
    actorUserId: auth.user.id,
    action: result.first ? "auth.mfa.enabled" : "auth.mfa.factor_added",
    outcome: "success",
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
  await notifySecurityEvent(deps, auth.user.id, result.first ? "mfa_enabled" : "mfa_factor_added");
  return { recoveryCodes: result.recoveryCodes };
}

/**
 * Second step of login (FR-014, FR-018): 5 wrong codes on one pending session revoke it;
 * 10 wrong codes per account per hour lock MFA verification for 60 minutes.
 */
export async function verifySecondFactor(
  deps: Deps,
  auth: AuthState,
  input: { code?: string; recoveryCode?: string },
  meta: { ip: string; requestId: string },
) {
  const now = deps.clock.now();
  const store = new ThrottleStore(deps.db);
  const sessionKey = ThrottleStore.key("mfa-session", auth.session.id);
  const accountKey = ThrottleStore.key("mfa-account", auth.user.id);
  // H1: both counters are charged atomically BEFORE the code is checked, so parallel requests cannot exceed
  // 5 attempts per session or 10 per account per hour.
  const pre = await store.atomic([sessionKey, accountKey], (get, put) => {
    if (isLocked(get(accountKey), now) || isLocked(get(sessionKey), now)) return null;
    const sessionRec = onPairFailure(get(sessionKey), now);
    put(sessionKey, "code", sessionRec);
    put(accountKey, "code", onWindowedAttempt(get(accountKey), now, 60, 9, 60));
    return sessionRec;
  });
  if (!pre) throw RateLimitedError();

  const ok = await userCtx(deps, auth.user.id, async (trx) => {
    if (input.code) {
      for (const f of await confirmedFactors(trx, auth.user.id)) {
        const step = verifyTotp(
          decryptSecret(deps.mfaRing, f.secret_enc, f.key_version),
          input.code.trim(),
          now,
          f.last_used_step === null ? null : Number(f.last_used_step),
        );
        if (step !== null) {
          // L1: the step is consumed only if no parallel request consumed it (or a later one) first.
          const used = await trx
            .updateTable("mfa_factors")
            .set({ last_used_step: String(step), last_used_at: now })
            .where("id", "=", f.id)
            .where((eb) => eb.or([eb("last_used_step", "is", null), eb("last_used_step", "<", String(step))]))
            .executeTakeFirst();
          if (Number(used.numUpdatedRows) === 1) return "code" as const;
          return null;
        }
      }
      return null;
    }
    if (input.recoveryCode) {
      const wanted = normalizeCode(input.recoveryCode);
      const codes = await trx
        .selectFrom("mfa_recovery_codes")
        .select(["id", "code_hash"])
        .where("user_id", "=", auth.user.id)
        .where("used_at", "is", null)
        .execute();
      for (const c of codes) {
        if (await verifyPassword(c.code_hash, wanted)) {
          const used = await trx
            .updateTable("mfa_recovery_codes")
            .set({ used_at: now })
            .where("id", "=", c.id)
            .where("used_at", "is", null)
            .executeTakeFirst();
          return Number(used.numUpdatedRows) === 1 ? ("recovery" as const) : null;
        }
      }
    }
    return null;
  });

  if (!ok) {
    const sessionRec = pre;
    await recordAuditDetached(deps.db, {
      organizationId: null,
      actorType: "user",
      actorUserId: auth.user.id,
      action: "auth.mfa.failed",
      outcome: "failure",
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
    if (sessionRec.lockedUntil) {
      await revokeSession(deps.db, auth.user.id, auth.session.id, "risk_lockout", now);
      throw RateLimitedError();
    }
    throw ValidationError([
      { path: input.code ? "code" : "recoveryCode", message: "Mã chưa đúng hoặc đã hết hạn" },
    ]);
  }

  await store.clear(sessionKey);
  await store.undo(accountKey, "code", 9);
  await userCtx(deps, auth.user.id, (trx) =>
    trx
      .updateTable("sessions")
      .set({ mfa_verified_at: now, last_auth_at: now })
      .where("id", "=", auth.session.id)
      .execute(),
  );
  await recordAuditDetached(deps.db, {
    organizationId: null,
    actorType: "user",
    actorUserId: auth.user.id,
    action: "auth.mfa.verified",
    outcome: "success",
    reason: ok,
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
  if (ok === "recovery") await notifySecurityEvent(deps, auth.user.id, "mfa_recovery_code_used");
  const remaining = await userCtx(
    deps,
    auth.user.id,
    async (trx) =>
      (
        await trx
          .selectFrom("mfa_recovery_codes")
          .select("id")
          .where("user_id", "=", auth.user.id)
          .where("used_at", "is", null)
          .execute()
      ).length,
  );
  return { method: ok, recoveryCodesRemaining: remaining };
}

/** MFA cannot be turned off by holders of roles that require it (permissions.md §4). */
function assertMfaOptional(auth: AuthState) {
  if (auth.isPlatformAdmin || auth.roles.some((r) => r.role === "owner" || r.role === "branch_manager")) {
    throw new AppError(409, "conflict", "Vai trò của bạn bắt buộc dùng xác thực hai lớp");
  }
}

export async function removeFactor(
  deps: Deps,
  auth: AuthState,
  factorId: string,
  meta: { ip: string; requestId: string },
) {
  const now = deps.clock.now();
  await userCtx(deps, auth.user.id, async (trx) => {
    const factors = await confirmedFactors(trx, auth.user.id);
    if (!factors.some((f) => f.id === factorId)) throw NotFoundError();
    if (factors.length === 1) assertMfaOptional(auth);
    await trx.updateTable("mfa_factors").set({ deleted_at: now }).where("id", "=", factorId).execute();
    if (factors.length === 1) {
      await trx.updateTable("users").set({ mfa_enabled: false }).where("id", "=", auth.user.id).execute();
      await trx
        .updateTable("mfa_recovery_codes")
        .set({ used_at: now })
        .where("user_id", "=", auth.user.id)
        .where("used_at", "is", null)
        .execute();
    }
    // A removed device may be lost: end every other session (they may have been verified with it).
    await trx
      .updateTable("sessions")
      .set({ revoked_at: now, revoked_reason: "mfa_factor_removed" })
      .where("user_id", "=", auth.user.id)
      .where("id", "!=", auth.session.id)
      .where("revoked_at", "is", null)
      .execute();
  });
  await recordAuditDetached(deps.db, {
    organizationId: null,
    actorType: "user",
    actorUserId: auth.user.id,
    action: "auth.mfa.factor_removed",
    outcome: "success",
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
  await notifySecurityEvent(deps, auth.user.id, "mfa_factor_removed");
}

export async function disableMfa(
  deps: Deps,
  auth: AuthState,
  code: string,
  meta: { ip: string; requestId: string },
) {
  assertMfaOptional(auth);
  const now = deps.clock.now();
  // Re-review N1: shares the step-up budget; charged before the code is checked.
  const store = new ThrottleStore(deps.db);
  const key = ThrottleStore.key("reauth", auth.user.id);
  if ((await store.reserve(key, "pair", (r) => onPairFailure(r, now), now)).blocked) throw RateLimitedError();
  await userCtx(deps, auth.user.id, async (trx) => {
    const factors = await confirmedFactors(trx, auth.user.id);
    const valid = factors.some(
      (f) =>
        verifyTotp(
          decryptSecret(deps.mfaRing, f.secret_enc, f.key_version),
          code.trim(),
          now,
          f.last_used_step === null ? null : Number(f.last_used_step),
        ) !== null,
    );
    if (!valid) throw ValidationError([{ path: "code", message: "Mã chưa đúng hoặc đã hết hạn" }]);
    await store.clear(key);
    await trx
      .updateTable("mfa_factors")
      .set({ deleted_at: now })
      .where("user_id", "=", auth.user.id)
      .where("deleted_at", "is", null)
      .execute();
    await trx
      .updateTable("mfa_recovery_codes")
      .set({ used_at: now })
      .where("user_id", "=", auth.user.id)
      .where("used_at", "is", null)
      .execute();
    await trx.updateTable("users").set({ mfa_enabled: false }).where("id", "=", auth.user.id).execute();
    await trx
      .updateTable("sessions")
      .set({ revoked_at: now, revoked_reason: "mfa_reset" })
      .where("user_id", "=", auth.user.id)
      .where("id", "!=", auth.session.id)
      .where("revoked_at", "is", null)
      .execute();
  });
  await recordAuditDetached(deps.db, {
    organizationId: null,
    actorType: "user",
    actorUserId: auth.user.id,
    action: "auth.mfa.disabled",
    outcome: "success",
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
  await notifySecurityEvent(deps, auth.user.id, "mfa_disabled");
}

export async function regenerateRecoveryCodes(
  deps: Deps,
  auth: AuthState,
  meta: { ip: string; requestId: string },
) {
  if (!auth.user.mfaEnabled) throw ForbiddenError("mfa_required");
  const now = deps.clock.now();
  const codes = await userCtx(deps, auth.user.id, async (trx) => {
    const c = await newRecoveryCodes(trx, auth.user.id, now);
    // FR-013d: new recovery codes end every other session.
    await trx
      .updateTable("sessions")
      .set({ revoked_at: now, revoked_reason: "user_revoked" })
      .where("user_id", "=", auth.user.id)
      .where("id", "!=", auth.session.id)
      .where("revoked_at", "is", null)
      .execute();
    return c;
  });
  await recordAuditDetached(deps.db, {
    organizationId: null,
    actorType: "user",
    actorUserId: auth.user.id,
    action: "auth.mfa.recovery_regenerated",
    outcome: "success",
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
  await notifySecurityEvent(deps, auth.user.id, "mfa_recovery_regenerated");
  return codes;
}

export type { Kysely };
