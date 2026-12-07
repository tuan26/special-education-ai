import { type Kysely, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import type { TenantContext } from "../../authz/index.ts";
import { assertStudentLevel } from "../access/assert.ts";
import { recordStudentView } from "../access/view-marks.ts";
import { assertCan, inStudentTx, todayOf } from "../core/tx.ts";

/**
 * Read side of US6 (T118): people who may receive information about a child (FR-013a, used by 008/009) and the
 * parent's minimal "Con của tôi" page (FR-029). Both read only through the caller's RLS context: a parent sees a child
 * row only with P0 (verified link of a verified, active relationship, role covering the child's branch, child not
 * withdrawn/merged — app_student_levels), so a pending/rejected/revoked link or a restricted relationship shows nothing.
 */
type Deps = Pick<ServiceDeps, "db" | "clock">;

export interface InfoRecipient {
  relationshipId: string;
  guardianId: string;
  displayName: string;
  relationType: string;
  isPrimaryContact: boolean;
  linkedMembershipIds: string[];
}

/**
 * FR-013a: ONLY relationships that are verified, "Hiệu lực", "được liên hệ" and not ended. Unverified, restricted or
 * ended relationships never appear. Needs S1 for the child (the people managing the child's administration).
 */
export async function listInfoRecipients(
  deps: { db: Kysely<DB>; clock: { now(): Date } },
  ctx: TenantContext,
  studentId: string,
): Promise<InfoRecipient[]> {
  await assertStudentLevel(deps.db, ctx, studentId, "S1");
  const today = todayOf(deps.clock.now());
  return inStudentTx(deps, ctx, async (trx) => {
    const rows = await trx
      .selectFrom("guardian_relationships as r")
      .innerJoin("guardians as g", "g.id", "r.guardian_id")
      .select(["r.id", "r.guardian_id", "g.full_name", "r.relation_type", "r.is_primary_contact"])
      .where("r.student_id", "=", studentId)
      .where("r.status", "=", "active")
      .where("r.verification_status", "=", "verified")
      .where("r.may_be_contacted", "=", true)
      .where((eb) => eb.or([eb("r.ends_on", "is", null), eb("r.ends_on", ">=", today)]))
      .orderBy("r.is_primary_contact", "desc")
      .orderBy("r.created_at")
      .execute();
    const links = rows.length
      ? await trx
          .selectFrom("guardian_account_links")
          .select(["relationship_id", "membership_id"])
          .where(
            "relationship_id",
            "in",
            rows.map((r) => r.id),
          )
          .where("status", "=", "verified")
          .execute()
      : [];
    return rows.map((r) => ({
      relationshipId: r.id,
      guardianId: r.guardian_id,
      displayName: r.full_name,
      relationType: r.relation_type,
      isPrimaryContact: r.is_primary_contact,
      linkedMembershipIds: links.filter((l) => l.relationship_id === r.id).map((l) => l.membership_id),
    }));
  });
}

/** Children reachable through the current parent's VERIFIED links (009); empty for any other role. */
export async function listVerifiedChildrenOfCurrentParent(
  deps: { db: Kysely<DB>; clock: { now(): Date } },
  ctx: TenantContext,
): Promise<Array<{ studentId: string; displayName: string; branchId: string }>> {
  if (ctx.activeRole !== "parent") return [];
  return inStudentTx(deps, ctx, async (trx) => {
    const rows = await trx
      .selectFrom("guardian_account_links as l")
      .innerJoin("memberships as m", "m.id", "l.membership_id")
      .innerJoin("guardian_relationships as r", "r.id", "l.relationship_id")
      .innerJoin("students as s", "s.id", "r.student_id")
      .select(["s.id", "s.full_name", "s.preferred_name", "s.current_branch_id"])
      .where("m.user_id", "=", ctx.userId)
      .where("l.status", "=", "verified")
      .where("r.status", "=", "active")
      .where("r.verification_status", "=", "verified")
      .where(sql<boolean>`'P0' = ANY (app_student_levels(s.id))`)
      .distinct()
      .orderBy("s.full_name")
      .execute();
    return rows.map((r) => ({
      studentId: r.id,
      displayName: r.preferred_name ?? r.full_name,
      branchId: r.current_branch_id,
    }));
  });
}

const PURPOSES = [
  "M1_EDUCATION_RECORD",
  "M2_HEALTH_RECORD",
  "M3_CHILD_PHOTO",
  "M4_GUARDIAN_ONLINE_SHARING",
  "M5_AI_PROCESSING",
] as const;
type ConsentStateCode = "granted" | "refused" | "withdrawn" | "conflict" | "none";
const asState = (v: unknown): ConsentStateCode =>
  v === "granted" || v === "refused" || v === "withdrawn" || v === "none" ? v : "conflict";

export interface MyChild {
  studentId: string;
  displayName: string;
  preferredName?: string;
  branchName: string;
  status: "intake" | "active" | "paused";
  assignees: { displayName: string; careRole: string }[];
  consentStates: Record<string, ConsentStateCode>;
  isSynthetic: boolean;
  level: "P0";
}

/**
 * GET /me/children (FR-029): name, preferred name, branch, enrollment status, people in charge, consent states of
 * that child — nothing else (no S1+/records). Children of pending links are never shown; only their count
 * ("Đang chờ trung tâm xác minh").
 *
 * People in charge: `student_assignments` is readable from S0 only (RLS), so a P0 parent reads no row there and the
 * list is empty until the data layer exposes the names to P0 (reported to the main agent: needs a migration).
 */
export async function getMyChildren(
  deps: Deps,
  ctx: TenantContext,
): Promise<{ items: MyChild[]; pendingLinks: number }> {
  assertCan(ctx, "guardian.read_my_children");
  return inStudentTx(deps, ctx, async (trx) => {
    const children = await trx
      .selectFrom("guardian_account_links as l")
      .innerJoin("memberships as m", "m.id", "l.membership_id")
      .innerJoin("guardian_relationships as r", "r.id", "l.relationship_id")
      .innerJoin("students as s", "s.id", "r.student_id")
      .innerJoin("branches as b", "b.id", "s.current_branch_id")
      .select([
        "s.id",
        "s.full_name",
        "s.preferred_name",
        "s.enrollment_status",
        "s.is_synthetic",
        "b.name as branch_name",
      ])
      .where("m.user_id", "=", ctx.userId)
      .where("l.status", "=", "verified")
      .where("r.status", "=", "active")
      .where("r.verification_status", "=", "verified")
      .where(sql<boolean>`'P0' = ANY (app_student_levels(s.id))`)
      .distinct()
      .orderBy("s.full_name")
      .execute();
    const pending = await trx
      .selectFrom("guardian_account_links as l")
      .innerJoin("memberships as m", "m.id", "l.membership_id")
      .select(sql<number>`count(*)::int`.as("n"))
      .where("m.user_id", "=", ctx.userId)
      .where("l.status", "=", "pending")
      .executeTakeFirst();
    const items: MyChild[] = [];
    for (const c of children) {
      const consentStates: Record<string, ConsentStateCode> = {};
      for (const p of PURPOSES) {
        const r = await sql<{ s: string }>`select consent_purpose_state(${c.id}::uuid, ${p}) as s`.execute(
          trx,
        );
        consentStates[p] = asState(r.rows[0]?.s);
      }
      const assignees = await trx
        .selectFrom("student_assignments as a")
        .innerJoin("memberships as am", "am.id", "a.membership_id")
        .innerJoin("users as u", "u.id", "am.user_id")
        .select(["u.display_name", "a.care_role"])
        .where("a.student_id", "=", c.id)
        .where("a.ends_on", "is", null)
        .orderBy("a.care_role")
        .execute();
      await recordStudentView(trx, ctx, { studentId: c.id, section: "my_child", now: deps.clock.now() });
      items.push({
        studentId: c.id,
        displayName: c.full_name,
        ...(c.preferred_name ? { preferredName: c.preferred_name } : {}),
        branchName: c.branch_name,
        status: c.enrollment_status as MyChild["status"],
        assignees: assignees.map((a) => ({ displayName: a.display_name, careRole: a.care_role })),
        consentStates,
        isSynthetic: c.is_synthetic,
        level: "P0",
      });
    }
    return { items, pendingLinks: pending?.n ?? 0 };
  });
}
