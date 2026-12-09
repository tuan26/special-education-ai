import { type Transaction, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import type { ConsentSubjectDirectory } from "../../consent/index.ts";
import { applyWithdrawalFollowup } from "../records/withdrawal-followup.ts";
import { appendTimelineEvent } from "../timeline/timeline.ts";
import { verifyRelationshipInTx } from "./verification.ts";

/**
 * Real ConsentSubjectDirectory (contracts/internal-interfaces.md §3), registered at startup by
 * registerStudentsModule. Every lookup runs in the caller's transaction, so RLS (`app_student_levels`) decides what
 * is "in scope": no second copy of the access rules here.
 *
 * - studentExistsInScope: the child row is visible to the caller (S0 or P0) in the caller's organization.
 * - relationshipCanConsent: `students_relationship_can_consent` (active + authority + verified, caller has a base
 *   level for the child) AND the relationship belongs to `studentId` as seen by the caller.
 * - onPurposeWithdrawn (T075, FR-018, FR-018c, FQ-4/6): called by the withdrawal service BEFORE the withdrawal record
 *   is inserted (same transaction), and again when an owner/branch manager processes the follow-up item.
 *   M2 → shared recommendations of the child revoked (`consent_withdrawn`, FR-033c) and essential-safety notes WITH
 *   health content set to `needs_review`; M1 → every essential-safety note set to `needs_review`. The review owner is
 *   the assignee of the open follow-up item (default: a branch manager of the child's branch), else the caller.
 *   Nothing is deleted. Other safety notes and group 2/3 data are hidden by RLS (data-model §3.1) — not touched here.
 *   M3/M4/M5: nothing to change in 002 rows (photo display and AI use read the gate at use time).
 *   Founder D-35 (2026-12-06): applied through the narrow definer function `students_withdrawal_followup`
 *   (records/withdrawal-followup.ts), so admin staff recording the withdrawal applies it at once. "deferred" only when
 *   the function refuses the caller (not a manager role covering the child, no open follow-up item) — never silent.
 * - verifyRelationship: V1 verification (verification.ts) inside the consent transaction (FR-016a).
 * - appendTimelineEvent: S1 consent events of the students timeline (FR-046).
 */
const tx = (db: unknown) => db as Transaction<DB>;

export const studentsConsentDirectory: ConsentSubjectDirectory = {
  async studentExistsInScope(db, ctx, studentId) {
    const r = await db
      .selectFrom("students")
      .select(["current_branch_id", "is_synthetic"])
      .where("id", "=", studentId)
      .where("organization_id", "=", ctx.organizationId)
      .executeTakeFirst();
    return r ? { branchId: r.current_branch_id, isSynthetic: r.is_synthetic } : null;
  },
  async relationshipCanConsent(db, ctx, relationshipId, studentId) {
    const rel = await db
      .selectFrom("guardian_relationships")
      .select("student_id")
      .where("id", "=", relationshipId)
      .where("organization_id", "=", ctx.organizationId)
      .executeTakeFirst();
    if (!rel || rel.student_id !== studentId) return false;
    const r = await sql<{
      ok: boolean | null;
    }>`select students_relationship_can_consent(${relationshipId}::uuid) as ok`.execute(db);
    return r.rows[0]?.ok === true;
  },
  async onPurposeWithdrawn(db, ctx, studentId, purpose) {
    if (purpose !== "M1_EDUCATION_RECORD" && purpose !== "M2_HEALTH_RECORD") return "applied";
    return applyWithdrawalFollowup(tx(db), ctx, studentId, purpose);
  },
  async verifyRelationship(db, ctx, meta, relationshipId, studentId, input) {
    return verifyRelationshipInTx(tx(db), null, ctx, meta, relationshipId, studentId, input);
  },
  async appendTimelineEvent(db, ctx, e) {
    await appendTimelineEvent(tx(db), ctx, {
      type: e.kind === "recorded" ? "student.consent.recorded" : "student.consent.withdrawn",
      studentId: e.studentId,
      occurredOn: e.occurredOn,
      source: "SYSTEM",
      refType: "consent_record",
      refId: e.recordId,
      params: { purposeCode: e.purpose },
    });
  },
};
