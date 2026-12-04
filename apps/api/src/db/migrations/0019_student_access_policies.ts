import { type Kysely, sql } from "kysely";

/**
 * Feature 002 — per-child access at the DATA layer (data-model.md §3, §3.1–§3.3; contracts/permissions.md §3;
 * FR-025, FR-033b, FR-018c; research R2-02, R2-04, R2-05).
 *
 * `app_student_levels(student_id)` is the SQL twin of the TypeScript `computeStudentLevels` (T028); parity is tested
 * (T010). It reads app.org_id / app.user_id / app.active_role, re-checks membership + role + scope on every call, and
 * returns '{}' for any missing/forged context (fail closed). Every 002 child table gets its policies here, in one
 * place to review. Policies always include `organization_id = app_current_org()` (TC-45).
 *
 * System jobs (`system:*`) run as app_job WITHOUT a role → no child rows; they work only through the narrow
 * `students_job_*` / `consent_job_due_requests` functions below (data-model §3.3).
 */
const ORG = "organization_id = app_current_org()";
const lv = (level: string, col = "student_id") => `'${level}' = ANY (app_student_levels(${col}))`;

interface PolicySpec {
  table: string;
  select?: string;
  insert?: string;
  update?: string;
  /** Same expression for USING and WITH CHECK of a FOR ALL policy (own-row tables). */
  all?: string;
  grants: string;
}

const MANAGE = "ARRAY['owner', 'branch_manager', 'admin_staff']";

