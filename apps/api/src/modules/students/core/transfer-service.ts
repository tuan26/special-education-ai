import { type Transaction, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { AppError, NotFoundError, ValidationError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit } from "../../audit/index.ts";
import { can, type TenantContext } from "../../authz/index.ts";
import { notifyUser } from "../../platform/index.ts";
import { assertStudentLevel } from "../access/assert.ts";
import { assertCan, ConflictError, InvalidTransitionError, inStudentTx, isoDate, todayOf } from "./tx.ts";

/**
 * Branch transfers (US10, T147; FR-078 → FR-080; data-model `branch_transfers`; founder D-36).
 *
 * - The source branch manager requests (destination active, effective date, reason code); the destination branch
 *   manager or the owner accepts / rejects; a pending request expires after 14 days (`expires_at`, daily platform job
 *   `students.transfers_daily` → `students_platform_transfers_daily()`). The owner, or a manager of BOTH branches,
 *   transfers directly (accepted at once).
 * - Applying (FR-079) is done in the database by `students_transfer_apply_internal` (migration 0026): open enrollment
 *   closed + new one at the destination, assignments ended except the kept ones, `students.current_branch_id`
 *   moved, timeline event. An accepted transfer due today or earlier is applied in the same request through
 *   `students_apply_transfer` (the decider); a future one by the daily job. Everything else stays with the child
 *   (records, guardians — verified relationships unchanged — consents, documents, timeline).
 * - FR-079 reminder: linked parent accounts without a parent role at the destination → in-app notification to the
 *   decider (fixed text, no child data) + `parentRoleReminder` in the response.
 * Audit: IDs, statuses, branch IDs and reason codes only (the free-text note is never audited).
 */
type Deps = Pick<ServiceDeps, "db" | "clock">;
type Meta = { ip: string; requestId: string };

export interface CreateTransferInput {
  toBranchId: string;
  effectiveOn: string;
  reasonCode: string;
  reasonNote?: string | undefined;
  keepAssignmentIds?: string[] | undefined;
}

type TransferRow = {
  id: string;
  student_id: string;
  from_branch_id: string;
  to_branch_id: string;
  effective_on: string;
  reason_code: string;
  reason_note: string | null;
  status: string;
  requested_by: string;
  decided_by: string | null;
  decided_at: Date | null;
  kept_assignment_ids: string[];
  expires_at: Date;
  created_at: Date;
};

const audit = (
  ctx: TenantContext,
  meta: Meta,
  action: string,
  t: { id: string; student_id: string; from_branch_id: string; to_branch_id: string },
  after: Record<string, unknown>,
  reason?: string,
) => ({
  organizationId: ctx.organizationId,
  branchId: t.from_branch_id,
  actorType: "user" as const,
  actorUserId: ctx.userId,
  action,
  targetType: "student",
  targetId: t.student_id,
  outcome: "success" as const,
  after: { transferId: t.id, fromBranchId: t.from_branch_id, toBranchId: t.to_branch_id, ...after },
  reason: reason ?? null,
  ipAddress: meta.ip,
  requestId: meta.requestId,
});

/** Org-wide role, or branch scopes covering the branch. */
const covers = (ctx: TenantContext, branchId: string) =>
  ctx.scopes.some((s) => s.kind === "org" || (s.kind === "branch" && s.branchId === branchId));

/** FR-078: the owner, or a branch manager of both branches, transfers directly. */
const mayTransferDirectly = (ctx: TenantContext, from: string, to: string) =>
  ctx.activeRole === "owner" || (ctx.activeRole === "branch_manager" && covers(ctx, from) && covers(ctx, to));

const mayDecide = (ctx: TenantContext, toBranchId: string) =>
  can(ctx, "transfer.decide", { branchId: toBranchId }).allowed;

async function assertActiveDestination(trx: Transaction<DB>, branchId: string): Promise<void> {
  const b = await trx.selectFrom("branches").select("status").where("id", "=", branchId).executeTakeFirst();
  if (!b) throw ValidationError([{ path: "toBranchId", message: "Không tìm thấy chi nhánh đích" }]);
  if (b.status !== "active")
    throw new AppError(409, "conflict", "Chi nhánh đích đã ngừng hoạt động; chọn chi nhánh khác");
}

/**
 * Kept assignments (FR-079): active assignments of THIS child whose member holds the matching role (teacher /
 * specialist) covering the destination branch now.
 */
async function validateKept(
  trx: Transaction<DB>,
  studentId: string,
  toBranchId: string,
  ids: readonly string[],
): Promise<string[]> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return [];
  const ok = await trx
    .selectFrom("student_assignments as a")
    .select("a.id")
    .where("a.id", "in", unique)
    .where("a.student_id", "=", studentId)
    .where("a.ends_on", "is", null)
    .where(({ exists, selectFrom }) =>
      exists(
        selectFrom("role_assignments as ra")
          .select("ra.id")
          .whereRef("ra.membership_id", "=", "a.membership_id")
          .where("ra.revoked_at", "is", null)
          .where(
            sql<boolean>`ra.role = case when a.care_role in ('lead_teacher', 'teacher') then 'teacher'
            else 'specialist' end`,
          )
          .where((eb) => eb.or([eb("ra.branch_id", "is", null), eb("ra.branch_id", "=", toBranchId)])),
      ),
    )
    .execute();
  if (ok.length !== unique.length)
    throw ValidationError([
      {
        path: "keepAssignmentIds",
        message: "Chỉ giữ được người đang được phân công và có vai trò ở chi nhánh đích",
      },
    ]);
  return unique;
}

