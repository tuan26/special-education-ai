import { type Transaction, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import { AppError, NotFoundError, ValidationError } from "../../../shared/errors.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit } from "../../audit/index.ts";
import { branchFilter, type TenantContext } from "../../authz/index.ts";
import { issueAccountCodes, newOneTimeCode, normalizeCode } from "../../identity/index.ts";
import { enqueueTenantJob } from "../../platform/index.ts";
import { canAssign, type RoleRef, USERNAME_ROLES } from "../domain/role-policy.ts";
import { hashToken, newToken } from "../tokens.ts";
import { INVITATION_TTL_MS } from "./organizations.ts";
import { assertCan, inTenant } from "./tx.ts";

/** Email invitations and username accounts (T046, T059, FR-010, FR-011, R-07). */
type Deps = Pick<ServiceDeps, "db" | "clock" | "jobs">;
type Meta = { ip: string; requestId: string };
export const USERNAME_ACTIVATION_TTL_MS = 72 * 3600 * 1000;

function checkRoles(ctx: TenantContext, roles: RoleRef[], allowed?: readonly string[]) {
  if (roles.length === 0) throw ValidationError([{ path: "roles", message: "Chọn ít nhất một vai trò" }]);
  roles.forEach((r, i) => {
    if ((allowed && !allowed.includes(r.role)) || !canAssign(ctx, r))
      throw ValidationError([{ path: `roles.${i}`, message: "Bạn không được gán vai trò hoặc phạm vi này" }]);
  });
}

async function activeBranches(trx: Transaction<DB>, roles: RoleRef[]) {
  const ids = [...new Set(roles.flatMap((r) => (r.branchId ? [r.branchId] : [])))];
  if (!ids.length) return;
  const rows = await trx
    .selectFrom("branches")
    .select("id")
    .where("id", "in", ids)
    .where("status", "=", "active")
    .execute();
  if (rows.length !== ids.length)
    throw ValidationError([{ path: "roles", message: "Chi nhánh không tồn tại hoặc đã ngừng hoạt động" }]);
}

const firstBranch = (roles: RoleRef[]) => roles.find((r) => r.branchId)?.branchId ?? null;

export async function inviteByEmail(
  deps: Deps,
  ctx: TenantContext,
  input: { email: string; roles: RoleRef[] },
  meta: Meta,
) {
  assertCan(ctx, "member.invite");
  checkRoles(ctx, input.roles);
  const email = input.email.trim().toLowerCase();
  const now = deps.clock.now();
  const id = newId();
  await inTenant(deps, ctx, async (trx) => {
    await activeBranches(trx, input.roles);
    const already = await trx
      .selectFrom("memberships as m")
      .innerJoin("users as u", "u.id", "m.user_id")
      .select("m.id")
      .where("u.email", "=", email)
      .executeTakeFirst();
    if (already)
      throw new AppError(409, "conflict", "Người này đã là thành viên; hãy thêm vai trò trong trang Nhân sự");
    // Only the newest invitation stays valid for an address (data-model §2.7).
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
        id,
        organization_id: ctx.organizationId,
        kind: "email_invite",
        email,
        user_id: null,
        intended_roles: JSON.stringify(input.roles),
        token_hash: hashToken(newToken()),
        expires_at: new Date(now.getTime() + INVITATION_TTL_MS),
        used_at: null,
        revoked_at: null,
        created_by: ctx.userId,
        created_at: now,
      })
      .execute();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: firstBranch(input.roles),
      actorType: "user",
      actorUserId: ctx.userId,
      action: "invitation.sent",
      outcome: "success",
      targetType: "invitation",
      targetId: id,
      after: { roles: input.roles.map((r) => r.role) },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
  });
  await enqueueTenantJob(
    deps.jobs.queue,
    deps.jobs.ring,
    ctx,
    "invitation.deliver",
    { invitationId: id },
    { idempotencyKey: `inv:${id}` },
  );
  return { id, expiresAt: new Date(now.getTime() + INVITATION_TTL_MS) };
}

