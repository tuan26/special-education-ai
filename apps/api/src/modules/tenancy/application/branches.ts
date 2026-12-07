import { sql } from "kysely";
import { AppError, NotFoundError, ValidationError } from "../../../shared/errors.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit } from "../../audit/index.ts";
import { branchFilter, type TenantContext } from "../../authz/index.ts";
import { assertCan, inTenant } from "./tx.ts";

/** Branches (T057, FR-004, FR-005): unique name per organization, optimistic locking, deactivate keeps history. */
type Deps = Pick<ServiceDeps, "db" | "clock">;
type Meta = { ip: string; requestId: string };

const DUP = () => ValidationError([{ path: "name", message: "Trung tâm đã có chi nhánh với tên này" }]);
const isUnique = (e: unknown) => (e as { code?: string }).code === "23505";

export async function listBranches(
  deps: Deps,
  ctx: TenantContext,
  q: { status?: "active" | "inactive" | undefined },
) {
  assertCan(ctx, "branch.read");
  const only = branchFilter(ctx, "branch.read");
  return inTenant(deps, ctx, async (trx) => {
    let query = trx
      .selectFrom("branches")
      .select(["id", "name", "address", "phone", "status", "version", "created_at"])
      .orderBy(sql`lower(name)`);
    if (q.status) query = query.where("status", "=", q.status);
    if (only) query = only.length ? query.where("id", "in", only) : query.where(sql<boolean>`false`);
    const branches = await query.execute();
    const managers = branches.length
      ? await trx
          .selectFrom("role_assignments as ra")
          .innerJoin("memberships as m", "m.id", "ra.membership_id")
          .innerJoin("users as u", "u.id", "m.user_id")
          .select(["ra.branch_id", "u.id as user_id", "u.display_name"])
          .where("ra.role", "=", "branch_manager")
          .where("ra.revoked_at", "is", null)
          .where("m.status", "=", "active")
          .where(
            "ra.branch_id",
            "in",
            branches.map((b) => b.id),
          )
          .execute()
      : [];
    return {
      items: branches.map((b) => ({
        id: b.id,
        name: b.name,
        address: b.address,
        phone: b.phone,
        status: b.status,
        version: b.version,
        createdAt: b.created_at,
        managers: managers
          .filter((m) => m.branch_id === b.id)
          .map((m) => ({ userId: m.user_id, displayName: m.display_name })),
      })),
    };
  });
}

export async function createBranch(
  deps: Deps,
  ctx: TenantContext,
  input: { name: string; address?: string | null | undefined; phone?: string | null | undefined },
  meta: Meta,
) {
  assertCan(ctx, "branch.create");
  const id = newId();
  try {
    await inTenant(deps, ctx, async (trx) => {
      await trx
        .insertInto("branches")
        .values({
          id,
          organization_id: ctx.organizationId,
          name: input.name.trim(),
          address: input.address?.trim() || null,
          phone: input.phone?.trim() || null,
        })
        .execute();
      await recordAudit(trx, {
        organizationId: ctx.organizationId,
        branchId: id,
        actorType: "user",
        actorUserId: ctx.userId,
        action: "branch.created",
        outcome: "success",
        targetType: "branch",
        targetId: id,
        after: { name: input.name.trim(), address: input.address ?? null, phone: input.phone ?? null },
        ipAddress: meta.ip,
        requestId: meta.requestId,
      });
    });
  } catch (e) {
    if (isUnique(e)) throw DUP();
    throw e;
  }
  return { id };
}

export async function updateBranch(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  input: {
    name?: string | undefined;
    address?: string | null | undefined;
    phone?: string | null | undefined;
    version: number;
  },
  meta: Meta,
) {
  assertCan(ctx, "branch.read", { branchId: id });
  try {
    return await inTenant(deps, ctx, async (trx) => {
      const b = await trx
        .selectFrom("branches")
        .selectAll()
        .where("id", "=", id)
        .forUpdate()
        .executeTakeFirst();
      if (!b) throw NotFoundError();
      assertCan(ctx, "branch.update", { branchId: id });
      if (b.version !== input.version)
        throw new AppError(409, "conflict", "Chi nhánh vừa được người khác sửa");
      const next = {
        name: input.name?.trim() ?? b.name,
        address: input.address === undefined ? b.address : input.address?.trim() || null,
        phone: input.phone === undefined ? b.phone : input.phone?.trim() || null,
      };
      await trx
        .updateTable("branches")
        .set({ ...next, version: b.version + 1 })
        .where("id", "=", id)
        .execute();
      await recordAudit(trx, {
        organizationId: ctx.organizationId,
        branchId: id,
        actorType: "user",
        actorUserId: ctx.userId,
        action: "branch.updated",
        outcome: "success",
        targetType: "branch",
        targetId: id,
        before: { name: b.name, address: b.address, phone: b.phone },
        after: next,
        ipAddress: meta.ip,
        requestId: meta.requestId,
      });
      return { id, ...next, status: b.status, version: b.version + 1 };
    });
  } catch (e) {
    if (isUnique(e)) throw DUP();
    throw e;
  }
}

export async function setBranchStatus(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  status: "active" | "inactive",
  reason: string | null,
  meta: Meta,
) {
  assertCan(ctx, "branch.read", { branchId: id });
  return inTenant(deps, ctx, async (trx) => {
    const b = await trx
      .selectFrom("branches")
      .select(["status", "version"])
      .where("id", "=", id)
      .forUpdate()
      .executeTakeFirst();
    if (!b) throw NotFoundError();
    assertCan(ctx, "branch.set_status", { branchId: id });
    if (b.status === status) return { id, status, version: b.version };
    await trx
      .updateTable("branches")
      .set({ status, version: b.version + 1 })
      .where("id", "=", id)
      .execute();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: id,
      actorType: "user",
      actorUserId: ctx.userId,
      action: status === "inactive" ? "branch.deactivated" : "branch.activated",
      outcome: "success",
      targetType: "branch",
      targetId: id,
      reason,
      before: { status: b.status },
      after: { status },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
    return { id, status, version: b.version + 1 };
  });
}

/**
 * GET /branches?purpose=transfer_target (002 US10, founder D-36): whoever may create a branch transfer request gets
 * the ACTIVE branches of the organization — even outside their own scope — as `{ id, name }` only, to choose the
 * destination. No status, address, phone, managers, counts. (`code`: branches have no code column — open question.)
 */
export async function listTransferTargetBranches(deps: Deps, ctx: TenantContext) {
  assertCan(ctx, "transfer.request");
  return inTenant(deps, ctx, async (trx) => {
    const rows = await trx
      .selectFrom("branches")
      .select(["id", "name"])
      .where("status", "=", "active")
      .orderBy(sql`lower(name)`)
      .execute();
    return rows.map((r) => ({ id: r.id, name: r.name }));
  });
}
