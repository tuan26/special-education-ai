import { type Kysely, sql } from "kysely";

/**
 * Feature 002 T194 (FR-007a, founder D-39) — historical record of a withdrawn child ("Đã nghỉ") at the DATA layer.
 * Only the people with authority NOW keep levels: the organization owner and the branch manager whose scope covers the
 * child's current branch (= branch of the last enrollment segment: transfers of withdrawn children are refused, so the
 * branch is frozen at withdrawal), and only with a processing basis for each purpose — the FR-018c consent rules of
 * 0019 still remove S2/S2F (M1) and S3M/S3 (M2) per purpose for the branch manager.
 *
 * Change against 0019: `admin_staff` no longer gets S0/S1 for a withdrawn child. Unchanged (already denied by 0019):
 * teacher and specialist get nothing for a withdrawn child even if they were assigned before; a parent gets P0 only for
 * intake/active/paused (withdrawal also revokes the account link, FR-007/FR-026) — stricter than or equal to FR-007a.
 * Same signature (CREATE OR REPLACE): every RLS policy and definer function keeps calling it. The TypeScript twin
 * `computeStudentLevels` changes in the same commit (parity test T010). Earlier migrations are never edited.
 */
const UP = `
  CREATE OR REPLACE FUNCTION app_student_levels_compute(p_student uuid, p_apply_consent boolean) RETURNS text[]
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DECLARE
    v_org uuid := app_current_org();
    v_user uuid := app_current_user();
    v_role text := app_current_role();
    v_branch uuid;
    v_status enrollment_status;
    v_member uuid;
    v_levels text[];
    v_session boolean;
    v_care text[];
  BEGIN
    IF session_user NOT IN ('app_user', 'app_job') OR v_org IS NULL OR v_user IS NULL OR v_role IS NULL THEN
      RETURN '{}';
    END IF;
    SELECT s.current_branch_id, s.enrollment_status INTO v_branch, v_status
      FROM students s WHERE s.id = p_student AND s.organization_id = v_org;
    IF NOT FOUND THEN RETURN '{}'; END IF;
    SELECT m.id INTO v_member FROM memberships m JOIN organizations o ON o.id = m.organization_id
      WHERE m.organization_id = v_org AND m.user_id = v_user AND m.status = 'active' AND o.status = 'active';
    IF v_member IS NULL THEN RETURN '{}'; END IF;
    -- The active role must be held now AND cover the child's current branch (org-wide or that branch).
    IF NOT EXISTS (SELECT 1 FROM role_assignments ra WHERE ra.membership_id = v_member AND ra.role = v_role
                   AND ra.revoked_at IS NULL AND (ra.branch_id IS NULL OR ra.branch_id = v_branch)) THEN
      RETURN '{}';
    END IF;
    v_session := EXISTS (SELECT 1 FROM sensitive_access_sessions x
      WHERE x.organization_id = v_org AND x.user_id = v_user AND x.student_id = p_student AND x.active_role = v_role
        AND x.ended_at IS NULL AND x.started_at <= now() AND now() < x.expires_at);

    IF v_role IN ('owner', 'branch_manager') THEN
      v_levels := ARRAY['S0', 'S1', 'S2', 'S2F', 'S3M'];
      IF v_session THEN v_levels := array_append(v_levels, 'S3'); END IF;
    ELSIF v_role = 'specialist' THEN
      IF v_status = 'withdrawn' THEN RETURN '{}'; END IF;
      SELECT array_agg(a.care_role::text) INTO v_care FROM student_assignments a
        WHERE a.student_id = p_student AND a.membership_id = v_member AND a.ends_on IS NULL AND a.starts_on <= current_date
          AND a.care_role IN ('lead_specialist', 'consulting_specialist');
      IF 'lead_specialist' = ANY (coalesce(v_care, '{}')) THEN
        v_levels := ARRAY['S0', 'S1', 'S2', 'S2F', 'S3M', 'S3'];
      ELSIF 'consulting_specialist' = ANY (coalesce(v_care, '{}')) THEN
        v_levels := ARRAY['S0', 'S1', 'S2', 'S2F', 'S3M'];
        IF v_session THEN v_levels := array_append(v_levels, 'S3'); END IF;
      ELSE
        v_levels := ARRAY['S0'];
      END IF;
    ELSIF v_role = 'teacher' THEN
      IF v_status = 'withdrawn' OR NOT EXISTS (SELECT 1 FROM student_assignments a
          WHERE a.student_id = p_student AND a.membership_id = v_member AND a.ends_on IS NULL
            AND a.starts_on <= current_date AND a.care_role IN ('lead_teacher', 'teacher')) THEN
        RETURN '{}';
      END IF;
      v_levels := ARRAY['S0', 'S2'];
    ELSIF v_role = 'admin_staff' THEN
      -- FR-007a: the historical record of a withdrawn child is not for administrative staff.
      IF v_status = 'withdrawn' THEN RETURN '{}'; END IF;
      v_levels := ARRAY['S0', 'S1'];
    ELSIF v_role = 'parent' THEN
      IF v_status NOT IN ('intake', 'active', 'paused') OR NOT EXISTS (
          SELECT 1 FROM guardian_account_links l JOIN guardian_relationships r ON r.id = l.relationship_id
          WHERE l.membership_id = v_member AND l.status = 'verified' AND r.student_id = p_student
            AND r.status = 'active' AND r.verification_status = 'verified') THEN
        RETURN '{}';
      END IF;
      RETURN ARRAY['P0'];
    ELSE
      RETURN '{}';
    END IF;

    -- FR-018c: withdrawn/conflicting consent hides the purpose's data, except for the owner and the person handling
    -- the open withdrawal follow-up of that purpose.
    IF p_apply_consent AND v_role <> 'owner' THEN
      IF v_levels && ARRAY['S2', 'S2F']
         AND consent_state_internal(p_student, 'M1_EDUCATION_RECORD') IN ('withdrawn', 'conflict')
         AND consent_withdrawal_handler(p_student, 'M1_EDUCATION_RECORD') IS DISTINCT FROM v_user THEN
        v_levels := array_remove(array_remove(v_levels, 'S2'), 'S2F');
      END IF;
      IF v_levels && ARRAY['S3M', 'S3']
         AND consent_state_internal(p_student, 'M2_HEALTH_RECORD') IN ('withdrawn', 'conflict')
         AND consent_withdrawal_handler(p_student, 'M2_HEALTH_RECORD') IS DISTINCT FROM v_user THEN
        v_levels := array_remove(array_remove(v_levels, 'S3M'), 'S3');
      END IF;
    END IF;
    RETURN v_levels;
  END $$;
  REVOKE ALL ON FUNCTION app_student_levels_compute(uuid, boolean) FROM PUBLIC;
`;