/** Open (unused, unrevoked) invitations the actor may see. */
export async function listInvitations(deps: Deps, ctx: TenantContext) {
  assertCan(ctx, "member.invite");
  const only = branchFilter(ctx, "member.invite");
  return inTenant(deps, ctx, async (trx) => {
    const rows = await trx
      .selectFrom("invitations as i")
      .leftJoin("users as u", "u.id", "i.user_id")
      .select([
        "i.id",
        "i.kind",
        "i.email",
        "u.username",
        "u.display_name",
        "i.intended_roles",
        "i.expires_at",
        "i.created_at",
      ])
      .where("i.used_at", "is", null)
      .where("i.revoked_at", "is", null)
      .orderBy("i.created_at", "desc")
      .limit(200)
      .execute();
    const now = deps.clock.now().getTime();
    return {
      items: rows
        .map((r) => ({ ...r, roles: r.intended_roles as RoleRef[] }))
        .filter((r) => !only || r.roles.some((x) => x.branchId && only.includes(x.branchId)))
        .map((r) => ({
          id: r.id,
          kind: r.kind,
          email: r.email,
          username: r.username,
          displayName: r.display_name,
          roles: r.roles,
          expiresAt: r.expires_at,
          expired: r.expires_at.getTime() <= now,
          createdAt: r.created_at,
        })),
    };
  });
}

async function loadOpenInvitation(trx: Transaction<DB>, ctx: TenantContext, id: string) {
  const inv = await trx
    .selectFrom("invitations")
    .selectAll()
    .where("id", "=", id)
    .where("used_at", "is", null)
    .where("revoked_at", "is", null)
    .forUpdate()
    .executeTakeFirst();
  if (!inv) throw NotFoundError();
  const roles = inv.intended_roles as RoleRef[];
  if (!roles.every((r) => canAssign(ctx, r))) throw NotFoundError();
  return { inv, roles };
}

/** Resending revokes the old invitation and issues a new one (email: new link by e-mail; username: new code shown once). */
export async function resendInvitation(deps: Deps, ctx: TenantContext, id: string, meta: Meta) {
  assertCan(ctx, "member.invite");
  const now = deps.clock.now();
  const newIdv = newId();
  const result = await inTenant(deps, ctx, async (trx) => {
    const { inv, roles } = await loadOpenInvitation(trx, ctx, id);
    await trx.updateTable("invitations").set({ revoked_at: now }).where("id", "=", inv.id).execute();
    const code = inv.kind === "username_activation" ? newOneTimeCode() : null;
    const ttl = inv.kind === "username_activation" ? USERNAME_ACTIVATION_TTL_MS : INVITATION_TTL_MS;
    await trx
      .insertInto("invitations")
      .values({
        id: newIdv,
        organization_id: ctx.organizationId,
        kind: inv.kind,
        email: inv.email,
        user_id: inv.user_id,
        intended_roles: JSON.stringify(roles),
        token_hash: code ? hashToken(normalizeCode(code)) : hashToken(newToken()),
        expires_at: new Date(now.getTime() + ttl),
        used_at: null,
        revoked_at: null,
        created_by: ctx.userId,
        created_at: now,
      })
      .execute();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: firstBranch(roles),
      actorType: "user",
      actorUserId: ctx.userId,
      action: "invitation.resent",
      outcome: "success",
      targetType: "invitation",
      targetId: newIdv,
      after: { roles: roles.map((r) => r.role) },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
    const username = inv.user_id
      ? ((await trx.selectFrom("users").select("username").where("id", "=", inv.user_id).executeTakeFirst())
          ?.username ?? null)
      : null;
    return { kind: inv.kind, code, username, expiresAt: new Date(now.getTime() + ttl) };
  });
  if (result.kind === "email_invite") {
    await enqueueTenantJob(
      deps.jobs.queue,
      deps.jobs.ring,
      ctx,
      "invitation.deliver",
      { invitationId: newIdv },
      { idempotencyKey: `inv:${newIdv}` },
    );
    return { id: newIdv, expiresAt: result.expiresAt };
  }
  return { id: newIdv, username: result.username, activationCode: result.code, expiresAt: result.expiresAt };
}

export async function revokeInvitation(deps: Deps, ctx: TenantContext, id: string, meta: Meta) {
  assertCan(ctx, "member.invite");
  await inTenant(deps, ctx, async (trx) => {
    const { inv, roles } = await loadOpenInvitation(trx, ctx, id);
    await trx
      .updateTable("invitations")
      .set({ revoked_at: deps.clock.now() })
      .where("id", "=", inv.id)
      .execute();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: firstBranch(roles),
      actorType: "user",
      actorUserId: ctx.userId,
      action: "invitation.revoked",
      outcome: "success",
      targetType: "invitation",
      targetId: inv.id,
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
  });
}

