import { sql, type Transaction } from "kysely";
import { withDbContext, setUserContext } from "../../../../db/context.ts";
import type { DB } from "../../../../db/types.ts";
import { RateLimitedError, ValidationError } from "../../../../shared/errors.ts";
import type { ServiceDeps } from "../../../../shared/deps.ts";
import { newId } from "../../../../shared/ids.ts";
import { recordAuditDetached } from "../../../audit/index.ts";
import {
  checkPasswordPolicy,
  getDummyHash,
  hashPassword,
  PASSWORD_MESSAGES,
  verifyPassword,
} from "../../domain/password.ts";
import { onPairFailure } from "../../domain/throttle.ts";
import { newOneTimeCode, normalizeCode } from "../../domain/totp.ts";
import { ThrottleStore } from "../../infra/throttle.ts";
import type { AuthState } from "../guard.ts";
import { notifySecurityEvent } from "../notify.ts";

/** Account recovery codes for username accounts (T090, FR-013a(b)): 5 single-use codes, argon2id hashes. */
export const ACCOUNT_CODE_COUNT = 5;
type Deps = Pick<ServiceDeps, "db" | "clock" | "jobs">;
type Meta = { ip: string; requestId: string };

/** Issues a new batch inside the caller's transaction (switching the RLS user to the account owner). */
export async function issueAccountCodes(
  trx: Transaction<DB>,
  userId: string,
  now: Date,
  restoreUserId?: string,
): Promise<string[]> {
  await setUserContext(trx, userId);
  await trx
    .updateTable("account_recovery_codes")
    .set({ used_at: now })
    .where("user_id", "=", userId)
    .where("used_at", "is", null)
    .execute();
  const batch = newId();
  const codes = Array.from({ length: ACCOUNT_CODE_COUNT }, () => newOneTimeCode(3, 4));
  for (const c of codes) {
    await trx
      .insertInto("account_recovery_codes")
      .values({
        id: newId(),
        user_id: userId,
        batch_id: batch,
        code_hash: await hashPassword(normalizeCode(c)),
        used_at: null,
        created_at: now,
      })
      .execute();
  }
  if (restoreUserId) await setUserContext(trx, restoreUserId);
  return codes;
}

export async function regenerateAccountCodes(deps: Deps, auth: AuthState, meta: Meta): Promise<string[]> {
  const now = deps.clock.now();
  const codes = await withDbContext(deps.db, { organizationId: null, userId: auth.user.id }, async (trx) => {
    const c = await issueAccountCodes(trx, auth.user.id, now);
    // FR-013d: new recovery material ends every other session and voids pending recovery links.
    await trx
      .updateTable("sessions")
      .set({ revoked_at: now, revoked_reason: "user_revoked" })
      .where("user_id", "=", auth.user.id)
      .where("id", "!=", auth.session.id)
      .where("revoked_at", "is", null)
      .execute();
    await trx
      .updateTable("credential_tokens")
      .set({ used_at: now })
      .where("user_id", "=", auth.user.id)
      .where("used_at", "is", null)
      .execute();
    return c;
  });
  await recordAuditDetached(deps.db, {
    organizationId: null,
    actorType: "user",
    actorUserId: auth.user.id,
    action: "auth.recovery.account_codes_regenerated",
    outcome: "success",
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
  await notifySecurityEvent(deps, auth.user.id, "account_recovery_regenerated");
  return codes;
}

/** POST /auth/recovery/account-code: same generic 400 for every failure; codes are never destroyed by wrong tries. */
export async function recoverWithAccountCode(
  deps: Deps,
  input: { username: string; recoveryCode: string; newPassword: string },
  meta: Meta,
): Promise<void> {
  const now = deps.clock.now();
  const username = input.username.trim().toLowerCase();
  const store = new ThrottleStore(deps.db);
  const key = ThrottleStore.key("account-code", username);
  // H1: the attempt is charged atomically before the secret is checked.
  if ((await store.reserve(key, "code", (r) => onPairFailure(r, now), now)).blocked) throw RateLimitedError();
  const generic = () =>
    ValidationError([{ path: "recoveryCode", message: "Tên đăng nhập hoặc mã khôi phục chưa đúng" }]);

  const user = (
    await sql<{ id: string }>`select id from auth_lookup_credentials(${username})`.execute(deps.db)
  ).rows[0];
  const wanted = normalizeCode(input.recoveryCode);
  const matched = user
    ? await withDbContext(deps.db, { organizationId: null, userId: user.id }, async (trx) => {
        const codes = await trx
          .selectFrom("account_recovery_codes")
          .select(["id", "code_hash"])
          .where("user_id", "=", user.id)
          .where("used_at", "is", null)
          .execute();
        for (const c of codes) if (await verifyPassword(c.code_hash, wanted)) return c.id;
        return null;
      })
    : (await verifyPassword(await getDummyHash(), wanted), null);
  if (!user || !matched) throw generic();
  await store.clear(key);
  const problems = checkPasswordPolicy(input.newPassword, { username });
  if (problems.length)
    throw ValidationError(problems.map((p) => ({ path: "newPassword", message: PASSWORD_MESSAGES[p] })));
  const remaining = await withDbContext(deps.db, { organizationId: null, userId: user.id }, async (trx) => {
    // L1: a code consumed by a parallel request cannot be used a second time.
    const used = await trx
      .updateTable("account_recovery_codes")
      .set({ used_at: now })
      .where("id", "=", matched)
      .where("used_at", "is", null)
      .executeTakeFirst();
    if (Number(used.numUpdatedRows) !== 1) throw generic();
    await trx
      .updateTable("users")
      .set({ password_hash: await hashPassword(input.newPassword), password_changed_at: now })
      .where("id", "=", user.id)
      .execute();
    await trx
      .updateTable("sessions")
      .set({ revoked_at: now, revoked_reason: "password_reset" })
      .where("user_id", "=", user.id)
      .where("revoked_at", "is", null)
      .execute();
    await trx
      .updateTable("credential_tokens")
      .set({ used_at: now })
      .where("user_id", "=", user.id)
      .where("used_at", "is", null)
      .execute();
    return (
      await trx
        .selectFrom("account_recovery_codes")
        .select("id")
        .where("user_id", "=", user.id)
        .where("used_at", "is", null)
        .execute()
    ).length;
  });
  await store.clear(key);
  await recordAuditDetached(deps.db, {
    organizationId: null,
    actorType: "user",
    actorUserId: user.id,
    action: "auth.recovery.account_code_used",
    outcome: "success",
    reason: `remaining:${remaining}`,
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
  await notifySecurityEvent(deps, user.id, "account_recovery_code_used");
}
