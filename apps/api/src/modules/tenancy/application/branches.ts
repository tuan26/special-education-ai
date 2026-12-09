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
/** 002 T191 (FR-078a): the branch code is unique per organization, case-insensitively → 409. */
const CODE_TAKEN = () =>
  new AppError(409, "branch_code_taken", "Mã chi nhánh đã được dùng trong trung tâm", [
    { path: "code", message: "Mã chi nhánh đã được dùng trong trung tâm" },
  ]);
const uniqueError = (e: unknown) =>
  (e as { constraint?: string }).constraint === "branches_code_per_org" ? CODE_TAKEN() : DUP();
/** Format of a branch code (FR-078a); the database CHECK is the second layer. */
export const BRANCH_CODE_PATTERN = /^[A-Za-z0-9-]{2,20}$/;

export async function listBranches(
  deps: Deps,
  ctx: TenantContext,
  q: { status?: "active" | "inactive" | undefined; q?: string | undefined },
) {
  assertCan(ctx, "branch.read");
  const only = branchFilter(ctx, "branch.read");
  return inTenant(deps, ctx, async (trx) => {
    let query = trx
      .selectFrom("branches")
      .select(["id", "code", "name", "address", "phone", "status", "version", "created_at"])
      .orderBy(sql`lower(name)`);
    if (q.status) query = query.where("status", "=", q.status);
    // 002 T192 (FR-078a): search by code or name, case-insensitive substring.
    const term = q.q?.trim();
    if (term) {
      const like = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      query = query.where((eb) => eb.or([eb("code", "ilike", like), eb("name", "ilike", like)]));
    }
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
        code: b.code,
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
  input: {
    name: string;
    address?: string | null | undefined;
    phone?: string | null | undefined;
    /** 002 T191: optional; omitted → the database gives the next free `CNnnn`. */
    code?: string | null | undefined;
  },
  meta: Meta,
) {
  assertCan(ctx, "branch.create");
  const id = newId();
  try {
    return await inTenant(deps, ctx, async (trx) => {
      const code = input.code?.trim() || null;
      const row = await trx
        .insertInto("branches")
        .values({
          id,
          organization_id: ctx.organizationId,
          name: input.name.trim(),
          address: input.address?.trim() || null,
          phone: input.phone?.trim() || null,
          ...(code ? { code } : {}),
        })
        .returning("code")
        .executeTakeFirstOrThrow();
      await recordAudit(trx, {
        organizationId: ctx.organizationId,
        branchId: id,
        actorType: "user",
        actorUserId: ctx.userId,
        action: "branch.created",
        outcome: "success",
        targetType: "branch",
        targetId: id,
        after: {
          name: input.name.trim(),
          branchCode: row.code,
          address: input.address ?? null,
          phone: input.phone ?? null,
        },
        ipAddress: meta.ip,
        requestId: meta.requestId,
      });
      return { id, code: row.code };
    });
  } catch (e) {
    if (isUnique(e)) throw uniqueError(e);
    throw e;
  }
}

export async function updateBranch(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  input: {
    name?: string | undefined;
    address?: string | null | undefined;
    phone?: string | null | undefined;
    code?: string | undefined;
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
      // 002 T191: a code change (letter case included) is audited as its own event, old → new.
      const code = input.code?.trim() ?? b.code;
      const codeChanged = code !== b.code;
      await trx
        .updateTable("branches")
        .set({ ...next, ...(codeChanged ? { code } : {}), version: b.version + 1 })
        .where("id", "=", id)
        .execute();
      if (codeChanged)
        await recordAudit(trx, {
          organizationId: ctx.organizationId,
          branchId: id,
          actorType: "user",
          actorUserId: ctx.userId,
          action: "org.branch_code_changed",
          outcome: "success",
          targetType: "branch",
          targetId: id,
          // Branch codes are not personal data (FR-078a): old → new kept in the event. Key `branchCode`: the audit
          // allow-list always drops keys containing "code" (activation/recovery codes).
          before: { branchCode: b.code },
          after: { branchCode: code },
          ipAddress: meta.ip,
          requestId: meta.requestId,
        });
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
      return { id, code, ...next, status: b.status, version: b.version + 1 };
    });
  } catch (e) {
    if (isUnique(e)) throw uniqueError(e);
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
 * destination. No status, address, phone, managers, counts. `code` added by T191 (FR-078a, D-38): code + name.
 */
export async function listTransferTargetBranches(deps: Deps, ctx: TenantContext) {
  assertCan(ctx, "transfer.request");
  return inTenant(deps, ctx, async (trx) => {
    const rows = await trx
      .selectFrom("branches")
      .select(["id", "code", "name"])
      .where("status", "=", "active")
      .orderBy(sql`lower(name)`)
      .execute();
    return rows.map((r) => ({ id: r.id, code: r.code, name: r.name }));
  });
}
