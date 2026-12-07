import { type Kysely, sql } from "kysely";

/**
 * Feature 002 T056 (FR-073, research R2-16) — `GET /me/student-access?since=` tells the device which offline drafts
 * to erase. Once an assignment or a parent link has ended, the caller can no longer read that row (RLS needs S0/P0 on
 * the child), so this narrow SECURITY DEFINER function returns ONLY child IDs: children of the caller's OWN
 * membership in the current organization whose assignment ended (ends_on ≥ since) or whose parent link was revoked
 * (revoked_at ≥ since), and that the caller no longer reaches with the active role. No names, no other columns, no
 * other person's rows. New migration: earlier ones are never edited.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE FUNCTION students_my_access_revoked_since(p_since timestamptz)
    RETURNS TABLE (student_id uuid)
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    DECLARE v_member uuid;
    BEGIN
      IF session_user <> 'app_user' OR app_current_org() IS NULL OR app_current_user() IS NULL
         OR app_current_role() IS NULL OR p_since IS NULL THEN
        RETURN;
      END IF;
      SELECT m.id INTO v_member FROM memberships m
        WHERE m.organization_id = app_current_org() AND m.user_id = app_current_user();
      IF v_member IS NULL THEN RETURN; END IF;
      RETURN QUERY
        SELECT DISTINCT x.sid FROM (
          SELECT a.student_id AS sid FROM student_assignments a
            WHERE a.membership_id = v_member AND a.organization_id = app_current_org()
              AND a.ends_on IS NOT NULL AND a.ends_on >= (p_since AT TIME ZONE 'UTC')::date
          UNION
          SELECT r.student_id FROM guardian_account_links l JOIN guardian_relationships r ON r.id = l.relationship_id
            WHERE l.membership_id = v_member AND l.organization_id = app_current_org()
              AND l.revoked_at IS NOT NULL AND l.revoked_at >= p_since
        ) x
        WHERE cardinality(app_student_levels(x.sid)) = 0;
    END $$;
    REVOKE ALL ON FUNCTION students_my_access_revoked_since(timestamptz) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION students_my_access_revoked_since(timestamptz) TO app_user;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP FUNCTION IF EXISTS students_my_access_revoked_since(timestamptz);`.execute(db);
}