/** Destination managers + owners to notify about a pending request (IDs only). */
async function deciders(trx: Transaction<DB>, toBranchId: string): Promise<string[]> {
  const rows = await trx
    .selectFrom("role_assignments as ra")
    .innerJoin("memberships as m", "m.id", "ra.membership_id")
    .select("m.user_id")
    .where("m.status", "=", "active")
    .where("ra.revoked_at", "is", null)
    .where((eb) =>
      eb.or([
        eb("ra.role", "=", "owner"),
        eb.and([eb("ra.role", "=", "branch_manager"), eb("ra.branch_id", "=", toBranchId)]),
      ]),
    )
    .execute();
  return [...new Set(rows.map((r) => r.user_id))];
}

/** Applies an accepted transfer due today or earlier (decider in the API). Returns the reminder count or null. */
async function applyIfDue(
  trx: Transaction<DB>,
  ctx: TenantContext,
  meta: Meta,
  t: TransferRow,
  today: string,
): Promise<number | null> {
  if (t.effective_on > today) return null;
  const { rows } = await sql<{ n: number }>`select students_apply_transfer(${t.id}::uuid) as n`.execute(trx);
  const n = Number(rows[0]?.n ?? -1);
  if (n < 0) throw ConflictError("Không áp dụng được đề nghị chuyển này");
  await recordAudit(trx, audit(ctx, meta, "transfer.applied", t, { status: "applied", count: n }));
  if (n > 0)
    await notifyUser(trx, ctx, {
      userId: ctx.userId,
      kind: "transfer.parent_role_needed",
      refType: "branch_transfer",
      refId: t.id,
    });
  return n;
}

async function loadTransfer(trx: Transaction<DB>, id: string): Promise<TransferRow> {
  const t = await trx
    .selectFrom("branch_transfers")
    .select([
      "id",
      "student_id",
      "from_branch_id",
      "to_branch_id",
      sql<string>`effective_on::text`.as("effective_on"),
      "reason_code",
      "reason_note",
      "status",
      "requested_by",
      "decided_by",
      "decided_at",
      "kept_assignment_ids",
      "expires_at",
      "created_at",
    ])
    .where("id", "=", id)
    .forUpdate()
    .executeTakeFirst();
  if (!t) throw NotFoundError();
  return t;
}

export async function createTransfer(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
  input: CreateTransferInput,
  meta: Meta,
) {
  assertCan(ctx, "transfer.request");
  await assertStudentLevel(deps.db, ctx, studentId, "S1");
  const now = deps.clock.now();
  const today = todayOf(now);
  const id = newId();
  let reminder: number | null = null;
  await inStudentTx(deps, ctx, async (trx) => {
    const s = await trx
      .selectFrom("students")
      .select(["current_branch_id", "enrollment_status"])
      .where("id", "=", studentId)
      .forUpdate()
      .executeTakeFirst();
    if (!s) throw NotFoundError();
    // B (source): the requester's role covers the child's current branch.
    assertCan(ctx, "transfer.request", { branchId: s.current_branch_id });
    if (s.enrollment_status === "merged" || s.enrollment_status === "withdrawn")
      throw InvalidTransitionError("Hồ sơ đã nghỉ hoặc đã gộp không chuyển chi nhánh được");
    if (input.toBranchId === s.current_branch_id)
      throw ValidationError([{ path: "toBranchId", message: "Chi nhánh đích trùng chi nhánh hiện tại" }]);
    await assertActiveDestination(trx, input.toBranchId);
    const pending = await trx
      .selectFrom("branch_transfers")
      .select("id")
      .where("student_id", "=", studentId)
      .where("status", "in", ["pending", "accepted"])
      .executeTakeFirst();
    if (pending) throw ConflictError("Trẻ đang có đề nghị chuyển chi nhánh chưa hoàn tất");
    const kept = await validateKept(trx, studentId, input.toBranchId, input.keepAssignmentIds ?? []);
    const direct = mayTransferDirectly(ctx, s.current_branch_id, input.toBranchId);
    await trx
      .insertInto("branch_transfers")
      .values({
        id,
        organization_id: ctx.organizationId,
        student_id: studentId,
        from_branch_id: s.current_branch_id,
        to_branch_id: input.toBranchId,
        effective_on: input.effectiveOn,
        reason_code: input.reasonCode,
        reason_note: input.reasonNote ?? null,
        status: direct ? "accepted" : "pending",
        requested_by: ctx.userId,
        decided_by: direct ? ctx.userId : null,
        decided_at: direct ? now : null,
        kept_assignment_ids: kept,
        // expires_at: column default now() + 14 days — database clock, like the daily expiry job (FR-086a).
      })
      .execute();
    const t = await loadTransfer(trx, id);
    await recordAudit(trx, audit(ctx, meta, "transfer.requested", t, { status: t.status }, input.reasonCode));
    if (direct) {
      await recordAudit(
        trx,
        audit(ctx, meta, "transfer.accepted", t, { status: "accepted", decision: "direct" }),
      );
      reminder = await applyIfDue(trx, ctx, meta, t, today);
    } else {
      for (const userId of await deciders(trx, input.toBranchId))
        if (userId !== ctx.userId)
          await notifyUser(trx, ctx, {
            userId,
            kind: "transfer.pending",
            refType: "branch_transfer",
            refId: id,
          });
    }
  });
  return getTransfer(deps, ctx, id, reminder);
}

