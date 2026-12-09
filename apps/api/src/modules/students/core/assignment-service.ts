import { sql } from "kysely";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { AppError, NotFoundError, ValidationError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit } from "../../audit/index.ts";
import type { TenantContext } from "../../authz/index.ts";
import { assertProcessing } from "../../consent/index.ts";
import { assertStudentLevel } from "../access/assert.ts";
import { appendTimelineEvent } from "../timeline/timeline.ts";
import { assertCan, ConflictError, InvalidTransitionError, inStudentTx } from "./tx.ts";

/**
 * Assignments = source of per-child access (T062, FR-021 → FR-024). Rules: the member must hold, now, the role that
 * matches the care role (teacher ↔ lead_teacher/teacher, specialist ↔ lead_specialist/consulting_specialist) in a
 * scope covering the child's CURRENT branch (else 422 role_required, no privilege escalation, 001/FR-010); one
 * effective lead per kind (409 lead_exists, also a unique index); specialist care roles need consent M1 (FR-017).
 * Ending keeps the row (history); access is lost at the next request (levels are never cached, SC-004).
 */
type Deps = Pick<ServiceDeps, "db" | "clock">;
type Meta = { ip: string; requestId: string };
export type CareRole = "lead_teacher" | "teacher" | "lead_specialist" | "consulting_specialist";

const ROLE_FOR: Record<CareRole, "teacher" | "specialist"> = {
  lead_teacher: "teacher",
  teacher: "teacher",
  lead_specialist: "specialist",
  consulting_specialist: "specialist",
};

export interface AssignmentView {
  id: string;
  membershipId: string;
  displayName: string;
  careRole: CareRole;
  startsOn: string;
  endsOn?: string;
  endReasonCode?: string;
  assignedByName?: string;
}

const RoleRequired = () =>
  new AppError(
    422,
    "role_required",
    "Người này chưa có vai trò phù hợp ở chi nhánh của trẻ; hãy gán vai trò trước",
  );
const LeadExists = () => new AppError(409, "lead_exists", "Trẻ đã có người phụ trách chính cho vai trò này");

export async function listAssignments(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
  opts: { includeEnded: boolean },
): Promise<AssignmentView[]> {
  assertCan(ctx, "student.read_minimal");
  await assertStudentLevel(deps.db, ctx, studentId, "S0");
  // Full history (ended rows, who assigned): owner / branch manager only (US2-6).
  const full = opts.includeEnded && (ctx.activeRole === "owner" || ctx.activeRole === "branch_manager");
  return inStudentTx(deps, ctx, async (trx) => {
    let q = trx
      .selectFrom("student_assignments as a")
      .innerJoin("memberships as m", "m.id", "a.membership_id")
      .innerJoin("users as u", "u.id", "m.user_id")
      .leftJoin("users as by", "by.id", "a.assigned_by")
      .select([
        "a.id",
        "a.membership_id",
        "u.display_name",
        "a.care_role",
        sql<string>`a.starts_on::text`.as("starts_on"),
        sql<string | null>`a.ends_on::text`.as("ends_on"),
        "a.end_reason_code",
        "by.display_name as assigned_by_name",
      ])
      .where("a.student_id", "=", studentId)
      .orderBy("a.starts_on", "desc")
      .orderBy("a.created_at", "desc");
    // Still effective = not ended, or ending today or later (same rule as the access levels).
    if (!full)
      q = q.where((eb) =>
        eb.or([eb("a.ends_on", "is", null), eb("a.ends_on", ">=", sql<string>`current_date`)]),
      );
    const rows = await q.execute();
    return rows.map((r) => ({
      id: r.id,
      membershipId: r.membership_id,
      displayName: r.display_name,
      careRole: r.care_role,
      startsOn: r.starts_on,
      ...(r.ends_on ? { endsOn: r.ends_on } : {}),
      ...(full && r.end_reason_code ? { endReasonCode: r.end_reason_code } : {}),
      ...(full && r.assigned_by_name ? { assignedByName: r.assigned_by_name } : {}),
    }));
  });
}