const POLICIES: PolicySpec[] = [
  {
    table: "student_org_settings",
    select: ORG,
    insert: `${ORG} AND app_acting_as(ARRAY['owner'])`,
    update: `${ORG} AND app_acting_as(ARRAY['owner'])`,
    grants: "SELECT, INSERT, UPDATE",
  },
  {
    // S0 (or P0 for a verified parent's minimal page). INSERT happens before the row exists, so it is checked by
    // scope instead of levels: only owner / branch manager / admin staff whose role covers the target branch.
    // UPDATE keeps the child inside the writer's scope (branch moves go through students_job_apply_transfer).
    table: "students",
    select: `${ORG} AND app_student_levels(id) && ARRAY['S0', 'P0']`,
    insert: `${ORG} AND app_acting_in_branch(current_branch_id, ${MANAGE})`,
    update: `${ORG} AND ${lv("S1", "id")} AND app_acting_in_branch(current_branch_id, ${MANAGE})`,
    grants: "SELECT, INSERT, UPDATE",
  },
  {
    table: "student_details",
    select: `${ORG} AND ${lv("S1")}`,
    insert: `${ORG} AND ${lv("S1")}`,
    update: `${ORG} AND ${lv("S1")}`,
    grants: "SELECT, INSERT, UPDATE",
  },
  {
    table: "student_profile_drafts",
    all: `${ORG} AND created_by = app_current_user()`,
    grants: "SELECT, INSERT, UPDATE, DELETE",
  },
  {
    table: "enrollments",
    select: `${ORG} AND ${lv("S1")}`,
    insert: `${ORG} AND ${lv("S1")}`,
    update: `${ORG} AND ${lv("S1")}`,
    grants: "SELECT, INSERT, UPDATE",
  },
  {
    // The destination branch manager decides a transfer of a child they cannot see yet (FR-079): the transfer row
    // (not the child's data) is visible to them.
    table: "branch_transfers",
    select: `${ORG} AND (${lv("S1")} OR app_acting_in_branch(to_branch_id, ARRAY['owner', 'branch_manager']))`,
    insert: `${ORG} AND ${lv("S1")} AND app_acting_as(ARRAY['owner', 'branch_manager'])`,
    update: `${ORG} AND (${lv("S1")} OR app_acting_in_branch(to_branch_id, ARRAY['owner', 'branch_manager']))`,
    grants: "SELECT, INSERT, UPDATE",
  },
  {
    table: "student_assignments",
    select: `${ORG} AND ${lv("S0")}`,
    insert: `${ORG} AND ${lv("S1")} AND app_acting_as(ARRAY['owner', 'branch_manager'])`,
    update: `${ORG} AND ${lv("S1")} AND app_acting_as(ARRAY['owner', 'branch_manager'])`,
    grants: "SELECT, INSERT, UPDATE",
  },
  {
    // A new guardian has no relationship yet, so it is not visible until linked to a child the writer can see.
    table: "guardians",
    select: `${ORG} AND app_guardian_visible(id)`,
    insert: `${ORG} AND app_acting_as(${MANAGE})`,
    update: `${ORG} AND app_guardian_visible(id) AND app_acting_as(${MANAGE})`,
    grants: "SELECT, INSERT, UPDATE",
  },
  {
    table: "guardian_relationships",
    select: `${ORG} AND (${lv("S1")} OR app_is_own_parent_link(id))`,
    insert: `${ORG} AND ${lv("S1")} AND app_acting_as(${MANAGE})`,
    update: `${ORG} AND ${lv("S1")} AND app_acting_as(${MANAGE})`,
    grants: "SELECT, INSERT, UPDATE",
  },
  {
    table: "guardian_account_links",
    select: `${ORG} AND (EXISTS (SELECT 1 FROM guardian_relationships r WHERE r.id = relationship_id AND ${lv("S1", "r.student_id")})
      OR EXISTS (SELECT 1 FROM memberships m WHERE m.id = membership_id AND m.user_id = app_current_user()))`,
    insert: `${ORG} AND app_acting_as(${MANAGE})
      AND EXISTS (SELECT 1 FROM guardian_relationships r WHERE r.id = relationship_id AND ${lv("S1", "r.student_id")})`,
    update: `${ORG} AND app_acting_as(ARRAY['owner', 'branch_manager'])
      AND EXISTS (SELECT 1 FROM guardian_relationships r WHERE r.id = relationship_id AND ${lv("S1", "r.student_id")})`,
    grants: "SELECT, INSERT, UPDATE",
  },
  {
    table: "consent_form_versions",
    select: ORG,
    insert: `${ORG} AND app_acting_as(ARRAY['owner'])`,
    update: `${ORG} AND app_acting_as(ARRAY['owner'])`,
    grants: "SELECT, INSERT, UPDATE",
  },
  {
    table: "consent_records",
    select: `${ORG} AND ${lv("S1")}`,
    insert: `${ORG} AND ${lv("S1")} AND app_acting_as(${MANAGE})`,
    grants: "SELECT, INSERT",
  },
  {
    table: "consent_record_items",
    select: `${ORG} AND EXISTS (SELECT 1 FROM consent_records r WHERE r.id = record_id)`,
    insert: `${ORG} AND EXISTS (SELECT 1 FROM consent_records r WHERE r.id = record_id)`,
    grants: "SELECT, INSERT",
  },
  {
    table: "data_subject_requests",
    select: `${ORG} AND ${lv("S1")} AND app_acting_as(${MANAGE})`,
    insert: `${ORG} AND ${lv("S1")} AND app_acting_as(${MANAGE})`,
    update: `${ORG} AND ${lv("S1")} AND app_acting_as(${MANAGE})`,
    grants: "SELECT, INSERT, UPDATE",
  },
  {
    table: "consent_org_settings",
    select: ORG,
    insert: `${ORG} AND app_acting_as(ARRAY['owner'])`,
    update: `${ORG} AND app_acting_as(ARRAY['owner'])`,
    grants: "SELECT, INSERT, UPDATE",
  },
  {
    // FQ-2: the reason does not create the right — S3M for the child + (owner | branch manager | consulting
    // specialist of that child). The window is set by the database clock; only ended_at/end_reason can change.
    table: "sensitive_access_sessions",
    select: `${ORG} AND (user_id = app_current_user() OR app_acting_as(ARRAY['owner']))`,
    insert: `${ORG} AND user_id = app_current_user() AND active_role = app_current_role() AND ${lv("S3M")}
      AND started_at BETWEEN now() - interval '1 minute' AND now() + interval '1 minute'
      AND (app_acting_as(ARRAY['owner', 'branch_manager']) OR app_has_care_role(student_id, 'consulting_specialist'))`,
    update: `${ORG} AND user_id = app_current_user()`,
    grants: "SELECT, INSERT",
  },
  {
    table: "student_view_marks",
    all: `${ORG} AND user_id = app_current_user()`,
    grants: "SELECT, INSERT, UPDATE",
  },
  {
    table: "development_profile_domains",
    select: `${ORG} AND ${lv("S2")}`,
    insert: `${ORG} AND ${lv("S2")}`,
    update: `${ORG} AND ${lv("S2")}`,
    grants: "SELECT, INSERT, UPDATE",
  },
  {
    // FR-018c (FQ-4/6): the ONLY exception to consent-based hiding — an essential safety note whose processing basis
    // was confirmed stays readable at S2 for people who still have the base assignment/scope.
    table: "student_profile_items",
    select: `${ORG} AND (sensitivity = ANY (app_student_levels(student_id))
      OR (essential_safety AND consent_review_status = 'basis_confirmed' AND 'S2' = ANY (app_student_base_levels(student_id))))`,
    insert: `${ORG} AND sensitivity = ANY (app_student_levels(student_id))`,
    update: `${ORG} AND sensitivity = ANY (app_student_levels(student_id))`,
    grants: "SELECT, INSERT, UPDATE",
  },
  {
    table: "student_profile_section_states",
    select: `${ORG} AND sensitivity = ANY (app_student_levels(student_id))`,
    insert: `${ORG} AND sensitivity = ANY (app_student_levels(student_id))`,
    update: `${ORG} AND sensitivity = ANY (app_student_levels(student_id))`,
    grants: "SELECT, INSERT, UPDATE",
  },
  {
    table: "prior_educational_assessments",
    select: `${ORG} AND ${lv("S2")}`,
    insert: `${ORG} AND ${lv("S2")}`,
    grants: "SELECT, INSERT",
  },
  {
    table: "record_revisions",
    select: `${ORG} AND sensitivity = ANY (app_student_levels(student_id))`,
    insert: `${ORG} AND sensitivity = ANY (app_student_levels(student_id))`,
    grants: "SELECT, INSERT",
  },
  {
    // §3.2: S3M holders with s3.create may create; changing a record (verify, supersede) needs S3.
    table: "external_assessments",
    select: `${ORG} AND ${lv("S3M")}`,
    insert: `${ORG} AND ${lv("S3M")} AND created_by = app_current_user()`,
    update: `${ORG} AND ${lv("S3")}`,
    grants: "SELECT, INSERT, UPDATE",
  },
  {
    // §3.2: INSERT with S3M by the creator of the parent row (same transaction); never readable back without S3.
    table: "external_assessment_contents",
    select: `${ORG} AND ${lv("S3")}`,
    insert: `${ORG} AND ${lv("S3M")} AND EXISTS (SELECT 1 FROM external_assessments ea
      WHERE ea.id = assessment_id AND ea.student_id = external_assessment_contents.student_id
        AND ea.created_by = app_current_user())`,
    update: `${ORG} AND ${lv("S3")}`,
    grants: "SELECT, INSERT, UPDATE",
  },
  {
    table: "external_assessment_documents",
    select: `${ORG} AND ${lv("S3")}`,
    insert: `${ORG} AND ${lv("S3M")} AND EXISTS (SELECT 1 FROM external_assessments ea
      WHERE ea.id = assessment_id AND ea.student_id = external_assessment_documents.student_id
        AND ea.created_by = app_current_user())`,
    grants: "SELECT, INSERT",
  },
  {
    // Teachers read S2; hidden as soon as M2 is withdrawn/conflicting (data-model §3.1). Sharing needs S3.
    table: "shared_recommendations",
    select: `${ORG} AND ${lv("S2")} AND NOT app_student_purpose_blocked(student_id, 'M2_HEALTH_RECORD')`,
    insert: `${ORG} AND ${lv("S3")} AND shared_by = app_current_user()`,
    update: `${ORG} AND ${lv("S3M")}`,
    grants: "SELECT, INSERT, UPDATE",
  },
  {
    // §3.2: an S3 document may be uploaded with S3M by its uploader but is readable only with S3.
    table: "student_documents",
    select: `${ORG} AND sensitivity = ANY (app_student_levels(student_id))`,
    insert: `${ORG} AND uploaded_by = app_current_user() AND (sensitivity = ANY (app_student_levels(student_id))
      OR (sensitivity = 'S3' AND ${lv("S3M")}))`,
    update: `${ORG} AND sensitivity = ANY (app_student_levels(student_id))`,
    grants: "SELECT, INSERT, UPDATE",
  },
  {
    table: "timeline_events",
    select: `${ORG} AND sensitivity = ANY (app_student_levels(student_id))`,
    insert: `${ORG} AND sensitivity = ANY (app_student_levels(student_id))`,
    grants: "SELECT, INSERT",
  },
];