/** Exact body of 0019. */
const DOWN = `
  CREATE OR REPLACE FUNCTION app_student_levels_compute(p_student uuid, p_apply_consent boolean) RETURNS text[]
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DECLARE
    v_org uuid := app_current_org();
    v_user uuid := app_current_user();
    v_role text := app_current_role();
    v_branch uuid;
    v_status enrollment_status;
    v_member uuid;
    v_levels text[];
    v_session boolean;
    v_care text[];
  BEGIN
    IF session_user NOT IN ('app_user', 'app_job') OR v_org IS NULL OR v_user IS NULL OR v_role IS NULL THEN
      RETURN '{}';
    END IF;
    SELECT s.current_branch_id, s.enrollment_status INTO v_branch, v_status
      FROM students s WHERE s.id = p_student AND s.organization_id = v_org;
    IF NOT FOUND THEN RETURN '{}'; END IF;
    SELECT m.id INTO v_member FROM memberships m JOIN organizations o ON o.id = m.organization_id
      WHERE m.organization_id = v_org AND m.user_id = v_user AND m.status = 'active' AND o.status = 'active';
    IF v_member IS NULL THEN RETURN '{}'; END IF;
    -- The active role must be held now AND cover the child's current branch (org-wide or that branch).
    IF NOT EXISTS (SELECT 1 FROM role_assignments ra WHERE ra.membership_id = v_member AND ra.role = v_role
                   AND ra.revoked_at IS NULL AND (ra.branch_id IS NULL OR ra.branch_id = v_branch)) THEN
      RETURN '{}';
    END IF;
    v_session := EXISTS (SELECT 1 FROM sensitive_access_sessions x
      WHERE x.organization_id = v_org AND x.user_id = v_user AND x.student_id = p_student AND x.active_role = v_role
        AND x.ended_at IS NULL AND x.started_at <= now() AND now() < x.expires_at);

    IF v_role IN ('owner', 'branch_manager') THEN
      v_levels := ARRAY['S0', 'S1', 'S2', 'S2F', 'S3M'];
      IF v_session THEN v_levels := array_append(v_levels, 'S3'); END IF;
    ELSIF v_role = 'specialist' THEN
      IF v_status = 'withdrawn' THEN RETURN '{}'; END IF;
      SELECT array_agg(a.care_role::text) INTO v_care FROM student_assignments a
        WHERE a.student_id = p_student AND a.membership_id = v_member AND a.ends_on IS NULL AND a.starts_on <= current_date
          AND a.care_role IN ('lead_specialist', 'consulting_specialist');
      IF 'lead_specialist' = ANY (coalesce(v_care, '{}')) THEN
        v_levels := ARRAY['S0', 'S1', 'S2', 'S2F', 'S3M', 'S3'];
      ELSIF 'consulting_specialist' = ANY (coalesce(v_care, '{}')) THEN
        v_levels := ARRAY['S0', 'S1', 'S2', 'S2F', 'S3M'];
        IF v_session THEN v_levels := array_append(v_levels, 'S3'); END IF;
      ELSE
        v_levels := ARRAY['S0'];
      END IF;
    ELSIF v_role = 'teacher' THEN
      IF v_status = 'withdrawn' OR NOT EXISTS (SELECT 1 FROM student_assignments a
          WHERE a.student_id = p_student AND a.membership_id = v_member AND a.ends_on IS NULL
            AND a.starts_on <= current_date AND a.care_role IN ('lead_teacher', 'teacher')) THEN
        RETURN '{}';
      END IF;
      v_levels := ARRAY['S0', 'S2'];
    ELSIF v_role = 'admin_staff' THEN
      v_levels := ARRAY['S0', 'S1'];
    ELSIF v_role = 'parent' THEN
      IF v_status NOT IN ('intake', 'active', 'paused') OR NOT EXISTS (
          SELECT 1 FROM guardian_account_links l JOIN guardian_relationships r ON r.id = l.relationship_id
          WHERE l.membership_id = v_member AND l.status = 'verified' AND r.student_id = p_student
            AND r.status = 'active' AND r.verification_status = 'verified') THEN
        RETURN '{}';
      END IF;
      RETURN ARRAY['P0'];
    ELSE
      RETURN '{}';
    END IF;

    -- FR-018c: withdrawn/conflicting consent hides the purpose's data, except for the owner and the person handling
    -- the open withdrawal follow-up of that purpose.
    IF p_apply_consent AND v_role <> 'owner' THEN
      IF v_levels && ARRAY['S2', 'S2F']
         AND consent_state_internal(p_student, 'M1_EDUCATION_RECORD') IN ('withdrawn', 'conflict')
         AND consent_withdrawal_handler(p_student, 'M1_EDUCATION_RECORD') IS DISTINCT FROM v_user THEN
        v_levels := array_remove(array_remove(v_levels, 'S2'), 'S2F');
      END IF;
      IF v_levels && ARRAY['S3M', 'S3']
         AND consent_state_internal(p_student, 'M2_HEALTH_RECORD') IN ('withdrawn', 'conflict')
         AND consent_withdrawal_handler(p_student, 'M2_HEALTH_RECORD') IS DISTINCT FROM v_user THEN
        v_levels := array_remove(array_remove(v_levels, 'S3M'), 'S3');
      END IF;
    END IF;
    RETURN v_levels;
  END $$;
  REVOKE ALL ON FUNCTION app_student_levels_compute(uuid, boolean) FROM PUBLIC;
`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql.raw(UP).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql.raw(DOWN).execute(db);
}