/** Lower-case ASCII username from a Vietnamese display name, e.g. "Nguyễn Thị Lan" → "lan.nguyen". */
export function suggestUsername(displayName: string): string {
  const parts = displayName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const base = parts.length >= 2 ? `${parts[parts.length - 1]}.${parts[0]}` : (parts[0] ?? "nguoidung");
  return base.slice(0, 24).padEnd(4, "0");
}

export async function createUsernameAccount(
  deps: Deps,
  ctx: TenantContext,
  input: { displayName: string; username?: string | undefined; roles: RoleRef[] },
  meta: Meta,
) {
  assertCan(ctx, "member.create_username");
  checkRoles(ctx, input.roles, USERNAME_ROLES);
  const now = deps.clock.now();
  const wanted = input.username?.trim().toLowerCase();
  if (wanted && !/^[a-z0-9._-]{4,32}$/.test(wanted))
    throw ValidationError([
      { path: "username", message: "Tên đăng nhập gồm 4–32 ký tự: chữ thường không dấu, số, dấu chấm, gạch" },
    ]);
  const base = wanted ?? suggestUsername(input.displayName);
  for (let attempt = 0; attempt < 6; attempt++) {
    const username =
      attempt === 0 && wanted
        ? wanted
        : attempt === 0
          ? base
          : `${base}${Math.floor(100 + Math.random() * 900)}`;
    const code = newOneTimeCode();
    const userId = newId();
    const membershipId = newId();
    let recoveryCodes: string[] = [];
    try {
      await inTenant(deps, ctx, async (trx) => {
        await activeBranches(trx, input.roles);
        await trx
          .insertInto("users")
          .values({
            id: userId,
            email: null,
            username,
            display_name: input.displayName.trim(),
            password_hash: null,
            password_changed_at: null,
            email_verified_at: null,
          })
          .execute();
        await trx
          .insertInto("memberships")
          .values({
            id: membershipId,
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
        // Roles exist from the start so the member is visible to managers; an "invited" membership cannot be used
        // (session context and auth_user_roles require an active membership) until the person activates.
        for (const r of input.roles) {
          await trx
            .insertInto("role_assignments")
            .values({
              id: newId(),
              organization_id: ctx.organizationId,
              membership_id: membershipId,
              role: r.role,
              branch_id: r.branchId,
              granted_by: ctx.userId,
              granted_at: now,
              revoked_at: null,
              revoked_by: null,
            })
            .execute();
        }
        await trx
          .insertInto("invitations")
          .values({
            id: newId(),
            organization_id: ctx.organizationId,
            kind: "username_activation",
            email: null,
            user_id: userId,
            intended_roles: JSON.stringify(input.roles),
            token_hash: hashToken(normalizeCode(code)),
            expires_at: new Date(now.getTime() + USERNAME_ACTIVATION_TTL_MS),
            used_at: null,
            revoked_at: null,
            created_by: ctx.userId,
            created_at: now,
          })
          .execute();
        recoveryCodes = await issueAccountCodes(trx, userId, now, ctx.userId);
        await recordAudit(trx, {
          organizationId: ctx.organizationId,
          branchId: firstBranch(input.roles),
          actorType: "user",
          actorUserId: ctx.userId,
          action: "member.username_created",
          outcome: "success",
          targetType: "membership",
          targetId: membershipId,
          after: { roles: input.roles.map((r) => r.role) },
          ipAddress: meta.ip,
          requestId: meta.requestId,
        });
      });
      return {
        memberId: membershipId,
        username,
        activationCode: code,
        // Shown once for the printed activation sheet (FR-013a(b)).
        recoveryCodes,
        expiresAt: new Date(now.getTime() + USERNAME_ACTIVATION_TTL_MS),
      };
    } catch (e) {
      if ((e as { code?: string; constraint?: string }).code === "23505") {
        if (wanted)
          throw ValidationError([
            { path: "username", message: "Tên đăng nhập này đã có người dùng, hãy chọn tên khác" },
          ]);
        continue;
      }
      throw e;
    }
  }
  throw new AppError(409, "conflict", "Chưa tạo được tên đăng nhập, vui lòng nhập tên khác");
}

export type { sql };
