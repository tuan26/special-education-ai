import { sql } from "kysely";
import { timingSafeEqual } from "node:crypto";
import { withDbContext } from "../../../../db/context.ts";
import { RateLimitedError, ValidationError } from "../../../../shared/errors.ts";
import type { ServiceDeps } from "../../../../shared/deps.ts";
import { recordAudit } from "../../../audit/index.ts";
import { checkPasswordPolicy, hashPassword, PASSWORD_MESSAGES } from "../../domain/password.ts";
import { onPairFailure } from "../../domain/throttle.ts";
import { hashToken } from "../../domain/tokens.ts";
import { normalizeCode } from "../../domain/totp.ts";
import { ThrottleStore } from "../../infra/throttle.ts";
import { notifySecurityEvent } from "../notify.ts";

/**
 * Completion of an organization-assisted recovery (T091, FR-013b, FR-013d). Public endpoint, throttled per
 * identifier; generic error for every failure. Ends every session and voids pending recovery links.
 */
type Deps = Pick<ServiceDeps, "db" | "clock" | "jobs">;

export async function completeOrgAssistedRecovery(
  deps: Deps,
  input: {
    identifier: string;
    resetCode: string;
    newPassword?: string | undefined;
    resetMfa?: boolean | undefined;
  },
  meta: { ip: string; requestId: string },
): Promise<void> {
  const now = deps.clock.now();
  const id = input.identifier.trim().toLowerCase();
  const store = new ThrottleStore(deps.db);
  const key = ThrottleStore.key("c2", id);
  // H1: the attempt is charged atomically before the secret is checked.
  if ((await store.reserve(key, "code", (r) => onPairFailure(r, now), now)).blocked) throw RateLimitedError();
  const generic = () =>
    ValidationError([{ path: "resetCode", message: "Thông tin khôi phục chưa đúng hoặc mã đã hết hạn" }]);

  const r = (
    await sql<{
      id: string;
      subject_user_id: string;
      organization_id: string;
      scope: "password" | "mfa" | "both";
      reset_code_hash: Buffer;
      expires_at: Date;
    }>`
    select * from recovery_lookup(${id})`.execute(deps.db)
  ).rows[0];
  const ok =
    !!r &&
    r.expires_at.getTime() > now.getTime() &&
    timingSafeEqual(hashToken(normalizeCode(input.resetCode)), r.reset_code_hash);
  if (!ok) throw generic();
  const wantsPassword = r.scope !== "mfa";
  const wantsMfa = r.scope !== "password" || !!input.resetMfa;
  if (wantsPassword) {
    if (!input.newPassword)
      throw ValidationError([{ path: "newPassword", message: PASSWORD_MESSAGES.too_short }]);
    const problems = checkPasswordPolicy(input.newPassword, {
      email: id.includes("@") ? id : null,
      username: id.includes("@") ? null : id,
    });
    if (problems.length)
      throw ValidationError(problems.map((p) => ({ path: "newPassword", message: PASSWORD_MESSAGES[p] })));
  }
  const passwordHash = wantsPassword ? await hashPassword(input.newPassword!) : null;
  await withDbContext(
    deps.db,
    { organizationId: r.organization_id, userId: r.subject_user_id },
    async (trx) => {
      const marked = (
        await sql<{
          recovery_mark_completed: boolean | null;
        }>`select recovery_mark_completed(${r.id}::uuid)`.execute(trx)
      ).rows[0]?.recovery_mark_completed;
      if (!marked) throw generic();
      if (passwordHash)
        await trx
          .updateTable("users")
          .set({ password_hash: passwordHash, password_changed_at: now })
          .where("id", "=", r.subject_user_id)
          .execute();
      if (wantsMfa && r.scope !== "password") {
        await trx
          .updateTable("mfa_factors")
          .set({ deleted_at: now })
          .where("user_id", "=", r.subject_user_id)
          .where("deleted_at", "is", null)
          .execute();
        await trx
          .updateTable("mfa_recovery_codes")
          .set({ used_at: now })
          .where("user_id", "=", r.subject_user_id)
          .where("used_at", "is", null)
          .execute();
        await trx
          .updateTable("users")
          .set({ mfa_enabled: false })
          .where("id", "=", r.subject_user_id)
          .execute();
      }
      await trx
        .updateTable("sessions")
        .set({ revoked_at: now, revoked_reason: wantsPassword ? "password_reset" : "mfa_reset" })
        .where("user_id", "=", r.subject_user_id)
        .where("revoked_at", "is", null)
        .execute();
      await trx
        .updateTable("credential_tokens")
        .set({ used_at: now })
        .where("user_id", "=", r.subject_user_id)
        .where("used_at", "is", null)
        .execute();
      await recordAudit(trx, {
        organizationId: r.organization_id,
        actorType: "user",
        actorUserId: r.subject_user_id,
        action: "recovery.completed",
        outcome: "success",
        targetType: "recovery_request",
        targetId: r.id,
        reason: r.scope,
        ipAddress: meta.ip,
        requestId: meta.requestId,
      });
    },
  );
  await store.clear(key);
  await notifySecurityEvent(deps, r.subject_user_id, wantsPassword ? "password_reset" : "mfa_reset");
}
