import { type Kysely, sql } from "kysely";

/**
 * Feature 002 US6 (T118, FR-029) — people in charge on "Con của tôi". `student_assignments` is readable from S0 only
 * (RLS), so a parent (P0) reads no assignment row and the page showed no one. This narrow SECURITY DEFINER function
 * returns ONLY the display name and care role of the current effective assignees (open, started, active membership)
 * of ONE child, and only when the caller acts as parent AND holds P0 on that child right now (`app_student_levels`:
 * verified link of a verified, active relationship, child intake/active/paused, parent role covering the child's
 * branch, same organization). Anything else → no row. No IDs, contact data or other columns are returned.
 * New migration: 0014–0026 are never edited in place.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE FUNCTION students_parent_child_assignees(p_student uuid)
    RETURNS TABLE (display_name text, care_role text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    BEGIN
      IF session_user <> 'app_user' OR app_current_role() IS DISTINCT FROM 'parent'
         OR NOT ('P0' = ANY (app_student_levels(p_student))) THEN
        RETURN;
      END IF;
      RETURN QUERY
        SELECT u.display_name, a.care_role::text
        FROM student_assignments a
        JOIN memberships m ON m.id = a.membership_id AND m.organization_id = a.organization_id
        JOIN users u ON u.id = m.user_id
        WHERE a.student_id = p_student AND a.organization_id = app_current_org()
          AND a.ends_on IS NULL AND a.starts_on <= current_date
          AND m.status = 'active' AND u.status = 'active'
        ORDER BY a.care_role, u.display_name;
    END $$;
    REVOKE ALL ON FUNCTION students_parent_child_assignees(uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION students_parent_child_assignees(uuid) TO app_user;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP FUNCTION IF EXISTS students_parent_child_assignees(uuid);`.execute(db);
}
