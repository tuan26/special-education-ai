import { sql } from "kysely";
import { AppError, ForbiddenError, NotFoundError, ValidationError } from "../../../shared/errors.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit } from "../../audit/index.ts";
import type { TenantContext } from "../../authz/index.ts";
import {
  hashToken,
  issueAccountCodes,
  newOneTimeCode,
  normalizeCode,
  queueNotificationEmail,
} from "../../identity/index.ts";
import { enqueueTenantJob } from "../../platform/index.ts";
import { canManageMember, type RoleRef } from "../domain/role-policy.ts";
import { hashToken as tenancyHash, newToken } from "../tokens.ts";
import { INVITATION_TTL_MS } from "./organizations.ts";
import { activeRoles } from "./members.ts";
import { USERNAME_ACTIVATION_TTL_MS, usernameCreationLimit } from "./invitations.ts";
import { assertCan, inTenant, LastOwnerError } from "./tx.ts";
import { generateUsername, USERNAME_ATTEMPTS } from "../domain/username.ts";

/** C2 organization-assisted recovery (T091, FR-013b) and account replacement (T092, FR-013c(b)). */
type Deps = Pick<ServiceDeps, "db" | "clock" | "jobs">;
type Meta = { ip: string; requestId: string };
export const RESET_CODE_TTL_MS = 24 * 3600 * 1000;
const MFA_ROLES = new Set(["owner", "branch_manager"]);
const notEligible = () => ForbiddenError("recovery_not_eligible");

export async function createRecoveryRequest(
  deps: Deps,
  ctx: TenantContext,
  input: {
    memberId: string;
    scope: "password" | "mfa" | "both";
    idDocumentType: string;
    note?: string | null | undefined;
  },
  meta: Meta,
) {
  assertCan(ctx, "recovery.org_assist");
  const now = deps.clock.now();
  const code = newOneTimeCode(3, 4);
  const requestId = newId();
  const out = await inTenant(deps, ctx, async (trx) => {
    const m = await trx
      .selectFrom("memberships")
      .select(["id", "user_id", "status"])
      .where("id", "=", input.memberId)
      .executeTakeFirst();
    if (!m) throw NotFoundError();
    const roles = await activeRoles(trx, m.id);
    if (
      !canManageMember(
        ctx,
        roles.map((r) => ({ role: r.role, branchId: r.branch_id })),
      )
    )
      throw NotFoundError();
    // Eligibility: only this organization, no MFA-mandatory role, not a platform admin, not oneself.
    if (m.user_id === ctx.userId || m.status === "deactivated") throw notEligible();
    if (roles.some((r) => MFA_ROLES.has(r.role))) throw notEligible();
    const orgCount = (
      await sql<{ n: number }>`select recovery_subject_org_count(${m.user_id}::uuid) as n`.execute(trx)
    ).rows[0]!.n;
    const platformAdmin = (
      await sql<{ ok: boolean }>`select auth_is_platform_admin(${m.user_id}::uuid) as ok`.execute(trx)
    ).rows[0]!.ok;
    if (orgCount !== 1 || platformAdmin) throw notEligible();
    await sql`select recovery_record(${requestId}::uuid, ${m.user_id}::uuid, ${input.scope}, ${hashToken(normalizeCode(code))}, ${new Date(now.getTime() + RESET_CODE_TTL_MS)}, ${newId()}::uuid, ${input.idDocumentType.trim()}, ${input.note?.trim() || null})`.execute(
      trx,
    );
    const firstBranch = roles.find((r) => r.branch_id)?.branch_id ?? null;
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: firstBranch,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "recovery.verified",
      outcome: "success",
      targetType: "recovery_request",
      targetId: requestId,
      reason: `${input.scope}; in_person; ${input.idDocumentType.trim()}`,
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
    const notification = newId();
    await sql`select tenancy_notify_member(${notification}::uuid, ${m.user_id}::uuid, 'recovery_requested')`.execute(
      trx,
    );
    return { userId: m.user_id, notification };
  });
  await queueNotificationEmail(deps, out.userId, out.notification);
  return { resetCode: code, expiresAt: new Date(now.getTime() + RESET_CODE_TTL_MS) };
}

/**
 * Replaces a lost account: deactivates the old membership, ends its sessions, issues a NEW account without roles.
 * Roles are re-granted separately after verification; the owner role only by another active owner.
 */