export async function addAssignment(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
  input: { membershipId: string; careRole: CareRole; startsOn: string; endsOn?: string | undefined },
  meta: Meta,
): Promise<AssignmentView> {
  assertCan(ctx, "assignment.manage");
  await assertStudentLevel(deps.db, ctx, studentId, "S1");
  if (input.endsOn && input.endsOn < input.startsOn)
    throw ValidationError([{ path: "endsOn", message: "Ngày kết thúc trước ngày bắt đầu" }]);
  const pre = await inStudentTx(deps, ctx, async (trx) => {
    const s = await trx
      .selectFrom("students")
      .select(["current_branch_id", "enrollment_status"])
      .where("id", "=", studentId)
      .executeTakeFirst();
    if (!s) throw NotFoundError();
    if (s.enrollment_status === "withdrawn" || s.enrollment_status === "merged")
      throw InvalidTransitionError("Không phân công cho hồ sơ đã nghỉ hoặc đã gộp");
    const holds = await trx
      .selectFrom("memberships as m")
      .innerJoin("role_assignments as ra", "ra.membership_id", "m.id")
      .select("m.id")
      .where("m.id", "=", input.membershipId)
      .where("m.status", "=", "active")
      .where("ra.role", "=", ROLE_FOR[input.careRole])
      .where("ra.revoked_at", "is", null)
      .where((eb) => eb.or([eb("ra.branch_id", "is", null), eb("ra.branch_id", "=", s.current_branch_id)]))
      .executeTakeFirst();
    if (!holds) throw RoleRequired();
    return s;
  });
  if (ROLE_FOR[input.careRole] === "specialist")
    await assertProcessing(deps.db, ctx, studentId, "M1_EDUCATION_RECORD");
  const id = newId();
  await inStudentTx(deps, ctx, async (trx) => {
    if (input.careRole === "lead_teacher" || input.careRole === "lead_specialist") {
      const lead = await trx
        .selectFrom("student_assignments")
        .select("id")
        .where("student_id", "=", studentId)
        .where("care_role", "=", input.careRole)
        .where("ends_on", "is", null)
        .executeTakeFirst();
      if (lead) throw LeadExists();
    }
    try {
      await trx
        .insertInto("student_assignments")
        .values({
          id,
          organization_id: ctx.organizationId,
          student_id: studentId,
          membership_id: input.membershipId,
          care_role: input.careRole,
          starts_on: input.startsOn,
          ends_on: input.endsOn ?? null,
          end_reason_code: input.endsOn ? "manual" : null,
          assigned_by: ctx.userId,
        })
        .execute();
    } catch (err) {
      if ((err as { code?: string }).code === "23505") {
        const c = (err as { constraint?: string }).constraint ?? "";
        throw c.includes("lead")
          ? LeadExists()
          : ConflictError("Người này đã được phân công với vai trò này");
      }
      throw err;
    }
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: pre.current_branch_id,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "student.assignment.started",
      targetType: "student",
      targetId: studentId,
      outcome: "success",
      after: { assignmentId: id, membershipId: input.membershipId, careRole: input.careRole },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
    await appendTimelineEvent(trx, ctx, {
      type: "student.assignment.started",
      studentId,
      occurredOn: input.startsOn,
      source: "SYSTEM",
      refType: "student_assignment",
      refId: id,
      params: { careRole: input.careRole },
    });
  });
  const list = await listAssignments(deps, ctx, studentId, { includeEnded: true });
  return list.find((a) => a.id === id)!;
}

