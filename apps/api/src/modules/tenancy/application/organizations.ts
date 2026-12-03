import { sql } from "kysely";
import { AppError, NotFoundError, ValidationError } from "../../../shared/errors.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit } from "../../audit/index.ts";
import { enqueueSystemTenantJob } from "../../platform/index.ts";
import { hashToken, newToken } from "../tokens.ts";

/**
 * Platform administration of organizations (T045, FR-001, FR-025). Runs on the app_platform connection,
 * which can create organizations and the single owner invitation but cannot read any tenant data.
 */
type Deps = Pick<ServiceDeps, "platformDb" | "clock" | "jobs" | "appEnv">;
type Actor = { userId: string; ip: string; requestId: string };
export const INVITATION_TTL_MS = 7 * 24 * 3600 * 1000;

export async function createOrganization(
  deps: Deps,
  actor: Actor,
  input: { name: string; contactEmail?: string | null | undefined; ownerEmail: string },
) {
  const now = deps.clock.now();
  const orgId = newId();
  const invitationId = newId();
  const ownerEmail = input.ownerEmail.trim().toLowerCase();
  await deps.platformDb.transaction().execute(async (trx) => {
    const dup = await trx
      .selectFrom("organizations")
      .select("id")
      .where(sql`lower(name)`, "=", input.name.trim().toLowerCase())
      .executeTakeFirst();
    if (dup) throw ValidationError([{ path: "name", message: "Đã có tổ chức với tên này" }]);
    await trx
      .insertInto("organizations")
      .values({
        id: orgId,
        name: input.name.trim(),
        display_name: input.name.trim(),
        contact_email: input.contactEmail?.trim().toLowerCase() || null,
        status: "active",
        is_synthetic: deps.appEnv !== "production",
      } as never)
      .execute();
    await trx
      .insertInto("invitations")
      .values({
        id: invitationId,
        organization_id: orgId,
        kind: "email_invite",
        email: ownerEmail,
        user_id: null,
        intended_roles: JSON.stringify([{ role: "owner", branchId: null }]),
        token_hash: hashToken(newToken()),
        expires_at: new Date(now.getTime() + INVITATION_TTL_MS),
        used_at: null,
        revoked_at: null,
        created_by: actor.userId,
        created_at: now,
      })
      .execute();
    await recordAudit(trx, {
      organizationId: orgId,
      actorType: "platform_admin",
      actorUserId: actor.userId,
      action: "org.created",
      outcome: "success",
      targetType: "organization",
      targetId: orgId,
      after: { name: input.name.trim() },
      ipAddress: actor.ip,
      requestId: actor.requestId,
    });
    await recordAudit(trx, {
      organizationId: orgId,
      actorType: "platform_admin",
      actorUserId: actor.userId,
      action: "invitation.sent",
      outcome: "success",
      targetType: "invitation",
      targetId: invitationId,
      after: { roles: ["owner"] },
      ipAddress: actor.ip,
      requestId: actor.requestId,
    });
  });
  await enqueueSystemTenantJob(
    deps.jobs.queue,
    deps.jobs.ring,
    "tenancy",
    orgId,
    "invitation.deliver",
    { invitationId },
    { idempotencyKey: `inv:${invitationId}` },
  );
  return { id: orgId };
}

export async function listOrganizations(
  deps: Deps,
  q: { status?: "active" | "suspended" | undefined; cursor?: string | undefined; limit: number },
) {
  let query = deps.platformDb
    .selectFrom("organizations as o")
    .innerJoin("v_org_admin_stats as s", "s.organization_id", "o.id")
    .select([
      "o.id",
      "o.display_name as name",
      "o.status",
      "o.is_synthetic",
      "o.created_at",
      "o.version",
      "s.branch_count",
      "s.member_count",
    ])
    .orderBy("o.id", "desc")
    .limit(q.limit + 1);
  if (q.status) query = query.where("o.status", "=", q.status);
  if (q.cursor) query = query.where("o.id", "<", q.cursor);
  const rows = await query.execute();
  const items = rows.slice(0, q.limit).map((r) => ({
    id: r.id,
    name: r.name,
    status: r.status,
    isSynthetic: r.is_synthetic,
    createdAt: r.created_at,
    version: r.version,
    branchCount: Number(r.branch_count),
    memberCount: Number(r.member_count),
  }));
  return { items, nextCursor: rows.length > q.limit ? items[items.length - 1]!.id : null };
}

export async function setOrganizationStatus(
  deps: Deps,
  actor: Actor,
  id: string,
  input: { status: "active" | "suspended"; reason: string; version: number },
) {
  return deps.platformDb.transaction().execute(async (trx) => {
    const org = await trx
      .selectFrom("organizations")
      .select(["status", "version"])
      .where("id", "=", id)
      .forUpdate()
      .executeTakeFirst();
    if (!org) throw NotFoundError();
    if (org.version !== input.version) throw new AppError(409, "conflict", "Dữ liệu đã thay đổi");
    if (org.status === input.status) return { status: org.status, version: org.version };
    await trx
      .updateTable("organizations")
      .set({ status: input.status, version: org.version + 1 } as never)
      .where("id", "=", id)
      .execute();
    if (input.status === "suspended")
      await sql`select platform_revoke_org_sessions(${id}::uuid)`.execute(trx);
    await recordAudit(trx, {
      organizationId: id,
      actorType: "platform_admin",
      actorUserId: actor.userId,
      action: input.status === "suspended" ? "org.suspended" : "org.reactivated",
      outcome: "success",
      targetType: "organization",
      targetId: id,
      reason: input.reason,
      before: { status: org.status },
      after: { status: input.status },
      ipAddress: actor.ip,
      requestId: actor.requestId,
    });
    return { status: input.status, version: org.version + 1 };
  });
}
