import { type Kysely, sql } from "kysely";

/**
 * Feature 002 US1 (Lane A, T048) — FR-007: when a child becomes `withdrawn`, the effective assignments end and the
 * parent account links are revoked, for EVERY writer. Admin staff may change the status (permissions §2
 * `student.set_status` = B) but RLS does not let them update assignments or links, and stale open assignments would
 * give access back when the child is reopened (FR-008: assignments must be granted again). A SECURITY DEFINER
 * trigger keeps the invariant in the database; it only touches rows of the same child and organization and writes
 * IDs/codes only. New migration (0014–0020 are not edited in place).
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE FUNCTION students_withdraw_cascade() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    BEGIN
      IF NEW.enrollment_status = 'withdrawn' AND OLD.enrollment_status IS DISTINCT FROM 'withdrawn' THEN
        UPDATE student_assignments SET ends_on = greatest(starts_on, current_date), end_reason_code = 'withdrawn',
               ended_by = app_current_user()
          WHERE student_id = NEW.id AND organization_id = NEW.organization_id AND ends_on IS NULL;
        UPDATE guardian_account_links l SET status = 'revoked', revoked_at = now(),
               revoked_by = app_current_user(), revoke_reason_code = 'student_withdrawn'
          FROM guardian_relationships r
          WHERE r.id = l.relationship_id AND r.student_id = NEW.id AND l.organization_id = NEW.organization_id
            AND l.status IN ('pending', 'verified');
      END IF;
      RETURN NULL;
    END $$;
    REVOKE ALL ON FUNCTION students_withdraw_cascade() FROM PUBLIC;
    CREATE TRIGGER students_withdraw_cascade AFTER UPDATE OF enrollment_status ON students
      FOR EACH ROW EXECUTE FUNCTION students_withdraw_cascade();
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP TRIGGER IF EXISTS students_withdraw_cascade ON students;
    DROP FUNCTION IF EXISTS students_withdraw_cascade();
  `.execute(db);
}
