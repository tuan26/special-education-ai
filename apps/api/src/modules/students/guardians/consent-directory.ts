import { sql } from "kysely";
import type { ConsentSubjectDirectory } from "../../consent/index.ts";

/**
 * Real ConsentSubjectDirectory (contracts/internal-interfaces.md §3), registered at startup by
 * registerStudentsModule. Every lookup runs in the caller's transaction, so RLS (`app_student_levels`) decides what
 * is "in scope": no second copy of the access rules here.
 *
 * - studentExistsInScope: the child row is visible to the caller (S0 or P0) in the caller's organization.
 * - relationshipCanConsent: `students_relationship_can_consent` (active + authority + verified, caller has a base
 *   level for the child) AND the relationship belongs to `studentId` as seen by the caller.
 * - onPurposeWithdrawn: the follow-up (revoke shared recommendations T093, essential-safety review T179) is built by
 *   lane B/C (T075). Until then it throws, so recording a withdrawal can never silently skip the follow-up.
 */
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
  async onPurposeWithdrawn() {
    throw new Error("onPurposeWithdrawn is not implemented yet (T075/T093/T179)");
  },
};
