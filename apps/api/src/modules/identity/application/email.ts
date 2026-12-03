import { sql } from "kysely";
import { withDbContext } from "../../../db/context.ts";
import { ValidationError } from "../../../shared/errors.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { recordAuditDetached } from "../../audit/index.ts";
import { enqueuePlatformJob } from "../../platform/index.ts";
import { hashToken } from "../domain/tokens.ts";
import type { AuthState } from "./guard.ts";
import { notifySecurityEvent } from "./notify.ts";

/**
 * Add or change the account e-mail (contracts POST /me/email, FR-011 "bổ sung email sau", FR-016b):
 * a one-time link (30 min) goes to the NEW address; the current address (if any) gets a security notice.
 * The answer is the same whether or not the address is already used by another account.
 */
type Deps = Pick<ServiceDeps, "db" | "clock" | "jobs">;

export async function requestEmailChange(
  deps: Deps,
  auth: AuthState,
  email: string,
  meta: { ip: string; requestId: string },
) {
  const target = email.trim().toLowerCase();
  if (target === auth.user.email)
    throw ValidationError([{ path: "email", message: "Đây đã là email của bạn" }]);
  const taken = (await sql<{ t: boolean }>`select auth_email_taken(${target}) as t`.execute(deps.db)).rows[0]
    ?.t;
  await recordAuditDetached(deps.db, {
    organizationId: null,
    actorType: "user",
    actorUserId: auth.user.id,
    action: "user.email_change_requested",
    outcome: "success",
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
  if (taken) return;
  await enqueuePlatformJob(
    deps.jobs.queue,
    deps.jobs.ring,
    "identity",
    "email_verify.deliver",
    { userId: auth.user.id, email: target },
    { idempotencyKey: `ev:${auth.user.id}:${target}:${Math.floor(deps.clock.now().getTime() / 60_000)}` },
  );
}

export async function confirmEmailChange(deps: Deps, token: string, meta: { ip: string; requestId: string }) {
  const now = deps.clock.now();
  const invalid = () =>
    ValidationError([{ path: "token", message: "Liên kết không hợp lệ hoặc đã hết hạn" }]);
  const t = (
    await sql<{
      id: string;
      user_id: string;
      expires_at: Date;
      used_at: Date | null;
    }>`select * from auth_credential_token(${hashToken(token)}, 'email_verify')`.execute(deps.db)
  ).rows[0];
  if (!t || t.used_at || t.expires_at.getTime() <= now.getTime()) throw invalid();
  const hadEmail = await withDbContext(deps.db, { organizationId: null, userId: t.user_id }, async (trx) => {
    const row = await trx
      .selectFrom("credential_tokens")
      .select(["target_email"])
      .where("id", "=", t.id)
      .executeTakeFirstOrThrow();
    if (!row.target_email) throw invalid();
    const taken = (await sql<{ t: boolean }>`select auth_email_taken(${row.target_email}) as t`.execute(trx))
      .rows[0]?.t;
    if (taken) throw invalid();
    const before = await trx
      .selectFrom("users")
      .select("email")
      .where("id", "=", t.user_id)
      .executeTakeFirstOrThrow();
    await trx.updateTable("credential_tokens").set({ used_at: now }).where("id", "=", t.id).execute();
    await trx
      .updateTable("users")
      .set({ email: row.target_email, email_verified_at: now })
      .where("id", "=", t.user_id)
      .execute();
    return before.email;
  });
  await recordAuditDetached(deps.db, {
    organizationId: null,
    actorType: "user",
    actorUserId: t.user_id,
    action: "user.email_changed",
    outcome: "success",
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
  // L2: the previous address is told too, so a takeover that changes the e-mail cannot go unnoticed.
  await notifySecurityEvent(
    deps,
    t.user_id,
    hadEmail ? "email_changed" : "email_added",
    hadEmail ? { alsoTo: hadEmail } : {},
  );
}