function createPolicies(p: PolicySpec): string {
  const out: string[] = [];
  const roles = "app_user, app_job";
  if (p.all)
    out.push(
      `CREATE POLICY own_rows ON ${p.table} FOR ALL TO ${roles} USING (${p.all}) WITH CHECK (${p.all});`,
    );
  if (p.select)
    out.push(`CREATE POLICY child_read ON ${p.table} FOR SELECT TO ${roles} USING (${p.select});`);
  if (p.insert)
    out.push(`CREATE POLICY child_insert ON ${p.table} FOR INSERT TO ${roles} WITH CHECK (${p.insert});`);
  if (p.update)
    out.push(
      `CREATE POLICY child_update ON ${p.table} FOR UPDATE TO ${roles} USING (${p.update}) WITH CHECK (${p.update});`,
    );
  out.push(`GRANT ${p.grants} ON ${p.table} TO ${roles};`);
  return out.join("\n");
}

function dropPolicies(p: PolicySpec): string {
  return [
    `REVOKE ALL ON ${p.table} FROM app_user, app_job;`,
    ...["own_rows", "child_read", "child_insert", "child_update"].map(
      (n) => `DROP POLICY IF EXISTS ${n} ON ${p.table};`,
    ),
  ].join("\n");
}

const FUNCTIONS = `
  -- Levels of the caller for one child (data-model §3.1). p_apply_consent = false gives the "base" levels used by
  -- the FR-018c exception and by functions that must not depend on consent (teacher contact, consent state).
  CREATE FUNCTION app_student_levels_compute(p_student uuid, p_apply_consent boolean) RETURNS text[]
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

  CREATE FUNCTION app_student_levels(p_student uuid) RETURNS text[]
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT app_student_levels_compute(p_student, true) $$;
  CREATE FUNCTION app_student_base_levels(p_student uuid) RETURNS text[]
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT app_student_levels_compute(p_student, false) $$;

  -- The caller acts in one of the given roles AND really holds it now (membership + role assignment).
  CREATE FUNCTION app_acting_as(p_roles text[]) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT session_user IN ('app_user', 'app_job') AND app_current_role() = ANY (p_roles) AND EXISTS (
      SELECT 1 FROM memberships m JOIN role_assignments ra ON ra.membership_id = m.id
      WHERE m.organization_id = app_current_org() AND m.user_id = app_current_user() AND m.status = 'active'
        AND ra.role = app_current_role() AND ra.revoked_at IS NULL) $$;

  -- Same, and the role covers the given branch (org-wide or that branch).
  CREATE FUNCTION app_acting_in_branch(p_branch uuid, p_roles text[]) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT session_user IN ('app_user', 'app_job') AND app_current_role() = ANY (p_roles) AND EXISTS (
      SELECT 1 FROM memberships m JOIN role_assignments ra ON ra.membership_id = m.id
      JOIN branches b ON b.id = p_branch AND b.organization_id = m.organization_id
      WHERE m.organization_id = app_current_org() AND m.user_id = app_current_user() AND m.status = 'active'
        AND ra.role = app_current_role() AND ra.revoked_at IS NULL
        AND (ra.branch_id IS NULL OR ra.branch_id = p_branch)) $$;

  -- The caller (acting as specialist) has an active assignment with this care role for the child.
  CREATE FUNCTION app_has_care_role(p_student uuid, p_care_role text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT session_user IN ('app_user', 'app_job') AND app_current_role() = 'specialist' AND EXISTS (
      SELECT 1 FROM student_assignments a JOIN memberships m ON m.id = a.membership_id
      WHERE a.student_id = p_student AND a.organization_id = app_current_org() AND a.ends_on IS NULL
        AND a.care_role::text = p_care_role AND m.user_id = app_current_user() AND m.status = 'active') $$;

  -- A guardian is visible when related to at least one child the caller sees at S1.
  CREATE FUNCTION app_guardian_visible(p_guardian uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT EXISTS (SELECT 1 FROM guardian_relationships r
      WHERE r.guardian_id = p_guardian AND r.organization_id = app_current_org()
        AND 'S1' = ANY (app_student_levels(r.student_id))) $$;

  -- A parent (acting as parent) reads the relationship behind their own verified link (FR-027a).
  CREATE FUNCTION app_is_own_parent_link(p_relationship uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT session_user IN ('app_user', 'app_job') AND app_current_role() = 'parent' AND EXISTS (
      SELECT 1 FROM guardian_account_links l JOIN memberships m ON m.id = l.membership_id
      WHERE l.relationship_id = p_relationship AND l.status = 'verified' AND l.organization_id = app_current_org()
        AND m.user_id = app_current_user() AND m.status = 'active') $$;

  -- Purpose withdrawn/conflicting for the child and the caller is neither owner nor the follow-up handler.
  CREATE FUNCTION app_student_purpose_blocked(p_student uuid, p_purpose text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT coalesce(app_current_role(), '') <> 'owner'
      AND consent_state_internal(p_student, p_purpose) IN ('withdrawn', 'conflict')
      AND consent_withdrawal_handler(p_student, p_purpose) IS DISTINCT FROM app_current_user() $$;

  -- Facts loader for the TypeScript twin computeStudentLevels (T028; added in Phase 2B): the application role cannot
  -- read students/assignments/consent under per-child RLS before it knows the levels, so the facts about THE CALLER
  -- and the child are returned here as raw values (no names, no content); the RULE is evaluated in TypeScript
  -- independently of app_student_levels (parity T010). Nothing beyond "not covered" is returned when the caller's
  -- membership/role does not reach the child's current branch.
  CREATE FUNCTION app_student_access_facts(p_student uuid)
  RETURNS TABLE (found boolean, enrollment_status text, membership_active boolean, role_covers_branch boolean,
    care_roles text[], session_valid boolean, parent_link_verified boolean, m1_state text, m2_state text,
    m1_handler boolean, m2_handler boolean)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DECLARE
    v_org uuid := app_current_org();
    v_user uuid := app_current_user();
    v_role text := app_current_role();
    v_branch uuid;
    v_status enrollment_status;
    v_member uuid;
  BEGIN
    IF session_user NOT IN ('app_user', 'app_job') OR v_org IS NULL OR v_user IS NULL OR v_role IS NULL THEN
      RETURN QUERY SELECT false, NULL::text, false, false, '{}'::text[], false, false, 'none', 'none', false, false;
      RETURN;
    END IF;
    SELECT s.current_branch_id, s.enrollment_status INTO v_branch, v_status
      FROM students s WHERE s.id = p_student AND s.organization_id = v_org;
    IF NOT FOUND THEN
      RETURN QUERY SELECT false, NULL::text, false, false, '{}'::text[], false, false, 'none', 'none', false, false;
      RETURN;
    END IF;
    SELECT m.id INTO v_member FROM memberships m JOIN organizations o ON o.id = m.organization_id
      WHERE m.organization_id = v_org AND m.user_id = v_user AND m.status = 'active' AND o.status = 'active';
    IF v_member IS NULL THEN
      RETURN QUERY SELECT true, NULL::text, false, false, '{}'::text[], false, false, 'none', 'none', false, false;
      RETURN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM role_assignments ra WHERE ra.membership_id = v_member AND ra.role = v_role
                   AND ra.revoked_at IS NULL AND (ra.branch_id IS NULL OR ra.branch_id = v_branch)) THEN
      RETURN QUERY SELECT true, NULL::text, true, false, '{}'::text[], false, false, 'none', 'none', false, false;
      RETURN;
    END IF;
    RETURN QUERY SELECT true, v_status::text, true, true,
      coalesce((SELECT array_agg(DISTINCT a.care_role::text) FROM student_assignments a
        WHERE a.student_id = p_student AND a.membership_id = v_member AND a.ends_on IS NULL
          AND a.starts_on <= current_date), '{}'::text[]),
      EXISTS (SELECT 1 FROM sensitive_access_sessions x
        WHERE x.organization_id = v_org AND x.user_id = v_user AND x.student_id = p_student AND x.active_role = v_role
          AND x.ended_at IS NULL AND x.started_at <= now() AND now() < x.expires_at),
      EXISTS (SELECT 1 FROM guardian_account_links l JOIN guardian_relationships r ON r.id = l.relationship_id
        WHERE l.membership_id = v_member AND l.status = 'verified' AND r.student_id = p_student
          AND r.status = 'active' AND r.verification_status = 'verified'),
      consent_state_internal(p_student, 'M1_EDUCATION_RECORD'),
      consent_state_internal(p_student, 'M2_HEALTH_RECORD'),
      consent_withdrawal_handler(p_student, 'M1_EDUCATION_RECORD') IS NOT DISTINCT FROM v_user,
      consent_withdrawal_handler(p_student, 'M2_HEALTH_RECORD') IS NOT DISTINCT FROM v_user;
  END $$;
  REVOKE ALL ON FUNCTION app_student_access_facts(uuid) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION app_student_access_facts(uuid) TO app_user, app_job;

  REVOKE ALL ON FUNCTION app_student_levels(uuid), app_student_base_levels(uuid), app_acting_as(text[]),
    app_acting_in_branch(uuid, text[]), app_has_care_role(uuid, text), app_guardian_visible(uuid),
    app_is_own_parent_link(uuid), app_student_purpose_blocked(uuid, text) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION app_student_levels(uuid), app_student_base_levels(uuid), app_acting_as(text[]),
    app_acting_in_branch(uuid, text[]), app_has_care_role(uuid, text), app_guardian_visible(uuid),
    app_is_own_parent_link(uuid), app_student_purpose_blocked(uuid, text) TO app_user, app_job;

  -- ---------------------------------------------------------------------------------------------------------
  -- System-job maintenance (data-model §3.3): app_job only, tenant context required, one job each, IDs/counts only.
  CREATE FUNCTION students_job_guard() RETURNS uuid
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  BEGIN
    IF session_user <> 'app_job' THEN RAISE EXCEPTION 'not allowed'; END IF;
    IF app_current_org() IS NULL THEN RAISE EXCEPTION 'tenant context required'; END IF;
    RETURN app_current_org();
  END $$;
  REVOKE ALL ON FUNCTION students_job_guard() FROM PUBLIC;

  -- FR-082a: drafts not changed for 7 days are deleted.
  CREATE FUNCTION students_job_purge_drafts() RETURNS integer
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DECLARE v_org uuid := students_job_guard(); n integer;
  BEGIN
    DELETE FROM student_profile_drafts WHERE organization_id = v_org AND expires_at < now();
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
  END $$;

  -- R2-19: pending transfers expire after 14 days.
  CREATE FUNCTION students_job_expire_transfers() RETURNS integer
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DECLARE v_org uuid := students_job_guard(); n integer;
  BEGIN
    UPDATE branch_transfers SET status = 'expired' WHERE organization_id = v_org AND status = 'pending' AND expires_at < now();
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
  END $$;

  -- R2-19 / FR-078 → FR-080: applies one ACCEPTED transfer whose effective date has come: closes the open enrollment,
  -- opens one at the destination, ends assignments that are not kept, moves the child. Returns false if not applicable.
  CREATE FUNCTION students_job_apply_transfer(p_transfer uuid) RETURNS boolean
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DECLARE v_org uuid := students_job_guard(); t branch_transfers; v_open enrollments;
  BEGIN
    SELECT * INTO t FROM branch_transfers WHERE id = p_transfer AND organization_id = v_org FOR UPDATE;
    IF NOT FOUND OR t.status <> 'accepted' OR t.effective_on > current_date THEN RETURN false; END IF;
    PERFORM 1 FROM students WHERE id = t.student_id AND organization_id = v_org FOR UPDATE;
    SELECT * INTO v_open FROM enrollments WHERE student_id = t.student_id AND ends_on IS NULL FOR UPDATE;
    IF FOUND THEN
      UPDATE enrollments SET ends_on = greatest(starts_on, t.effective_on - 1), end_reason_code = 'transfer'
        WHERE id = v_open.id;
      INSERT INTO enrollments (id, organization_id, student_id, branch_id, status, starts_on, created_by)
        VALUES (gen_random_uuid(), v_org, t.student_id, t.to_branch_id, v_open.status,
                greatest(t.effective_on, v_open.starts_on), t.decided_by);
    END IF;
    UPDATE student_assignments SET ends_on = greatest(starts_on, current_date), end_reason_code = 'transferred'
      WHERE student_id = t.student_id AND organization_id = v_org AND ends_on IS NULL
        AND NOT (id = ANY (t.kept_assignment_ids));
    UPDATE students SET current_branch_id = t.to_branch_id, version = version + 1 WHERE id = t.student_id;
    UPDATE branch_transfers SET status = 'applied' WHERE id = t.id;
    RETURN true;
  END $$;

  -- FR-024 / Edge cases: assignments whose member is no longer active or no longer holds a covering role end.
  CREATE FUNCTION students_job_end_invalid_assignments() RETURNS integer
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DECLARE v_org uuid := students_job_guard(); n integer;
  BEGIN
    WITH bad AS (
      SELECT a.id, CASE WHEN m.status <> 'active' THEN 'membership_deactivated' ELSE 'role_revoked' END AS reason
      FROM student_assignments a
      JOIN memberships m ON m.id = a.membership_id
      JOIN students s ON s.id = a.student_id
      WHERE a.organization_id = v_org AND a.ends_on IS NULL AND (m.status <> 'active' OR NOT EXISTS (
        SELECT 1 FROM role_assignments ra WHERE ra.membership_id = a.membership_id AND ra.revoked_at IS NULL
          AND ra.role = CASE WHEN a.care_role IN ('lead_teacher', 'teacher') THEN 'teacher' ELSE 'specialist' END
          AND (ra.branch_id IS NULL OR ra.branch_id = s.current_branch_id))))
    UPDATE student_assignments a SET ends_on = greatest(a.starts_on, current_date), end_reason_code = bad.reason
      FROM bad WHERE a.id = bad.id;
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
  END $$;

  -- FR-018a: open data subject requests due within the warning window (IDs only, for in-app reminders).
  CREATE FUNCTION consent_job_due_requests() RETURNS TABLE (request_id uuid, assignee_user_id uuid)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DECLARE v_org uuid := students_job_guard();
  BEGIN
    RETURN QUERY SELECT d.id, d.assignee_user_id FROM data_subject_requests d
      LEFT JOIN consent_org_settings c ON c.organization_id = d.organization_id
      WHERE d.organization_id = v_org AND d.status NOT IN ('completed', 'rejected')
        AND d.due_on <= current_date + coalesce(c.dsr_warning_days, 7);
  END $$;

  REVOKE ALL ON FUNCTION students_job_purge_drafts(), students_job_expire_transfers(), students_job_apply_transfer(uuid),
    students_job_end_invalid_assignments(), consent_job_due_requests() FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION students_job_purge_drafts(), students_job_expire_transfers(), students_job_apply_transfer(uuid),
    students_job_end_invalid_assignments(), consent_job_due_requests() TO app_job;
`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql.raw(FUNCTIONS).execute(db);
  for (const p of POLICIES) await sql.raw(createPolicies(p)).execute(db);
  // Only ended_at/end_reason of an access-with-reason session may change (the window is fixed at creation).
  await sql`GRANT UPDATE (ended_at, end_reason) ON sensitive_access_sessions TO app_user, app_job`.execute(
    db,
  );
}