export async function decideTransfer(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  decision: "accept" | "reject",
  body: () => { keepAssignmentIds?: string[] | undefined },
  meta: Meta,
) {
  assertCan(ctx, "transfer.decide");
  const now = deps.clock.now();
  let reminder: number | null = null;
  let expired = false;
  await inStudentTx(deps, ctx, async (trx) => {
    const t = await loadTransfer(trx, id);
    if (!mayDecide(ctx, t.to_branch_id)) throw NotFoundError();
    const input = body();
    if (t.status !== "pending") throw ConflictError("Đề nghị này đã được xử lý");
    // Expiry by the database clock (same source as the daily job students_platform_transfers_daily, FR-086a).
    const expiredNow = await trx
      .selectFrom("branch_transfers")
      .select(sql<boolean>`expires_at <= now()`.as("expired"))
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    if (expiredNow.expired) {
      // Recorded (committed) before answering 409, so the request does not stay "pending".
      await trx.updateTable("branch_transfers").set({ status: "expired" }).where("id", "=", id).execute();
      await recordAudit(trx, audit(ctx, meta, "transfer.expired", t, { status: "expired" }));
      expired = true;
      return;
    }
    if (decision === "reject") {
      await trx
        .updateTable("branch_transfers")
        .set({ status: "rejected", decided_by: ctx.userId, decided_at: now })
        .where("id", "=", id)
        .execute();
      await recordAudit(trx, audit(ctx, meta, "transfer.rejected", t, { status: "rejected" }));
    } else {
      await assertActiveDestination(trx, t.to_branch_id);
      const kept =
        input.keepAssignmentIds !== undefined
          ? await validateKept(trx, t.student_id, t.to_branch_id, input.keepAssignmentIds)
          : t.kept_assignment_ids;
      await trx
        .updateTable("branch_transfers")
        .set({ status: "accepted", decided_by: ctx.userId, decided_at: now, kept_assignment_ids: kept })
        .where("id", "=", id)
        .execute();
      await recordAudit(trx, audit(ctx, meta, "transfer.accepted", t, { status: "accepted" }));
      reminder = await applyIfDue(trx, ctx, meta, { ...t, status: "accepted" }, todayOf(now));
    }
    if (t.requested_by !== ctx.userId)
      await notifyUser(trx, ctx, {
        userId: t.requested_by,
        kind: "transfer.decided",
        refType: "branch_transfer",
        refId: id,
      });
  });
  if (expired) throw ConflictError("Đề nghị đã hết hạn sau 14 ngày");
  return getTransfer(deps, ctx, id, reminder);
}

export async function cancelTransfer(deps: Deps, ctx: TenantContext, id: string, meta: Meta) {
  assertCan(ctx, "transfer.request");
  await inStudentTx(deps, ctx, async (trx) => {
    const t = await loadTransfer(trx, id);
    if (t.requested_by !== ctx.userId && ctx.activeRole !== "owner") throw NotFoundError();
    if (t.status !== "pending" && t.status !== "accepted") throw ConflictError("Đề nghị này đã được xử lý");
    await trx
      .updateTable("branch_transfers")
      .set({ status: "cancelled", decided_by: ctx.userId, decided_at: deps.clock.now() })
      .where("id", "=", id)
      .execute();
    await recordAudit(trx, audit(ctx, meta, "transfer.cancelled", t, { status: "cancelled" }));
  });
  return getTransfer(deps, ctx, id, null);
}