export async function endAssignment(
  deps: Deps,
  ctx: TenantContext,
  assignmentId: string,
  body: () => { endsOn: string; reasonCode: "manual" },
  meta: Meta,
): Promise<{ id: string; endsOn: string }> {
  assertCan(ctx, "assignment.manage");
  // Resolve the child under RLS first (S0 rows only), then check the level like any child route.
  const a = await inStudentTx(deps, ctx, (trx) =>
    trx
      .selectFrom("student_assignments")
      .select(["student_id"])
      .where("id", "=", assignmentId)
      .executeTakeFirst(),
  );
  if (!a) throw NotFoundError();
  await assertStudentLevel(deps.db, ctx, a.student_id, "S1");
  const input = body(); // validated only after the access check (another organization's id → 404 whatever the body)
  await inStudentTx(deps, ctx, async (trx) => {
    const row = await trx
      .selectFrom("student_assignments as a")
      .innerJoin("students as s", "s.id", "a.student_id")
      .select([
        sql<string>`a.starts_on::text`.as("starts_on"),
        "a.ends_on",
        "a.care_role",
        "s.current_branch_id",
      ])
      .where("a.id", "=", assignmentId)
      .forUpdate()
      .executeTakeFirst();
    if (!row) throw NotFoundError();
    if (row.ends_on !== null) throw InvalidTransitionError("Phân công đã kết thúc");
    if (input.endsOn < row.starts_on)
      throw ValidationError([{ path: "endsOn", message: "Ngày kết thúc trước ngày bắt đầu" }]);
    await trx
      .updateTable("student_assignments")
      .set({ ends_on: input.endsOn, end_reason_code: input.reasonCode, ended_by: ctx.userId })
      .where("id", "=", assignmentId)
      .execute();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: row.current_branch_id,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "student.assignment.ended",
      targetType: "student",
      targetId: a.student_id,
      outcome: "success",
      after: { assignmentId, careRole: row.care_role, reason: input.reasonCode },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
    await appendTimelineEvent(trx, ctx, {
      type: "student.assignment.ended",
      studentId: a.student_id,
      occurredOn: input.endsOn,
      source: "SYSTEM",
      refType: "student_assignment",
      refId: assignmentId,
      params: { careRole: row.care_role },
    });
  });
  return { id: assignmentId, endsOn: input.endsOn };
}

/** People of the child's current branch holding the role for `careRole`, with their active assignment count. */
export async function listAssignableMembers(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
  careRole: CareRole,
) {
  assertCan(ctx, "assignment.manage");
  await assertStudentLevel(deps.db, ctx, studentId, "S1");
  const role = ROLE_FOR[careRole];
  return inStudentTx(deps, ctx, async (trx) => {
    const s = await trx
      .selectFrom("students")
      .select("current_branch_id")
      .where("id", "=", studentId)
      .executeTakeFirstOrThrow();
    const rows = await trx
      .selectFrom("memberships as m")
      .innerJoin("users as u", "u.id", "m.user_id")
      .select([
        "m.id",
        "u.display_name",
        sql<number>`(select count(*)::int from student_assignments a where a.membership_id = m.id
          and a.ends_on is null)`.as("active_count"),
      ])
      .where("m.status", "=", "active")
      .where(({ exists, selectFrom }) =>
        exists(
          selectFrom("role_assignments as ra")
            .select("ra.id")
            .whereRef("ra.membership_id", "=", "m.id")
            .where("ra.role", "=", role)
            .where("ra.revoked_at", "is", null)
            .where((eb) =>
              eb.or([eb("ra.branch_id", "is", null), eb("ra.branch_id", "=", s.current_branch_id)]),
            ),
        ),
      )
      .orderBy("u.display_name")
      .execute();
    return rows.map((r) => ({
      membershipId: r.id,
      displayName: r.display_name,
      role,
      activeStudentCount: r.active_count,
    }));
  });
}

/** GET /me/students: children the caller is assigned to now (any care role), with those care roles. */
export async function listMyAssignedStudents(deps: Deps, ctx: TenantContext) {
  return inStudentTx(deps, ctx, async (trx) => {
    const rows = await trx
      .selectFrom("student_assignments as a")
      .innerJoin("memberships as m", "m.id", "a.membership_id")
      .innerJoin("students as s", "s.id", "a.student_id")
      .select([
        "s.id",
        "s.student_code",
        "s.full_name",
        "s.preferred_name",
        sql<string>`s.birth_month::text`.as("birth_month"),
        "s.is_synthetic",
        "s.enrollment_status",
        sql<string[]>`array_agg(a.care_role::text order by a.care_role)`.as("care_roles"),
      ])
      .where("m.user_id", "=", ctx.userId)
      .where("a.ends_on", "is", null)
      .groupBy(["s.id"])
      .orderBy("s.name_search")
      .execute();
    return {
      items: rows.map((r) => ({
        id: r.id,
        studentCode: r.student_code,
        fullName: r.full_name,
        ...(r.preferred_name ? { preferredName: r.preferred_name } : {}),
        birthMonth: r.birth_month,
        status: r.enrollment_status,
        isSynthetic: r.is_synthetic,
        careRoles: r.care_roles as CareRole[],
      })),
    };
  });
}