export async function down(db: Kysely<unknown>): Promise<void> {
  for (const p of POLICIES) await sql.raw(dropPolicies(p)).execute(db);
  await sql`
    DROP FUNCTION IF EXISTS consent_job_due_requests();
    DROP FUNCTION IF EXISTS students_job_end_invalid_assignments();
    DROP FUNCTION IF EXISTS students_job_apply_transfer(uuid);
    DROP FUNCTION IF EXISTS students_job_expire_transfers();
    DROP FUNCTION IF EXISTS students_job_purge_drafts();
    DROP FUNCTION IF EXISTS students_job_guard();
    DROP FUNCTION IF EXISTS app_student_access_facts(uuid);
    DROP FUNCTION IF EXISTS app_student_purpose_blocked(uuid, text);
    DROP FUNCTION IF EXISTS app_is_own_parent_link(uuid);
    DROP FUNCTION IF EXISTS app_guardian_visible(uuid);
    DROP FUNCTION IF EXISTS app_has_care_role(uuid, text);
    DROP FUNCTION IF EXISTS app_acting_in_branch(uuid, text[]);
    DROP FUNCTION IF EXISTS app_acting_as(text[]);
    DROP FUNCTION IF EXISTS app_student_base_levels(uuid);
    DROP FUNCTION IF EXISTS app_student_levels(uuid);
    DROP FUNCTION IF EXISTS app_student_levels_compute(uuid, boolean);
  `.execute(db);
}