export async function replaceAccount(
  deps: Deps,
  ctx: TenantContext,
  memberId: string,
  input: {
    reason: string;
    newAccount: { email: string } | { displayName: string };
  },
  meta: Meta,
) {
  assertCan(ctx, "member.replace_account");
  const now = deps.clock.now();
  if (!("email" in input.newAccount)) await usernameCreationLimit(deps, ctx.userId, now);
  const replacementId = newId();
  const result = await inTenant(
    deps,
    ctx,
    async (trx) => {
      const old = await trx
        .selectFrom("memberships")
        .select(["id", "user_id", "status"])
        .where("id", "=", memberId)
        .executeTakeFirst();
      if (!old) throw NotFoundError();
      const roles = await activeRoles(trx, old.id);
      const refs: RoleRef[] = roles.map((r) => ({ role: r.role, branchId: r.branch_id }));
      if (!canManageMember(ctx, refs)) throw NotFoundError();
      if (old.user_id === ctx.userId)
        throw ValidationError([
          { path: "member", message: "Không thể tự thay thế tài khoản của chính mình" },
        ]);
      if (roles.some((r) => r.role === "owner")) {
        const others = await trx
          .selectFrom("role_assignments as ra")
          .innerJoin("memberships as m", "m.id", "ra.membership_id")
          .select("ra.id")
          .where("ra.role", "=", "owner")
          .where("ra.revoked_at", "is", null)
          .where("m.status", "=", "active")
          .where("m.id", "!=", old.id)
          .executeTakeFirst();
        if (!others) throw LastOwnerError();
      }
      if (old.status !== "deactivated") {
        await trx
          .updateTable("memberships")
          .set({
            status: "deactivated",
            deactivated_at: now,
            deactivated_by: ctx.userId,
            deactivation_reason: `replaced: ${input.reason}`,
          })
          .where("id", "=", old.id)
          .execute();
      }
      await sql`select tenancy_revoke_member_sessions(${old.user_id}::uuid, 'device_lost')`.execute(trx);

      let newMembershipId: string | null = null;
      let invitationId: string | null = null;
      let username: string | null = null;
      let activationCode: string | null = null;
      let recoveryCodes: string[] | null = null;
      if ("email" in input.newAccount) {
        const email = input.newAccount.email.trim().toLowerCase();
        invitationId = newId();
        await trx
          .updateTable("invitations")
          .set({ revoked_at: now })
          .where("email", "=", email)
          .where("used_at", "is", null)
          .where("revoked_at", "is", null)
          .execute();
        await trx
          .insertInto("invitations")
          .values({
            id: invitationId,
            organization_id: ctx.organizationId,
            kind: "email_invite",
            email,
            user_id: null,
            intended_roles: "[]",
            token_hash: tenancyHash(newToken()),
            expires_at: new Date(now.getTime() + INVITATION_TTL_MS),
            used_at: null,
            revoked_at: null,
            created_by: ctx.userId,
            created_at: now,
          })
          .execute();
      } else {
        const userId = newId();
        newMembershipId = newId();
        activationCode = newOneTimeCode();
        // Generated username (CHK007); a collision with any account is retried inside a savepoint.
        for (let attempt = 0; ; attempt++) {
          if (attempt >= USERNAME_ATTEMPTS)
            throw new AppError(409, "conflict", "Chưa tạo được tên đăng nhập, vui lòng thử lại");
          const candidate = generateUsername(refs[0]?.role, attempt);
          await sql`savepoint new_username`.execute(trx);
          try {
            await trx
              .insertInto("users")
              .values({
                id: userId,
                email: null,
                username: candidate,
                display_name: input.newAccount.displayName.trim(),
                password_hash: null,
                password_changed_at: null,
                email_verified_at: null,
              })
              .execute();
            await sql`release savepoint new_username`.execute(trx);
            username = candidate;
            break;
          } catch (e) {
            await sql`rollback to savepoint new_username`.execute(trx);
            if ((e as { code?: string }).code !== "23505") throw e;
          }
        }
        await trx
          .insertInto("memberships")
          .values({
            id: newMembershipId,
            organization_id: ctx.organizationId,
            user_id: userId,
            status: "invited",
            invited_by: ctx.userId,
            activated_at: null,
            deactivated_at: null,
            deactivated_by: null,
            deactivation_reason: null,
          })
          .execute();
        await trx
          .insertInto("invitations")
          .values({
            id: newId(),
            organization_id: ctx.organizationId,
            kind: "username_activation",
            email: null,
            user_id: userId,
            intended_roles: "[]",
            token_hash: hashToken(normalizeCode(activationCode)),
            expires_at: new Date(now.getTime() + USERNAME_ACTIVATION_TTL_MS),
            used_at: null,
            revoked_at: null,
            created_by: ctx.userId,
            created_at: now,
          })
          .execute();
        recoveryCodes = await issueAccountCodes(trx, userId, now, ctx.userId);
      }
      await trx
        .insertInto("account_replacements")
        .values({
          id: replacementId,
          organization_id: ctx.organizationId,
          old_membership_id: old.id,
          new_membership_id: newMembershipId,
          performed_by: ctx.userId,
          reason: input.reason.trim(),
        })
        .execute();
      await recordAudit(trx, {
        organizationId: ctx.organizationId,
        branchId: roles.find((r) => r.branch_id)?.branch_id ?? null,
        actorType: "user",
        actorUserId: ctx.userId,
        action: "member.account_replaced",
        outcome: "success",
        targetType: "membership",
        targetId: old.id,
        reason: input.reason.trim(),
        before: { status: old.status, roles: roles.map((r) => r.role) },
        after: { status: "deactivated" },
        ipAddress: meta.ip,
        requestId: meta.requestId,
      });
      return { invitationId, newMembershipId, username, activationCode, recoveryCodes };
    },
    { serializable: true },
  );
  if (result.invitationId)
    await enqueueTenantJob(
      deps.jobs.queue,
      deps.jobs.ring,
      ctx,
      "invitation.deliver",
      { invitationId: result.invitationId },
      { idempotencyKey: `inv:${result.invitationId}` },
    );
  return {
    replacementId,
    ...result,
    expiresAt: result.activationCode ? new Date(now.getTime() + USERNAME_ACTIVATION_TTL_MS) : null,
  };
}

export type { AppError };
void tenancyHash;