// ---------------------------------------------------------------------------------------------------------------
// Read

function baseQuery(trx: Transaction<DB>) {
  return (
    trx
      .selectFrom("branch_transfers as t")
      .innerJoin("branches as fb", "fb.id", "t.from_branch_id")
      .innerJoin("branches as tb", "tb.id", "t.to_branch_id")
      // RLS: the child's S0 row is visible only within the caller's scope (a destination manager may not see it).
      .leftJoin("students as s", "s.id", "t.student_id")
      .leftJoin("users as ru", "ru.id", "t.requested_by")
      .leftJoin("users as du", "du.id", "t.decided_by")
      .select([
        "t.id",
        "t.student_id",
        "s.student_code",
        "s.full_name",
        "s.is_synthetic",
        "t.from_branch_id",
        "fb.name as from_branch_name",
        "t.to_branch_id",
        "tb.name as to_branch_name",
        sql<string>`t.effective_on::text`.as("effective_on"),
        "t.reason_code",
        "t.reason_note",
        "t.status",
        "t.requested_by",
        "ru.display_name as requested_by_name",
        "du.display_name as decided_by_name",
        "t.decided_at",
        "t.expires_at",
        sql<boolean>`t.expires_at > now()`.as("open_now"),
        "t.created_at",
        "t.kept_assignment_ids",
      ])
  );
}

type ViewRow = Awaited<ReturnType<ReturnType<typeof baseQuery>["executeTakeFirstOrThrow"]>>;

function toView(ctx: TenantContext, r: ViewRow, reminder: number | null) {
  const open = r.status === "pending" && r.open_now;
  return {
    id: r.id,
    studentId: r.student_id,
    ...(r.student_code ? { studentCode: r.student_code } : {}),
    ...(r.full_name ? { studentName: r.full_name, studentIsSynthetic: r.is_synthetic === true } : {}),
    fromBranchId: r.from_branch_id,
    fromBranchName: r.from_branch_name,
    toBranchId: r.to_branch_id,
    toBranchName: r.to_branch_name,
    effectiveOn: isoDate(r.effective_on)!,
    reasonCode: r.reason_code,
    ...(r.reason_note ? { reasonNote: r.reason_note } : {}),
    status: r.status as "pending",
    ...(r.requested_by_name ? { requestedByName: r.requested_by_name } : {}),
    ...(r.decided_by_name ? { decidedByName: r.decided_by_name } : {}),
    ...(r.decided_at ? { decidedAt: r.decided_at.toISOString() } : {}),
    expiresAt: r.expires_at.toISOString(),
    createdAt: r.created_at.toISOString(),
    keptAssignmentIds: r.kept_assignment_ids,
    ...(reminder !== null ? { parentRoleReminder: reminder } : {}),
    canDecide: open && mayDecide(ctx, r.to_branch_id),
    canCancel:
      (r.status === "pending" || r.status === "accepted") &&
      (r.requested_by === ctx.userId || ctx.activeRole === "owner"),
  };
}

async function getTransfer(deps: Deps, ctx: TenantContext, id: string, reminder: number | null) {
  return inStudentTx(deps, ctx, async (trx) => {
    const r = await baseQuery(trx).where("t.id", "=", id).executeTakeFirst();
    if (!r) throw NotFoundError();
    return toView(ctx, r, reminder);
  });
}

/** GET /branch-transfers?status — owner / branch managers: requests from or to their branches (RLS + scope). */
export async function listTransfers(deps: Deps, ctx: TenantContext, q: { status?: string | undefined }) {
  if (!can(ctx, "transfer.request").allowed && !can(ctx, "transfer.decide").allowed) throw NotFoundError();
  return inStudentTx(deps, ctx, async (trx) => {
    let query = baseQuery(trx).orderBy("t.created_at", "desc").limit(200);
    if (q.status) query = query.where("t.status", "=", q.status);
    const rows = await query.execute();
    const now = deps.clock.now();
    return {
      items: rows
        .filter((r) => covers(ctx, r.from_branch_id) || covers(ctx, r.to_branch_id))
        .map((r) => toView(ctx, r, null)),
    };
  });
}

/** FR-080: transfer history on the child's profile (S1). */
export async function listStudentTransfers(deps: Deps, ctx: TenantContext, studentId: string) {
  assertCan(ctx, "student.read_admin");
  await assertStudentLevel(deps.db, ctx, studentId, "S1");
  return inStudentTx(deps, ctx, async (trx) => {
    const rows = await baseQuery(trx)
      .where("t.student_id", "=", studentId)
      .orderBy("t.created_at", "desc")
      .execute();
    const now = deps.clock.now();
    return { items: rows.map((r) => toView(ctx, r, null)) };
  });
}
