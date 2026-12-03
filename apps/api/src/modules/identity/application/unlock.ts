import { sql } from "kysely";
import { withDbContext } from "../../../db/context.ts";
import { ValidationError } from "../../../shared/errors.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { recordAuditDetached } from "../../audit/index.ts";
import { enqueuePlatformJob } from "../../platform/index.ts";
import { onWindowedAttempt, isLocked } from "../domain/throttle.ts";
import { hashToken } from "../domain/tokens.ts";
import { loginKeys, ThrottleStore } from "../infra/throttle.ts";

/** Unlock by e-mail after a distributed account lock (T077, FR-018): at most 5 unlock e-mails per account per day. */
type Deps = Pick<ServiceDeps, "db" | "clock" | "jobs">;

export async function sendUnlockLink(deps: Deps, userId: string): Promise<void> {
  const now = deps.clock.now();
  const store = new ThrottleStore(deps.db);
  const key = ThrottleStore.key("unlock-mail", userId);
  const allowed = await store.atomic([key], (get, put) => {
    if (isLocked(get(key), now)) return false;
    const next = onWindowedAttempt(get(key), now, 24 * 60, 4, 24 * 60);
    put(key, "code", next);
    return !isLocked(next, now) || next.failureCount <= 5;
  });
  if (!allowed) return;
  await enqueuePlatformJob(
    deps.jobs.queue,
    deps.jobs.ring,
    "identity",
    "credential_link.deliver",
    { userId, kind: "email_unlock" },
    { idempotencyKey: `unlock:${userId}:${Math.floor(now.getTime() / 60_000)}` },
  );
}

export async function unlockAccount(
  deps: Deps,
  token: string,
  meta: { ip: string; requestId: string },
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
    }>`select * from auth_credential_token(${hashToken(token)}, 'email_unlock')`.execute(deps.db)
  ).rows[0];
  if (!t || t.used_at || t.expires_at.getTime() <= now.getTime()) throw invalid();
  const ids = await withDbContext(deps.db, { organizationId: null, userId: t.user_id }, async (trx) => {
    const claimed = await trx
      .updateTable("credential_tokens")
      .set({ used_at: now })
      .where("id", "=", t.id)
      .where("used_at", "is", null)
      .returning("id")
      .executeTakeFirst();
    if (!claimed) throw invalid();
    return trx
      .selectFrom("users")
      .select(["email", "username"])
      .where("id", "=", t.user_id)
      .executeTakeFirstOrThrow();
  });
  const store = new ThrottleStore(deps.db);
  for (const identifier of [ids.email, ids.username].filter((v): v is string => !!v))
    await store.clear(loginKeys(identifier, "0.0.0.0").account);
  await recordAuditDetached(deps.db, {
    organizationId: null,
    actorType: "user",
    actorUserId: t.user_id,
    action: "auth.unlock",
    outcome: "success",
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
}
