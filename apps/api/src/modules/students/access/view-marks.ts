import type { Transaction } from "kysely";
import type { DB } from "../../../db/types.ts";
import { recordAudit } from "../../audit/index.ts";
import type { TenantContext } from "../../authz/index.ts";

/**
 * Aggregated view logging (T034, FR-075, R2-15): at most one audit event per (user, child, section) per 15 minutes,
 * using a conditional UPSERT on `student_view_marks` (own rows only, RLS) instead of scanning audit_events.
 * Only for S1–S2 sections; S3 views and file downloads are logged every time by their own services.
 */
export const VIEW_MARK_WINDOW_MS = 15 * 60 * 1000;
const SECTION = /^[a-z][a-z_]{1,40}$/;

/** True when a view event must be written now (first view, or the previous logged view is ≥ 15 minutes old). */
export async function claimViewMark(
  trx: Transaction<DB>,
  ctx: Pick<TenantContext, "organizationId" | "userId">,
  studentId: string,
  section: string,
  now: Date,
): Promise<boolean> {
  if (!SECTION.test(section)) throw new Error("invalid view section");
  const row = await trx
    .insertInto("student_view_marks")
    .values({
      user_id: ctx.userId,
      student_id: studentId,
      section,
      organization_id: ctx.organizationId,
      last_logged_at: now,
    })
    .onConflict((oc) =>
      oc
        .columns(["user_id", "student_id", "section"])
        .doUpdateSet({ last_logged_at: now })
        .where("student_view_marks.last_logged_at", "<=", new Date(now.getTime() - VIEW_MARK_WINDOW_MS)),
    )
    .returning("user_id")
    .executeTakeFirst();
  return !!row;
}

/**
 * Records `student.viewed` (section "profile") or `student.section.viewed` once per window, in the caller's transaction
 * — every time for a withdrawn child (FR-007a), with `enrollmentStatus: "withdrawn"` in the snapshot.
 * `branch_id` is the child's branch now (FR-076/FR-077); the only snapshot field is the section name.
 */
export async function recordStudentView(
  trx: Transaction<DB>,
  ctx: Pick<TenantContext, "organizationId" | "userId" | "requestId">,
  input: { studentId: string; section: string; now: Date },
): Promise<boolean> {
  const child = await trx
    .selectFrom("students")
    .select(["current_branch_id", "enrollment_status"])
    .where("id", "=", input.studentId)
    .executeTakeFirst();
  // FR-007a: EVERY view of a withdrawn child's historical record is logged (no 15-minute aggregation); the mark is
  // still claimed so the window restarts if the child is reopened.
  const withdrawn = child?.enrollment_status === "withdrawn";
  const claimed = await claimViewMark(trx, ctx, input.studentId, input.section, input.now);
  if (!claimed && !withdrawn) return false;
  await recordAudit(trx, {
    organizationId: ctx.organizationId,
    branchId: child?.current_branch_id ?? null,
    actorType: "user",
    actorUserId: ctx.userId,
    action: input.section === "profile" ? "student.viewed" : "student.section.viewed",
    targetType: "student",
    targetId: input.studentId,
    outcome: "success",
    after: withdrawn ? { section: input.section, enrollmentStatus: "withdrawn" } : { section: input.section },
    requestId: ctx.requestId,
  });
  return true;
}
