import { type Kysely, sql } from "kysely";

/**
 * Feature 002 (founder D-35, 2026-12-06; FR-018c, FR-033c) — consent withdrawal follow-up applied IMMEDIATELY, also
 * when the withdrawal is recorded by admin staff. RLS hides S2/S3M rows from admin staff, so the follow-up used to be
 * "deferred" until a manager processed the data request. This narrow SECURITY DEFINER function does exactly the two
 * FR-018c changes and nothing else:
 *   - M2: revoke the child's open shared recommendations (`consent_withdrawn`);
 *   - M1: every active essential-safety note → `needs_review`; M2: only those with health content.
 * Guards (re-checked inside, never trusted from the caller): app_user session with organization + user + role
 * context; the caller acts as owner / branch manager / admin staff in a scope covering the child's CURRENT branch and
 * has the base level S1 for the child; an OPEN `withdrawal_followup` data request of that purpose exists for the
 * child (the function only serves a recorded withdrawal). One child, one organization; nothing is deleted; it
 * returns `allowed` + counts only (no personal data); a refused call changes nothing and returns allowed = false
 * (no exception, so the caller's transaction stays usable). The review owner is the assignee of the open follow-up, else the caller.
 * The caller writes the audit event (IDs/codes only). New migration (0014–0023 are not edited in place).
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE FUNCTION students_withdrawal_followup(p_student uuid, p_purpose text)
    RETURNS TABLE (allowed boolean, revoked integer, flagged integer)
    LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    DECLARE
      v_org uuid := app_current_org();
      v_user uuid := app_current_user();
      v_branch uuid;
      v_owner uuid;
      v_found boolean;
      v_revoked integer := 0;
      v_flagged integer := 0;
    BEGIN
      IF session_user <> 'app_user' OR v_org IS NULL OR v_user IS NULL OR app_current_role() IS NULL
         OR p_purpose IS NULL OR p_purpose NOT IN ('M1_EDUCATION_RECORD', 'M2_HEALTH_RECORD') THEN
        RETURN QUERY SELECT false, 0, 0;
        RETURN;
      END IF;
      SELECT s.current_branch_id INTO v_branch FROM students s WHERE s.id = p_student AND s.organization_id = v_org;
      IF NOT FOUND OR NOT app_acting_in_branch(v_branch, ARRAY['owner', 'branch_manager', 'admin_staff'])
         OR NOT ('S1' = ANY (app_student_base_levels(p_student))) THEN
        RETURN QUERY SELECT false, 0, 0;
        RETURN;
      END IF;
      SELECT true, d.assignee_user_id INTO v_found, v_owner FROM data_subject_requests d
        WHERE d.organization_id = v_org AND d.student_id = p_student AND d.request_type = 'withdrawal_followup'
          AND d.related_purpose_code = p_purpose AND d.status NOT IN ('completed', 'rejected')
        ORDER BY (d.assignee_user_id IS NULL), d.created_at DESC
        LIMIT 1;
      IF v_found IS NOT TRUE THEN
        RETURN QUERY SELECT false, 0, 0;
        RETURN;
      END IF;
      v_owner := coalesce(v_owner, v_user);
      IF p_purpose = 'M2_HEALTH_RECORD' THEN
        UPDATE shared_recommendations SET revoked_at = now(), revoked_by = v_user, revoked_reason = 'consent_withdrawn',
               version = version + 1
          WHERE organization_id = v_org AND student_id = p_student AND revoked_at IS NULL;
        GET DIAGNOSTICS v_revoked = ROW_COUNT;
      END IF;
      UPDATE student_profile_items SET consent_review_status = 'needs_review', consent_review_owner_id = v_owner,
             updated_by = v_user, version = version + 1
        WHERE organization_id = v_org AND student_id = p_student AND kind = 'safety_note' AND essential_safety
          AND status = 'active' AND consent_review_status = 'none'
          AND (p_purpose = 'M1_EDUCATION_RECORD' OR (details ->> 'hasHealthContent') = 'true');
      GET DIAGNOSTICS v_flagged = ROW_COUNT;
      RETURN QUERY SELECT true, v_revoked, v_flagged;
    END $$;
    REVOKE ALL ON FUNCTION students_withdrawal_followup(uuid, text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION students_withdrawal_followup(uuid, text) TO app_user;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP FUNCTION IF EXISTS students_withdrawal_followup(uuid, text);`.execute(db);
}
