import { sql } from "kysely";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { branchFilter, type TenantContext } from "../../authz/index.ts";
import { assertCan, inStudentTx } from "../core/tx.ts";
import { assertStudentLevel } from "./assert.ts";

/**
 * "Lịch sử truy cập" of one child (T144, FR-074 → FR-077, TC-14). Source: audit_events with target = the child (every
 * 002 event about a child is written that way — students/audit.ts). Owner: every event; branch manager: only events
 * whose branch AT THE TIME of the event is in their scope. Denied events are written by people who cannot read the
 * child, so they carry no branch; their branch at the time is derived from the child's enrollment periods (date of the
 * event), which the caller reads with S1 under RLS. The output never carries child content, names or raw snapshots:
 * only actor, time, action, section, outcome, reason code and branch name.
 */
type Deps = Pick<ServiceDeps, "db">;

export interface AccessLogFilter {
  from?: string | undefined;
  to?: string | undefined;
  action?: string | undefined;
  cursor?: string | undefined;
  limit: number;
}

export interface AccessLogItem {
  id: string;
  occurredAt: string;
  actorName: string | null;
  actorType: "user" | "system" | "platform_admin";
  action: string;
  outcome: "success" | "denied" | "failure";
  section?: string;
  reason?: string;
  branchName: string | null;
}

/** Only short codes are shown as a reason (never free text). */
const REASON_CODE = /^[a-z][a-z0-9_.:-]{0,79}$/i;

export async function getStudentAccessLog(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
  f: AccessLogFilter,
): Promise<{ items: AccessLogItem[]; nextCursor: string | null }> {
  assertCan(ctx, "access_log.read");
  await assertStudentLevel(deps.db, ctx, studentId, "S1");
  const only = branchFilter(ctx, "access_log.read");
  return inStudentTx(deps, ctx, async (trx) => {
    // Branch of the event: as written, else the enrollment period covering the event date (denied events).
    const eventBranch = sql<string | null>`coalesce(e.branch_id, (
      select en.branch_id from enrollments en
      where en.student_id = e.target_id and en.organization_id = e.organization_id
        and en.starts_on <= (e.created_at at time zone 'Asia/Ho_Chi_Minh')::date
        and (en.ends_on is null or en.ends_on >= (e.created_at at time zone 'Asia/Ho_Chi_Minh')::date)
      order by en.starts_on desc limit 1))`;
    let q = trx
      .selectFrom("audit_events as e")
      .leftJoin("users as u", "u.id", "e.actor_user_id")
      .select([
        "e.id",
        "e.seq",
        "e.created_at",
        "e.actor_type",
        "u.display_name as actor_name",
        "e.action",
        "e.outcome",
        "e.reason",
        sql<string | null>`e.after ->> 'section'`.as("section"),
        eventBranch.as("event_branch_id"),
      ])
      .where("e.organization_id", "=", ctx.organizationId)
      .where("e.target_type", "=", "student")
      .where("e.target_id", "=", studentId)
      .orderBy("e.seq", "desc")
      .limit(f.limit + 1);
    if (only) q = only.length ? q.where(eventBranch, "in", only) : q.where(sql<boolean>`false`);
    if (f.from)
      q = q.where(sql<boolean>`e.created_at >= (${f.from}::date)::timestamp at time zone 'Asia/Ho_Chi_Minh'`);
    if (f.to)
      q = q.where(
        sql<boolean>`e.created_at < ((${f.to}::date + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh')`,
      );
    if (f.action) q = q.where("e.action", "like", `${f.action.replace(/[%_\\]/g, "")}%`);
    if (f.cursor) q = q.where("e.seq", "<", f.cursor);
    const rows = await q.execute();
    const page = rows.slice(0, f.limit);
    const branchIds = [...new Set(page.map((r) => r.event_branch_id).filter((b): b is string => !!b))];
    const branches = branchIds.length
      ? await trx.selectFrom("branches").select(["id", "name"]).where("id", "in", branchIds).execute()
      : [];
    const nameOf = new Map(branches.map((b) => [b.id, b.name]));
    return {
      items: page.map((r) => ({
        id: r.id,
        occurredAt: new Date(r.created_at).toISOString(),
        actorName: r.actor_name ?? null,
        actorType: r.actor_type,
        action: r.action,
        outcome: r.outcome,
        ...(r.section && /^[a-z][a-z_]{1,40}$/.test(r.section) ? { section: r.section } : {}),
        ...(r.reason && REASON_CODE.test(r.reason) ? { reason: r.reason } : {}),
        branchName: r.event_branch_id ? (nameOf.get(r.event_branch_id) ?? null) : null,
      })),
      nextCursor: rows.length > f.limit ? String(page[page.length - 1]!.seq) : null,
    };
  });
}
