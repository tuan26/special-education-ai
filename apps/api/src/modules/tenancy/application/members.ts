import type { OrgRole } from "@sea/contracts";
import { type Transaction, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import { NotFoundError, ValidationError } from "../../../shared/errors.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit } from "../../audit/index.ts";
import { branchFilter, type TenantContext } from "../../authz/index.ts";
import { queueNotificationEmail } from "../../identity/index.ts";
import { canAssign, canManageMember, type RoleRef } from "../domain/role-policy.ts";
import { assertCan, inTenant, LastOwnerError } from "./tx.ts";

/** Members, roles, deactivation (T058, T073, FR-007, FR-010, FR-010a, FR-015, FR-020). */
type Deps = Pick<ServiceDeps, "db" | "clock" | "jobs">;
type Meta = { ip: string; requestId: string };

interface MemberRow {
  id: string;
  user_id: string;
  status: string;
  activated_at: Date | null;
  display_name: string;
  email: string | null;
  username: string | null;
}

export async function activeRoles(trx: Transaction<DB>, membershipId: string) {
  return trx
    .selectFrom("role_assignments as ra")
    .leftJoin("branches as b", "b.id", "ra.branch_id")
    .select(["ra.id", "ra.role", "ra.branch_id", "b.name as branch_name", "ra.granted_at"])
    .where("ra.membership_id", "=", membershipId)
    .where("ra.revoked_at", "is", null)
    .orderBy("ra.granted_at")
    .execute();
}

const toRefs = (rows: { role: OrgRole; branch_id: string | null }[]): RoleRef[] =>
  rows.map((r) => ({ role: r.role, branchId: r.branch_id }));

/** Visible to the actor: any role in a branch of their scope (or everything for org scope). */
function visible(ctx: TenantContext, roles: RoleRef[]): boolean {
  const only = branchFilter(ctx, "member.read");
  if (!only) return true;
  return roles.some((r) => r.branchId !== null && only.includes(r.branchId));
}

async function loadMember(trx: Transaction<DB>, ctx: TenantContext, id: string) {
  const m = (await trx
    .selectFrom("memberships as m")
    .innerJoin("users as u", "u.id", "m.user_id")
    .select(["m.id", "m.user_id", "m.status", "m.activated_at", "u.display_name", "u.email", "u.username"])
    .where("m.id", "=", id)
    .executeTakeFirst()) as MemberRow | undefined;
  if (!m) throw NotFoundError();
  const roles = await activeRoles(trx, m.id);
  if (!visible(ctx, toRefs(roles))) throw NotFoundError();
  return { m, roles };
}

function view(
  m: MemberRow,
  roles: Awaited<ReturnType<typeof activeRoles>>,
  pending?: { expiresAt: Date } | null,
) {
  return {
    id: m.id,
    userId: m.user_id,
    displayName: m.display_name,
    email: m.email,
    username: m.username,
    status: m.status,
    activatedAt: m.activated_at,
    roles: roles.map((r) => ({
      assignmentId: r.id,
      role: r.role,
      branchId: r.branch_id,
      branchName: r.branch_name,
    })),
    pendingActivation: pending ?? null,
  };
}

export async function listMembers(
  deps: Deps,
  ctx: TenantContext,
  q: {
    branchId?: string | undefined;
    role?: OrgRole | undefined;
    status?: string | undefined;
    q?: string | undefined;
    cursor?: string | undefined;
    limit: number;
  },
) {
  assertCan(ctx, "member.read");
  const only = branchFilter(ctx, "member.read");
  return inTenant(deps, ctx, async (trx) => {
    let query = trx
      .selectFrom("memberships as m")
      .innerJoin("users as u", "u.id", "m.user_id")
      .select(["m.id", "m.user_id", "m.status", "m.activated_at", "u.display_name", "u.email", "u.username"])
      .orderBy("m.id", "desc")
      .limit(q.limit + 1);
    if (q.status) query = query.where("m.status", "=", q.status as "active");
    if (q.cursor) query = query.where("m.id", "<", q.cursor);
    if (q.q) {
      const like = `%${q.q
        .trim()
        .toLowerCase()
        .replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
      query = query.where((eb) =>
        eb.or([
          eb(sql`lower(u.display_name)`, "like", like),
          eb(sql`coalesce(u.email, '')`, "like", like),
          eb(sql`coalesce(u.username, '')`, "like", like),
        ]),
      );
    }
    const scoped = (only ?? []).concat(q.branchId ? [q.branchId] : []);
    if (only || q.branchId || q.role) {
      query = query.where((eb) =>
        eb.exists(
          eb
            .selectFrom("role_assignments as ra")
            .select("ra.id")
            .whereRef("ra.membership_id", "=", "m.id")
            .where("ra.revoked_at", "is", null)
            .$if(!!only, (qb) =>
              qb.where("ra.branch_id", "in", only!.length ? only! : ["00000000-0000-0000-0000-000000000000"]),
            )
            .$if(!!q.branchId, (qb) => qb.where("ra.branch_id", "=", q.branchId!))
            .$if(!!q.role, (qb) => qb.where("ra.role", "=", q.role!)),
        ),
      );
    }
    void scoped;
    const rows = (await query.execute()) as MemberRow[];
    const page = rows.slice(0, q.limit);
    const items = [];
    for (const m of page) items.push(view(m, await activeRoles(trx, m.id)));
    return { items, nextCursor: rows.length > q.limit ? page[page.length - 1]!.id : null };
  });
}

export async function getMember(deps: Deps, ctx: TenantContext, id: string) {
  assertCan(ctx, "member.read");
  return inTenant(deps, ctx, async (trx) => {
    const { m, roles } = await loadMember(trx, ctx, id);
    const pending =
      m.status === "invited"
        ? await trx
            .selectFrom("invitations")
            .select(["expires_at"])
            .where("user_id", "=", m.user_id)
            .where("used_at", "is", null)
            .where("revoked_at", "is", null)
            .orderBy("created_at", "desc")
            .executeTakeFirst()
        : undefined;
    return view(m, roles, pending ? { expiresAt: pending.expires_at } : null);
  });
}

async function notifyMember(
  deps: Deps,
  trx: Transaction<DB>,
  userId: string,
  event: string,
): Promise<string> {
  const id = newId();
  await sql`select tenancy_notify_member(${id}::uuid, ${userId}::uuid, ${event})`.execute(trx);
  return id;
}

async function ownerRemainsAfter(
  trx: Transaction<DB>,
  excludeMembershipId: string | null,
  excludeAssignmentId: string | null,
): Promise<boolean> {
  let q = trx
    .selectFrom("role_assignments as ra")
    .innerJoin("memberships as m", "m.id", "ra.membership_id")
    .select("ra.id")
    .where("ra.role", "=", "owner")
    .where("ra.revoked_at", "is", null)
    .where("m.status", "=", "active");
  if (excludeMembershipId) q = q.where("m.id", "!=", excludeMembershipId);
  if (excludeAssignmentId) q = q.where("ra.id", "!=", excludeAssignmentId);
  return !!(await q.executeTakeFirst());
}

export async function grantRole(deps: Deps, ctx: TenantContext, memberId: string, r: RoleRef, meta: Meta) {
  assertCan(ctx, "member.assign_role");
  if (!canAssign(ctx, r))
    throw ValidationError([{ path: "role", message: "Bạn không được gán vai trò hoặc phạm vi này" }]);
  const out = await inTenant(
    deps,
    ctx,
    async (trx) => {
      const { m, roles } = await loadMember(trx, ctx, memberId);
      if (!canManageMember(ctx, toRefs(roles))) throw NotFoundError();
      if (m.status === "deactivated")
        throw ValidationError([{ path: "member", message: "Tài khoản đang bị vô hiệu hóa" }]);
      if (r.branchId) {
        const b = await trx
          .selectFrom("branches")
          .select("status")
          .where("id", "=", r.branchId)
          .executeTakeFirst();
        if (!b || b.status !== "active")
          throw ValidationError([{ path: "branchId", message: "Chi nhánh không còn hoạt động" }]);
      }
      if (roles.some((x) => x.role === r.role && x.branch_id === r.branchId))
        return {
          id: roles.find((x) => x.role === r.role && x.branch_id === r.branchId)!.id,
          notification: null,
        };
      const id = newId();
      await trx
        .insertInto("role_assignments")
        .values({
          id,
          organization_id: ctx.organizationId,
          membership_id: m.id,
          role: r.role,
          branch_id: r.branchId,
          granted_by: ctx.userId,
          granted_at: deps.clock.now(),
          revoked_at: null,
          revoked_by: null,
        })
        .execute();
      await recordAudit(trx, {
        organizationId: ctx.organizationId,
        branchId: r.branchId,
        actorType: "user",
        actorUserId: ctx.userId,
        action: "role.granted",
        outcome: "success",
        targetType: "role_assignment",
        targetId: id,
        after: { role: r.role, branchId: r.branchId },
        ipAddress: meta.ip,
        requestId: meta.requestId,
      });
      return {
        id,
        notification:
          m.status === "active"
            ? { userId: m.user_id, id: await notifyMember(deps, trx, m.user_id, "role_changed") }
            : null,
      };
    },
    { serializable: true },
  );
  if (out.notification) await queueNotificationEmail(deps, out.notification.userId, out.notification.id);
  return { assignmentId: out.id };
}

export async function revokeRole(
  deps: Deps,
  ctx: TenantContext,
  memberId: string,
  assignmentId: string,
  reason: string | null,
  meta: Meta,
) {
  assertCan(ctx, "member.assign_role");
  const out = await inTenant(
    deps,
    ctx,
    async (trx) => {
      const { m, roles } = await loadMember(trx, ctx, memberId);
      if (!canManageMember(ctx, toRefs(roles))) throw NotFoundError();
      const target = roles.find((r) => r.id === assignmentId);
      if (!target) throw NotFoundError();
      if (target.role === "owner" && !(await ownerRemainsAfter(trx, null, assignmentId)))
        throw LastOwnerError();
      await trx
        .updateTable("role_assignments")
        .set({ revoked_at: deps.clock.now(), revoked_by: ctx.userId })
        .where("id", "=", assignmentId)
        .execute();
      // Losing a management role ends the person's sessions in this organization at once.
      if (target.role === "owner" || target.role === "branch_manager")
        await sql`select tenancy_revoke_member_sessions(${m.user_id}::uuid, 'role_revoked')`.execute(trx);
      await recordAudit(trx, {
        organizationId: ctx.organizationId,
        branchId: target.branch_id,
        actorType: "user",
        actorUserId: ctx.userId,
        action: "role.revoked",
        outcome: "success",
        targetType: "role_assignment",
        targetId: assignmentId,
        reason,
        before: { role: target.role, branchId: target.branch_id },
        ipAddress: meta.ip,
        requestId: meta.requestId,
      });
      return { userId: m.user_id, notification: await notifyMember(deps, trx, m.user_id, "role_changed") };
    },
    { serializable: true },
  );
  await queueNotificationEmail(deps, out.userId, out.notification);
}

export async function setMemberStatus(
  deps: Deps,
  ctx: TenantContext,
  memberId: string,
  action: "deactivate" | "reactivate",
  reason: string | null,
  meta: Meta,
) {
  assertCan(ctx, "member.deactivate");
  await inTenant(
    deps,
    ctx,
    async (trx) => {
      const { m, roles } = await loadMember(trx, ctx, memberId);
      if (!canManageMember(ctx, toRefs(roles))) throw NotFoundError();
      const now = deps.clock.now();
      if (action === "deactivate") {
        if (m.status === "deactivated") return;
        if (roles.some((r) => r.role === "owner") && !(await ownerRemainsAfter(trx, m.id, null)))
          throw LastOwnerError();
        await trx
          .updateTable("memberships")
          .set({
            status: "deactivated",
            deactivated_at: now,
            deactivated_by: ctx.userId,
            deactivation_reason: reason,
          })
          .where("id", "=", m.id)
          .execute();
        // Sessions working in this organization end immediately (FR-015: within 1 minute).
        await sql`select tenancy_revoke_member_sessions(${m.user_id}::uuid, 'deactivated')`.execute(trx);
        await trx
          .updateTable("invitations")
          .set({ revoked_at: now })
          .where("user_id", "=", m.user_id)
          .where("used_at", "is", null)
          .where("revoked_at", "is", null)
          .execute();
      } else {
        if (m.status !== "deactivated") return;
        await trx
          .updateTable("memberships")
          .set({ status: "active", deactivated_at: null, deactivated_by: null, deactivation_reason: null })
          .where("id", "=", m.id)
          .execute();
      }
      await recordAudit(trx, {
        organizationId: ctx.organizationId,
        actorType: "user",
        actorUserId: ctx.userId,
        action: action === "deactivate" ? "membership.deactivated" : "membership.reactivated",
        outcome: "success",
        targetType: "membership",
        targetId: m.id,
        reason,
        before: { status: m.status },
        after: { status: action === "deactivate" ? "deactivated" : "active" },
        ipAddress: meta.ip,
        requestId: meta.requestId,
      });
    },
    { serializable: true },
  );
}
