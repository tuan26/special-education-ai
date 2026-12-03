import type { OrgRole } from "@sea/contracts";
import { type Transaction, sql } from "kysely";
import { timingSafeEqual } from "node:crypto";
import { withDbContext } from "../../../db/context.ts";
import type { DB } from "../../../db/types.ts";
import { RateLimitedError, ValidationError } from "../../../shared/errors.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit } from "../../audit/index.ts";
import { checkPasswordPolicy, hashPassword, PASSWORD_MESSAGES, verifyPassword } from "../domain/password.ts";
import { onPairFailure } from "../domain/throttle.ts";
import { hashToken } from "../domain/tokens.ts";
import { normalizeCode } from "../domain/totp.ts";
import { ThrottleStore } from "../infra/throttle.ts";

/**
 * Account activation (T047, T059, FR-011, FR-036a): email link or username + activation code.
 * The privacy notice must be acknowledged. Intended roles are re-validated at activation (FR-010):
 * roles on branches that are no longer active are skipped.
 */
type Deps = Pick<ServiceDeps, "db" | "clock">;
const INVALID = () =>
  ValidationError([{ path: "token", message: "Liên kết hoặc mã kích hoạt không hợp lệ hoặc đã hết hạn" }]);
const MAX_CODE_FAILURES = 20;

export interface IntendedRole {
  role: OrgRole;
  branchId: string | null;
}

function passwordErrors(password: string, ids: { email?: string | null; username?: string | null }) {
  const problems = checkPasswordPolicy(password, ids);
  if (problems.length)
    throw ValidationError(problems.map((p) => ({ path: "newPassword", message: PASSWORD_MESSAGES[p] })));
}

/** Grants intended roles inside the organization transaction; skips roles whose branch is gone. */
async function grantIntendedRoles(
  trx: Transaction<DB>,
  orgId: string,
  membershipId: string,
  roles: IntendedRole[],
  grantedBy: string | null,
  now: Date,
) {
  for (const r of roles) {
    if (r.branchId) {
      const b = await trx
        .selectFrom("branches")
        .select("status")
        .where("id", "=", r.branchId)
        .executeTakeFirst();
      if (!b || b.status !== "active") continue;
    }
    const exists = await trx
      .selectFrom("role_assignments")
      .select("id")
      .where("membership_id", "=", membershipId)
      .where("role", "=", r.role)
      .where((eb) => (r.branchId ? eb("branch_id", "=", r.branchId) : eb("branch_id", "is", null)))
      .where("revoked_at", "is", null)
      .executeTakeFirst();
    if (exists) continue;
    await trx
      .insertInto("role_assignments")
      .values({
        id: newId(),
        organization_id: orgId,
        membership_id: membershipId,
        role: r.role,
        branch_id: r.branchId,
        granted_by: grantedBy,
        granted_at: now,
        revoked_at: null,
        revoked_by: null,
      })
      .execute();
  }
}

export async function activateWithLink(
  deps: Deps,
  input: {
    token: string;
    displayName?: string | undefined;
    newPassword?: string | undefined;
    password?: string | undefined;
  },
  meta: { ip: string; requestId: string },
): Promise<{ userId: string }> {
  const now = deps.clock.now();
  const inv = (
    await sql<{
      id: string;
      organization_id: string;
      kind: string;
      email: string | null;
      intended_roles: IntendedRole[];
      expires_at: Date;
      used_at: Date | null;
      revoked_at: Date | null;
    }>`
    select * from auth_invitation_by_token(${hashToken(input.token)})`.execute(deps.db)
  ).rows[0];
  if (
    !inv ||
    inv.kind !== "email_invite" ||
    !inv.email ||
    inv.used_at ||
    inv.revoked_at ||
    inv.expires_at.getTime() <= now.getTime()
  )
    throw INVALID();

  const existing = (
    await sql<{ id: string; has_password: boolean }>`select * from auth_user_by_email(${inv.email})`.execute(
      deps.db,
    )
  ).rows[0];
  let userId: string;
  let newUser: { displayName: string; passwordHash: string } | null = null;
  if (existing?.has_password) {
    // Someone who already has an account confirms with their current password; it is never overwritten.
    const cred = (
      await sql<{
        password_hash: string | null;
      }>`select password_hash from auth_lookup_credentials(${inv.email})`.execute(deps.db)
    ).rows[0];
    if (
      !input.password ||
      !cred?.password_hash ||
      !(await verifyPassword(cred.password_hash, input.password))
    ) {
      throw ValidationError([{ path: "password", message: "Mật khẩu chưa đúng" }]);
    }
    userId = existing.id;
  } else {
    const displayName = input.displayName?.trim() ?? "";
    if (displayName.length < 1 || displayName.length > 120)
      throw ValidationError([{ path: "displayName", message: "Vui lòng nhập họ và tên" }]);
    if (!input.newPassword)
      throw ValidationError([{ path: "newPassword", message: PASSWORD_MESSAGES.too_short }]);
    passwordErrors(input.newPassword, { email: inv.email });
    userId = existing?.id ?? newId();
    newUser = { displayName, passwordHash: await hashPassword(input.newPassword) };
  }

  await withDbContext(deps.db, { organizationId: inv.organization_id, userId }, async (trx) => {
    const open = await trx
      .selectFrom("invitations")
      .select("id")
      .where("id", "=", inv.id)
      .where("used_at", "is", null)
      .where("revoked_at", "is", null)
      .forUpdate()
      .executeTakeFirst();
    if (!open) throw INVALID();
    if (newUser && !existing) {
      await trx
        .insertInto("users")
        .values({
          id: userId,
          email: inv.email,
          username: null,
          display_name: newUser.displayName,
          password_hash: newUser.passwordHash,
          password_changed_at: now,
          email_verified_at: now,
        })
        .execute();
    } else if (newUser) {
      await trx
        .updateTable("users")
        .set({
          display_name: newUser.displayName,
          password_hash: newUser.passwordHash,
          password_changed_at: now,
          email_verified_at: now,
        })
        .where("id", "=", userId)
        .execute();
    }
    const membership = await trx
      .selectFrom("memberships")
      .select(["id", "status"])
      .where("user_id", "=", userId)
      .executeTakeFirst();
    let membershipId = membership?.id;
    if (!membershipId) {
      membershipId = newId();
      await trx
        .insertInto("memberships")
        .values({
          id: membershipId,
          organization_id: inv.organization_id,
          user_id: userId,
          status: "active",
          invited_by: null,
          activated_at: now,
          deactivated_at: null,
          deactivated_by: null,
          deactivation_reason: null,
        })
        .execute();
    } else if (membership!.status !== "active") {
      await trx
        .updateTable("memberships")
        .set({ status: "active", activated_at: now })
        .where("id", "=", membershipId)
        .execute();
    }
    await grantIntendedRoles(trx, inv.organization_id, membershipId, inv.intended_roles, null, now);
    await trx.updateTable("invitations").set({ used_at: now }).where("id", "=", inv.id).execute();
    await recordAudit(trx, {
      organizationId: inv.organization_id,
      actorType: "user",
      actorUserId: userId,
      action: "membership.activated",
      outcome: "success",
      targetType: "membership",
      targetId: membershipId,
      after: { roles: inv.intended_roles.map((r) => r.role) },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
  });
  return { userId };
}

export async function activateWithCode(
  deps: Deps,
  input: { username: string; activationCode: string; newPassword: string },
  meta: { ip: string; requestId: string },
): Promise<{ userId: string }> {
  const now = deps.clock.now();
  const username = input.username.trim().toLowerCase();
  const store = new ThrottleStore(deps.db);
  const key = ThrottleStore.key("activation", username);
  // H1: the attempt is charged atomically before the code is checked.
  if ((await store.reserve(key, "code", (r) => onPairFailure(r, now), now)).blocked) throw RateLimitedError();

  const act = (
    await sql<{
      invitation_id: string;
      organization_id: string;
      user_id: string;
      token_hash: Buffer;
      intended_roles: IntendedRole[];
      expires_at: Date;
    }>`
    select * from auth_username_activation(${username})`.execute(deps.db)
  ).rows[0];
  const given = hashToken(normalizeCode(input.activationCode));
  const match = !!act && act.expires_at.getTime() > now.getTime() && timingSafeEqual(given, act.token_hash);
  if (!match) {
    // Total failures are tracked separately: the code is invalidated only after 20 (FR-018), never earlier.
    const totalKey = ThrottleStore.key("activation-total", username);
    const total = await store.atomic([totalKey], (get, put) => {
      const n = (get(totalKey)?.failureCount ?? 0) + 1;
      put(totalKey, "code", {
        failureCount: n,
        targetHashes: [],
        windowStartedAt: now,
        lockedUntil: null,
        lockLevel: 0,
      });
      return n;
    });
    if (act && total >= MAX_CODE_FAILURES) {
      await withDbContext(deps.db, { organizationId: act.organization_id, userId: null }, (trx) =>
        trx.updateTable("invitations").set({ revoked_at: now }).where("id", "=", act.invitation_id).execute(),
      );
    }
    throw INVALID();
  }
  passwordErrors(input.newPassword, { username });
  const passwordHash = await hashPassword(input.newPassword);

  await withDbContext(deps.db, { organizationId: act.organization_id, userId: act.user_id }, async (trx) => {
    const open = await trx
      .selectFrom("invitations")
      .select("id")
      .where("id", "=", act.invitation_id)
      .where("used_at", "is", null)
      .where("revoked_at", "is", null)
      .forUpdate()
      .executeTakeFirst();
    if (!open) throw INVALID();
    await trx
      .updateTable("users")
      .set({ password_hash: passwordHash, password_changed_at: now })
      .where("id", "=", act.user_id)
      .execute();
    const m = await trx
      .selectFrom("memberships")
      .select("id")
      .where("user_id", "=", act.user_id)
      .executeTakeFirstOrThrow();
    await trx
      .updateTable("memberships")
      .set({ status: "active", activated_at: now })
      .where("id", "=", m.id)
      .execute();
    await grantIntendedRoles(trx, act.organization_id, m.id, act.intended_roles, null, now);
    await trx.updateTable("invitations").set({ used_at: now }).where("id", "=", act.invitation_id).execute();
    await recordAudit(trx, {
      organizationId: act.organization_id,
      actorType: "user",
      actorUserId: act.user_id,
      action: "membership.activated",
      outcome: "success",
      targetType: "membership",
      targetId: m.id,
      reason: "username_activation",
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
  });
  await store.clear(key);
  return { userId: act.user_id };
}
