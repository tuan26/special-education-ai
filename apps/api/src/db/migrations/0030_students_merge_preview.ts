import { type Kysely, sql } from "kysely";

/**
 * Feature 002 T195 — merge with a preview and per-field choices (FR-006, FR-006a; founder D-40, 2026-12-08).
 * Replaces the D-35 merge function of 0026 (earlier migrations are never edited in place):
 *
 * - `students_merge_preview(source, target)`: field states (same / kept / fill / conflict) of the identity fields and of
 *   each development domain, counts of the history that will move (per kind), the relationships and assignments to
 *   review, and a fingerprint of everything the merge depends on. IDs, codes and counts only.
 * - `students_merge(source, target, choices, fingerprint)`: owner / branch manager with S1 on BOTH children (same
 *   organization), both rows locked FOR UPDATE in id order, plan recomputed and compared with the preview's fingerprint
 *   (P0033 when anything changed since the preview), a choice required for every conflicting field (P0034), proposed
 *   fills applied only when kept ticked. Verified health records are never overwritten (every record moves, both kept);
 *   consent records are never merged nor created; assignments move without widening access; the same guardian on both
 *   profiles becomes one relationship with the LOWER verification state (and the stricter status).
 *
 * The old two-argument function is dropped so no caller can merge without a preview.
 */
const UP = `
  DROP FUNCTION IF EXISTS students_merge(uuid, uuid);
  -- Field states of a merge (FR-006a), computed in ONE place for the preview and for the merge itself:
  --   same     — equal values (or both empty)        → nothing to do
  --   kept     — only the kept profile has a value    → kept as is
  --   fill     — the kept profile is empty, the other has a value → proposed fill (the person may untick it)
  --   conflict — both have different values           → the person MUST choose
  -- Identity fields (S1) + one entry per development domain ("domain.<code>"). Internal: no grants.
  CREATE FUNCTION students_merge_state(p_src text, p_dst text) RETURNS text
  LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
    SELECT CASE
      WHEN nullif(btrim(p_src), '') IS NOT DISTINCT FROM nullif(btrim(p_dst), '') THEN 'same'
      WHEN nullif(btrim(p_src), '') IS NULL THEN 'kept'
      WHEN nullif(btrim(p_dst), '') IS NULL THEN 'fill'
      ELSE 'conflict' END $$;
  REVOKE ALL ON FUNCTION students_merge_state(text, text) FROM PUBLIC;

  CREATE FUNCTION students_merge_domain_value(d development_profile_domains) RETURNS text
  LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
    SELECT CASE WHEN d.id IS NOT NULL AND d.data_state = 'has_data'
      THEN jsonb_build_array(d.current_description, d.does_well, d.difficulties)::text END $$;
  REVOKE ALL ON FUNCTION students_merge_domain_value(development_profile_domains) FROM PUBLIC;

  -- The merge plan of (source → target): field states, counts per kind, relationships / assignments to review and a
  -- fingerprint of everything the merge depends on (any change after the preview changes it). IDs and codes only.
  CREATE FUNCTION students_merge_plan_internal(p_org uuid, p_source uuid, p_target uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DECLARE
    s students; t students; sd student_details; td student_details;
    v_fields jsonb := '{}'; v_counts jsonb := '{}'; v_guardians jsonb; v_assign jsonb; v_fp text; r record;
  BEGIN
    SELECT * INTO s FROM students WHERE id = p_source AND organization_id = p_org;
    SELECT * INTO t FROM students WHERE id = p_target AND organization_id = p_org;
    SELECT * INTO sd FROM student_details WHERE student_id = p_source AND organization_id = p_org;
    SELECT * INTO td FROM student_details WHERE student_id = p_target AND organization_id = p_org;
    v_fields := jsonb_build_object(
      'full_name', students_merge_state(s.full_name, t.full_name),
      'preferred_name', students_merge_state(s.preferred_name, t.preferred_name),
      'date_of_birth', students_merge_state(sd.date_of_birth::text || '/' || sd.dob_precision,
                                            td.date_of_birth::text || '/' || td.dob_precision),
      'gender', students_merge_state(nullif(sd.gender, 'unspecified'), nullif(td.gender, 'unspecified')),
      'home_language', students_merge_state(sd.home_language, td.home_language),
      'group_label', students_merge_state(sd.group_label, td.group_label),
      'admin_note', students_merge_state(sd.admin_note, td.admin_note));
    FOR r IN
      SELECT c.code,
             students_merge_state(students_merge_domain_value(m), students_merge_domain_value(k)) AS st
        FROM development_domains c
        LEFT JOIN development_profile_domains m ON m.student_id = p_source AND m.domain_code = c.code
        LEFT JOIN development_profile_domains k ON k.student_id = p_target AND k.domain_code = c.code
        WHERE m.id IS NOT NULL OR k.id IS NOT NULL
        ORDER BY c.code
    LOOP
      v_fields := v_fields || jsonb_build_object('domain.' || r.code, r.st);
    END LOOP;

    v_counts := jsonb_build_object(
      'guardianRelationships', (SELECT count(*) FROM guardian_relationships WHERE organization_id = p_org AND student_id = p_source),
      'consentRecords', (SELECT count(*) FROM consent_records WHERE organization_id = p_org AND student_id = p_source),
      'dataRequests', (SELECT count(*) FROM data_subject_requests WHERE organization_id = p_org AND student_id = p_source),
      'documents', (SELECT count(*) FROM student_documents WHERE organization_id = p_org AND student_id = p_source),
      'externalAssessments', (SELECT count(*) FROM external_assessments WHERE organization_id = p_org AND student_id = p_source),
      'verifiedExternalAssessments', (SELECT count(*) FROM external_assessments WHERE organization_id = p_org
                                       AND student_id = p_source AND verification_status IN ('verified', 'superseded')),
      'priorAssessments', (SELECT count(*) FROM prior_educational_assessments WHERE organization_id = p_org AND student_id = p_source),
      'profileItems', (SELECT count(*) FROM student_profile_items WHERE organization_id = p_org AND student_id = p_source),
      'timelineEvents', (SELECT count(*) FROM timeline_events WHERE organization_id = p_org AND student_id = p_source),
      'assignments', (SELECT count(*) FROM student_assignments WHERE organization_id = p_org AND student_id = p_source));

    -- Relationships of the merged profile that are still open: moved as they are, or merged into the kept one
    -- (same person) keeping the LOWER verification state and the stricter status.
    SELECT coalesce(jsonb_agg(jsonb_build_object(
             'relationshipId', g.id,
             'outcome', CASE WHEN k.id IS NULL THEN 'move' ELSE 'merge' END,
             'verificationLowered', k.id IS NOT NULL AND k.verification_status = 'verified'
                                    AND g.verification_status = 'unverified',
             'restrictionKept', k.id IS NOT NULL AND k.status = 'active' AND g.status = 'restricted')
             ORDER BY g.created_at, g.id), '[]')
      INTO v_guardians
      FROM guardian_relationships g
      LEFT JOIN guardian_relationships k ON k.student_id = p_target AND k.guardian_id = g.guardian_id AND k.status <> 'ended'
      WHERE g.organization_id = p_org AND g.student_id = p_source AND g.status <> 'ended';

    -- Open assignments of the merged profile: moved, or ended because the kept profile already has the same person
    -- in the same role / a lead in that role, or because the person has no role in the kept profile's branch (a
    -- merge never widens access).
    SELECT coalesce(jsonb_agg(jsonb_build_object('assignmentId', a.id, 'outcome',
             CASE
               WHEN EXISTS (SELECT 1 FROM student_assignments k WHERE k.student_id = p_target AND k.ends_on IS NULL
                            AND k.membership_id = a.membership_id AND k.care_role = a.care_role) THEN 'duplicate'
               WHEN a.care_role IN ('lead_teacher', 'lead_specialist')
                    AND EXISTS (SELECT 1 FROM student_assignments k WHERE k.student_id = p_target AND k.ends_on IS NULL
                                AND k.care_role = a.care_role) THEN 'second_lead'
               WHEN NOT EXISTS (SELECT 1 FROM role_assignments ra WHERE ra.membership_id = a.membership_id
                                AND ra.revoked_at IS NULL
                                AND ra.role = CASE WHEN a.care_role IN ('lead_teacher', 'teacher') THEN 'teacher'
                                                   ELSE 'specialist' END
                                AND (ra.branch_id IS NULL OR ra.branch_id = t.current_branch_id)) THEN 'no_role_in_branch'
               ELSE 'move' END) ORDER BY a.created_at, a.id), '[]')
      INTO v_assign
      FROM student_assignments a
      WHERE a.organization_id = p_org AND a.student_id = p_source AND a.ends_on IS NULL;

    SELECT md5(concat_ws('|',
      s.version, t.version, sd.version, td.version, s.enrollment_status, t.enrollment_status, t.current_branch_id,
      (SELECT string_agg(concat_ws(':', id, version, status, verification_status), ',' ORDER BY id)
         FROM guardian_relationships WHERE student_id IN (p_source, p_target)),
      (SELECT string_agg(concat_ws(':', id, ends_on), ',' ORDER BY id)
         FROM student_assignments WHERE student_id IN (p_source, p_target)),
      (SELECT string_agg(concat_ws(':', id, version), ',' ORDER BY id)
         FROM development_profile_domains WHERE student_id IN (p_source, p_target)),
      (SELECT string_agg(concat_ws(':', id, verification_status), ',' ORDER BY id)
         FROM external_assessments WHERE student_id IN (p_source, p_target)),
      v_counts::text))
      INTO v_fp;
    RETURN jsonb_build_object('fingerprint', v_fp, 'fields', v_fields, 'counts', v_counts,
                              'guardians', v_guardians, 'assignments', v_assign);
  END $$;
  REVOKE ALL ON FUNCTION students_merge_plan_internal(uuid, uuid, uuid) FROM PUBLIC;

  -- Caller checks shared by the preview and the merge (owner / branch manager with S1 on BOTH children, same
  -- organization). Returns the organization. Internal: no grants.
  CREATE FUNCTION students_merge_guard(p_source uuid, p_target uuid) RETURNS uuid
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DECLARE v_org uuid := app_current_org();
  BEGIN
    IF session_user <> 'app_user' OR v_org IS NULL OR app_current_user() IS NULL
       OR NOT app_acting_as(ARRAY['owner', 'branch_manager']) THEN
      RAISE EXCEPTION 'not permitted' USING ERRCODE = '42501';
    END IF;
    IF p_source IS NULL OR p_target IS NULL OR p_source = p_target THEN
      RAISE EXCEPTION 'merge_not_allowed' USING ERRCODE = 'P0030';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM students WHERE id = p_source AND organization_id = v_org)
       OR NOT EXISTS (SELECT 1 FROM students WHERE id = p_target AND organization_id = v_org)
       OR NOT ('S1' = ANY (app_student_base_levels(p_source))) OR NOT ('S1' = ANY (app_student_base_levels(p_target))) THEN
      RAISE EXCEPTION 'not permitted' USING ERRCODE = '42501';
    END IF;
    IF EXISTS (SELECT 1 FROM students WHERE id IN (p_source, p_target) AND enrollment_status = 'merged') THEN
      RAISE EXCEPTION 'merge_not_allowed' USING ERRCODE = 'P0030';
    END IF;
    RETURN v_org;
  END $$;
  REVOKE ALL ON FUNCTION students_merge_guard(uuid, uuid) FROM PUBLIC;

  -- Preview (read only): the plan above for a caller allowed to merge.
  CREATE FUNCTION students_merge_preview(p_source uuid, p_target uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  BEGIN
    RETURN students_merge_plan_internal(students_merge_guard(p_source, p_target), p_source, p_target);
  END $$;
  REVOKE ALL ON FUNCTION students_merge_preview(uuid, uuid) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION students_merge_preview(uuid, uuid) TO app_user;

  -- Merge (FR-006, FR-006a). p_choices: field → 'source' | 'target'. Every "conflict" field needs a choice; a "fill"
  -- field is filled only with 'source' (the API sends 'source' for each proposal the person kept ticked).
  -- p_fingerprint: the preview's; both children are locked (FOR UPDATE, ordered by id) and the plan is recomputed —
  -- any change since the preview raises P0033. Raises also P0030 (same child / already merged), P0034 (missing
  -- choice, DETAIL = field name), 42501. Returns counts and field names only (never values).
  CREATE FUNCTION students_merge(p_source uuid, p_target uuid, p_choices jsonb, p_fingerprint text) RETURNS jsonb
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DECLARE
    v_org uuid;
    v_user uuid := app_current_user();
    s students; t students;
    v_plan jsonb; v_fields jsonb; f record; v_take text[] := '{}'; v_applied jsonb := '{}';
    n integer; v_out jsonb := '{}';
  BEGIN
    v_org := students_merge_guard(p_source, p_target);
    -- Lock both children in a fixed order (no deadlock between two concurrent merges), then re-check.
    PERFORM 1 FROM students WHERE id IN (p_source, p_target) AND organization_id = v_org ORDER BY id FOR UPDATE;
    SELECT * INTO s FROM students WHERE id = p_source AND organization_id = v_org;
    SELECT * INTO t FROM students WHERE id = p_target AND organization_id = v_org;
    IF s.enrollment_status = 'merged' OR t.enrollment_status = 'merged' THEN
      RAISE EXCEPTION 'merge_not_allowed' USING ERRCODE = 'P0030';
    END IF;
    v_plan := students_merge_plan_internal(v_org, p_source, p_target);
    IF p_fingerprint IS NULL OR v_plan ->> 'fingerprint' IS DISTINCT FROM p_fingerprint THEN
      RAISE EXCEPTION 'merge_preview_stale' USING ERRCODE = 'P0033';
    END IF;
    v_fields := v_plan -> 'fields';
    FOR f IN SELECT key, value #>> '{}' AS st FROM jsonb_each(v_fields) LOOP
      IF f.st = 'conflict' AND coalesce(p_choices ->> f.key, '') NOT IN ('source', 'target') THEN
        RAISE EXCEPTION 'merge_choice_required' USING ERRCODE = 'P0034', DETAIL = f.key;
      END IF;
      IF f.st IN ('conflict', 'fill') THEN
        v_applied := v_applied || jsonb_build_object(f.key, coalesce(p_choices ->> f.key, 'target'));
        IF p_choices ->> f.key = 'source' THEN v_take := array_append(v_take, f.key); END IF;
      END IF;
    END LOOP;
    PERFORM app_maintenance_open('merge');

    -- Identity fields chosen from the merged profile (name_search / birth_month travel with their source value).
    IF 'full_name' = ANY (v_take) THEN
      UPDATE students SET full_name = s.full_name, name_search = s.name_search WHERE id = p_target;
    END IF;
    IF 'preferred_name' = ANY (v_take) THEN
      UPDATE students SET preferred_name = s.preferred_name WHERE id = p_target;
    END IF;
    IF 'date_of_birth' = ANY (v_take) THEN
      UPDATE students SET birth_month = s.birth_month WHERE id = p_target;
      UPDATE student_details k SET date_of_birth = m.date_of_birth, dob_precision = m.dob_precision
        FROM student_details m WHERE k.student_id = p_target AND m.student_id = p_source;
    END IF;
    UPDATE student_details k SET
        gender = CASE WHEN 'gender' = ANY (v_take) THEN m.gender ELSE k.gender END,
        home_language = CASE WHEN 'home_language' = ANY (v_take) THEN m.home_language ELSE k.home_language END,
        group_label = CASE WHEN 'group_label' = ANY (v_take) THEN m.group_label ELSE k.group_label END,
        admin_note = CASE WHEN 'admin_note' = ANY (v_take) THEN m.admin_note ELSE k.admin_note END,
        updated_by = v_user, version = k.version + 1
      FROM student_details m
      WHERE k.student_id = p_target AND m.student_id = p_source
        AND v_take && ARRAY['date_of_birth', 'gender', 'home_language', 'group_label', 'admin_note'];

    -- Guardians: the same person on both profiles becomes ONE open relationship (the kept profile's), with the lower
    -- verification state and the stricter status; the duplicate is moved as "ended" (its consent records keep
    -- pointing to it, unchanged). Only one primary contact stays.
    UPDATE guardian_relationships k SET verification_status = 'unverified', verified_by = NULL, verified_at = NULL,
           verification_method = NULL, evidence_types = '{}', verification_note = NULL, version = k.version + 1
      FROM guardian_relationships g
      WHERE k.organization_id = v_org AND k.student_id = p_target AND k.status <> 'ended'
        AND k.verification_status = 'verified'
        AND g.student_id = p_source AND g.guardian_id = k.guardian_id AND g.status <> 'ended'
        AND g.verification_status = 'unverified';
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('verificationLowered', n);
    UPDATE guardian_relationships k SET status = 'restricted', restriction_reason_code = g.restriction_reason_code,
           restriction_note = g.restriction_note, is_primary_contact = false, version = k.version + 1
      FROM guardian_relationships g
      WHERE k.organization_id = v_org AND k.student_id = p_target AND k.status = 'active'
        AND g.student_id = p_source AND g.guardian_id = k.guardian_id AND g.status = 'restricted';
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('restrictionKept', n);
    UPDATE guardian_relationships g SET status = 'ended', ends_on = greatest(g.starts_on, current_date),
           is_primary_contact = false, version = g.version + 1
      WHERE g.organization_id = v_org AND g.student_id = p_source AND g.status <> 'ended'
        AND EXISTS (SELECT 1 FROM guardian_relationships k WHERE k.student_id = p_target
                    AND k.guardian_id = g.guardian_id AND k.status <> 'ended');
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('guardiansMerged', n);
    IF EXISTS (SELECT 1 FROM guardian_relationships WHERE student_id = p_target AND is_primary_contact AND status = 'active') THEN
      UPDATE guardian_relationships SET is_primary_contact = false
        WHERE organization_id = v_org AND student_id = p_source AND is_primary_contact;
    END IF;
    -- Parent links of moved relationships must be verified again for the kept profile (T051).
    UPDATE guardian_account_links l SET status = 'pending', verified_by = NULL, verified_at = NULL, version = l.version + 1
      FROM guardian_relationships g
      WHERE g.id = l.relationship_id AND g.organization_id = v_org AND g.student_id = p_source AND l.status = 'verified';
    UPDATE guardian_relationships SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('guardianRelationships', n);

    -- Consent records are never merged nor created: each moves as it is (guardian, purposes, form version).
    UPDATE consent_records SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('consentRecords', n);
    UPDATE data_subject_requests SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('dataRequests', n);

    -- Health records: every record moves with its verification, source and author; nothing is overwritten (a
    -- verified record of each profile is kept side by side).
    UPDATE student_documents SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('documents', n);
    UPDATE external_assessments SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('externalAssessments', n);
    UPDATE external_assessment_contents SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    UPDATE external_assessment_documents SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    UPDATE shared_recommendations SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    UPDATE prior_educational_assessments SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('priorAssessments', n);

    -- Development profile: items move. One row per domain: the person's choice decides ("domain.<code>"); a row
    -- not taken stays readable on the read-only merged profile.
    UPDATE student_profile_items SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('profileItems', n);
    UPDATE development_profile_domains k SET data_state = m.data_state, current_description = m.current_description,
           does_well = m.does_well, difficulties = m.difficulties, source_code = m.source_code,
           recorded_on = m.recorded_on, updated_by = v_user, version = k.version + 1
      FROM development_profile_domains m
      WHERE k.organization_id = v_org AND k.student_id = p_target AND m.student_id = p_source
        AND m.domain_code = k.domain_code AND ('domain.' || k.domain_code) = ANY (v_take);
    UPDATE development_profile_domains m SET student_id = p_target
      WHERE m.organization_id = v_org AND m.student_id = p_source
        AND NOT EXISTS (SELECT 1 FROM development_profile_domains k WHERE k.student_id = p_target
                        AND k.domain_code = m.domain_code)
        AND (v_fields ->> ('domain.' || m.domain_code) = 'same' OR ('domain.' || m.domain_code) = ANY (v_take));
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('profileDomains', n);
    -- Section states follow the items that moved: a section with items on the merged profile has data now.
    UPDATE student_profile_section_states k SET state = m.state, confirmed_by = m.confirmed_by, updated_at = now()
      FROM student_profile_section_states m
      WHERE k.organization_id = v_org AND k.student_id = p_target AND m.student_id = p_source
        AND m.section_code = k.section_code AND k.state <> 'has_data'
        AND (m.state = 'has_data' OR (k.state IN ('unknown', 'not_assessed') AND m.state NOT IN ('unknown', 'not_assessed')));
    UPDATE student_profile_section_states m SET student_id = p_target
      WHERE m.organization_id = v_org AND m.student_id = p_source
        AND NOT EXISTS (SELECT 1 FROM student_profile_section_states k WHERE k.student_id = p_target
                        AND k.section_code = m.section_code);
    UPDATE record_revisions SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    UPDATE timeline_events SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('timelineEvents', n);

    -- Assignments move without widening access: the same person in the same role is kept once, a second lead ends,
    -- and a person without a role in the kept profile's branch ends ('transferred').
    UPDATE student_assignments a SET ends_on = greatest(a.starts_on, current_date), end_reason_code = 'manual',
           ended_by = v_user
      WHERE a.organization_id = v_org AND a.student_id = p_source AND a.ends_on IS NULL
        AND EXISTS (SELECT 1 FROM student_assignments k WHERE k.student_id = p_target AND k.ends_on IS NULL
                    AND (k.membership_id = a.membership_id AND k.care_role = a.care_role
                         OR (k.care_role = a.care_role AND a.care_role IN ('lead_teacher', 'lead_specialist'))));
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('assignmentsEnded', n);
    UPDATE student_assignments a SET ends_on = greatest(a.starts_on, current_date), end_reason_code = 'transferred',
           ended_by = v_user
      WHERE a.organization_id = v_org AND a.student_id = p_source AND a.ends_on IS NULL
        AND NOT EXISTS (SELECT 1 FROM role_assignments ra WHERE ra.membership_id = a.membership_id
                        AND ra.revoked_at IS NULL
                        AND ra.role = CASE WHEN a.care_role IN ('lead_teacher', 'teacher') THEN 'teacher' ELSE 'specialist' END
                        AND (ra.branch_id IS NULL OR ra.branch_id = t.current_branch_id));
    GET DIAGNOSTICS n = ROW_COUNT;
    v_out := jsonb_set(v_out, '{assignmentsEnded}', to_jsonb((v_out ->> 'assignmentsEnded')::int + n));
    UPDATE student_assignments SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('assignments', n);

    -- Access sessions end and move (history); throttle marks of the merged child are dropped.
    UPDATE sensitive_access_sessions SET ended_at = now(), end_reason = 'switched_student'
      WHERE organization_id = v_org AND student_id = p_source AND ended_at IS NULL;
    UPDATE sensitive_access_sessions SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    DELETE FROM student_view_marks WHERE organization_id = v_org AND student_id = p_source;

    -- The merged profile: pending transfer cancelled, open enrollment closed, photo moved if the kept child has none.
    UPDATE branch_transfers SET status = 'cancelled', decided_by = v_user, decided_at = now()
      WHERE organization_id = v_org AND student_id = p_source AND status IN ('pending', 'accepted');
    UPDATE enrollments SET ends_on = greatest(starts_on, current_date), end_reason_code = 'merged'
      WHERE organization_id = v_org AND student_id = p_source AND ends_on IS NULL;
    IF t.photo_file_id IS NULL AND s.photo_file_id IS NOT NULL THEN
      UPDATE students SET photo_file_id = s.photo_file_id WHERE id = p_target;
    END IF;
    UPDATE students SET enrollment_status = 'merged', merged_into_id = p_target, photo_file_id = NULL,
           version = version + 1 WHERE id = p_source;
    UPDATE students SET version = version + 1 WHERE id = p_target;

    PERFORM app_maintenance_close();
    RETURN jsonb_build_object('moved', v_out, 'fields', v_applied);
  END $$;
  REVOKE ALL ON FUNCTION students_merge(uuid, uuid, jsonb, text) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION students_merge(uuid, uuid, jsonb, text) TO app_user;
`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql.raw(UP).execute(db);
}

/** Back to the D-35 function of 0026 (verbatim). */
const DOWN = `
  DROP FUNCTION IF EXISTS students_merge(uuid, uuid, jsonb, text);
  DROP FUNCTION IF EXISTS students_merge_preview(uuid, uuid);
  DROP FUNCTION IF EXISTS students_merge_guard(uuid, uuid);
  DROP FUNCTION IF EXISTS students_merge_plan_internal(uuid, uuid, uuid);
  DROP FUNCTION IF EXISTS students_merge_domain_value(development_profile_domains);
  DROP FUNCTION IF EXISTS students_merge_state(text, text);
  -- 2. Merge (FR-006) -------------------------------------------------------------------------------------------
  -- Returns counts of moved rows per kind (no IDs of other children, no content). Raises:
  --   P0030 merge_not_allowed (same child / one of them already merged), 42501 not permitted.
  CREATE FUNCTION students_merge(p_source uuid, p_target uuid) RETURNS jsonb
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DECLARE
    v_org uuid := app_current_org();
    v_user uuid := app_current_user();
    s students; t students;
    n integer; v_out jsonb := '{}';
  BEGIN
    IF session_user <> 'app_user' OR v_org IS NULL OR v_user IS NULL
       OR NOT app_acting_as(ARRAY['owner', 'branch_manager']) THEN
      RAISE EXCEPTION 'not permitted' USING ERRCODE = '42501';
    END IF;
    IF p_source IS NULL OR p_target IS NULL OR p_source = p_target THEN
      RAISE EXCEPTION 'merge_not_allowed' USING ERRCODE = 'P0030';
    END IF;
    IF NOT ('S1' = ANY (app_student_base_levels(p_source))) OR NOT ('S1' = ANY (app_student_base_levels(p_target))) THEN
      RAISE EXCEPTION 'not permitted' USING ERRCODE = '42501';
    END IF;
    -- Lock both children in a fixed order (no deadlock between two concurrent merges).
    PERFORM 1 FROM students WHERE id IN (p_source, p_target) AND organization_id = v_org ORDER BY id FOR UPDATE;
    SELECT * INTO s FROM students WHERE id = p_source AND organization_id = v_org;
    SELECT * INTO t FROM students WHERE id = p_target AND organization_id = v_org;
    IF s.id IS NULL OR t.id IS NULL THEN RAISE EXCEPTION 'not permitted' USING ERRCODE = '42501'; END IF;
    IF s.enrollment_status = 'merged' OR t.enrollment_status = 'merged' THEN
      RAISE EXCEPTION 'merge_not_allowed' USING ERRCODE = 'P0030';
    END IF;
    PERFORM app_maintenance_open('merge');

    -- Guardians: a guardian already related to the kept child keeps that relationship; the duplicate one is moved
    -- as "ended" (its consent records still point to it). Only one primary contact stays.
    UPDATE guardian_relationships g SET status = 'ended', ends_on = greatest(g.starts_on, current_date),
           is_primary_contact = false, version = g.version + 1
      WHERE g.organization_id = v_org AND g.student_id = p_source AND g.status <> 'ended'
        AND EXISTS (SELECT 1 FROM guardian_relationships k WHERE k.student_id = p_target
                    AND k.guardian_id = g.guardian_id AND k.status <> 'ended');
    IF EXISTS (SELECT 1 FROM guardian_relationships WHERE student_id = p_target AND is_primary_contact AND status = 'active') THEN
      UPDATE guardian_relationships SET is_primary_contact = false
        WHERE organization_id = v_org AND student_id = p_source AND is_primary_contact;
    END IF;
    -- Parent links of moved relationships must be verified again for the kept profile (T051).
    UPDATE guardian_account_links l SET status = 'pending', verified_by = NULL, verified_at = NULL, version = l.version + 1
      FROM guardian_relationships g
      WHERE g.id = l.relationship_id AND g.organization_id = v_org AND g.student_id = p_source AND l.status = 'verified';
    UPDATE guardian_relationships SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('guardianRelationships', n);

    UPDATE consent_records SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('consentRecords', n);
    UPDATE data_subject_requests SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('dataRequests', n);

    -- Health records, their content / documents and shared recommendations.
    UPDATE student_documents SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('documents', n);
    UPDATE external_assessments SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('externalAssessments', n);
    UPDATE external_assessment_contents SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    UPDATE external_assessment_documents SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    UPDATE shared_recommendations SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    UPDATE prior_educational_assessments SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('priorAssessments', n);

    -- Development profile: items move; one row per domain / section, so for a domain the kept child already has,
    -- the merged child's content fills it only when the kept row has no data (otherwise the kept row wins and the
    -- merged row stays readable on the read-only merged profile).
    UPDATE student_profile_items SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('profileItems', n);
    UPDATE development_profile_domains k SET data_state = m.data_state, current_description = m.current_description,
           does_well = m.does_well, difficulties = m.difficulties, source_code = m.source_code,
           recorded_on = m.recorded_on, updated_by = v_user, version = k.version + 1
      FROM development_profile_domains m
      WHERE k.organization_id = v_org AND k.student_id = p_target AND m.student_id = p_source
        AND m.domain_code = k.domain_code AND k.data_state <> 'has_data' AND m.data_state = 'has_data';
    UPDATE development_profile_domains m SET student_id = p_target
      WHERE m.organization_id = v_org AND m.student_id = p_source
        AND NOT EXISTS (SELECT 1 FROM development_profile_domains k WHERE k.student_id = p_target
                        AND k.domain_code = m.domain_code);
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('profileDomains', n);
    UPDATE student_profile_section_states k SET state = m.state,
           confirmed_by = m.confirmed_by, updated_at = now()
      FROM student_profile_section_states m
      WHERE k.organization_id = v_org AND k.student_id = p_target AND m.student_id = p_source
        AND m.section_code = k.section_code AND k.state IN ('unknown', 'not_assessed')
        AND m.state NOT IN ('unknown', 'not_assessed');
    UPDATE student_profile_section_states m SET student_id = p_target
      WHERE m.organization_id = v_org AND m.student_id = p_source
        AND NOT EXISTS (SELECT 1 FROM student_profile_section_states k WHERE k.student_id = p_target
                        AND k.section_code = m.section_code);
    UPDATE record_revisions SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    UPDATE timeline_events SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('timelineEvents', n);

    -- Assignments: duplicates of an assignment the kept child already has (or a second lead) end, then all move.
    UPDATE student_assignments a SET ends_on = greatest(a.starts_on, current_date), end_reason_code = 'manual',
           ended_by = v_user
      WHERE a.organization_id = v_org AND a.student_id = p_source AND a.ends_on IS NULL
        AND EXISTS (SELECT 1 FROM student_assignments k WHERE k.student_id = p_target AND k.ends_on IS NULL
                    AND (k.membership_id = a.membership_id AND k.care_role = a.care_role
                         OR (k.care_role = a.care_role AND a.care_role IN ('lead_teacher', 'lead_specialist'))));
    UPDATE student_assignments SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    GET DIAGNOSTICS n = ROW_COUNT; v_out := v_out || jsonb_build_object('assignments', n);

    -- Access sessions end and move (history); throttle marks of the merged child are dropped.
    UPDATE sensitive_access_sessions SET ended_at = now(), end_reason = 'switched_student'
      WHERE organization_id = v_org AND student_id = p_source AND ended_at IS NULL;
    UPDATE sensitive_access_sessions SET student_id = p_target WHERE organization_id = v_org AND student_id = p_source;
    DELETE FROM student_view_marks WHERE organization_id = v_org AND student_id = p_source;

    -- The merged profile: pending transfer cancelled, open enrollment closed, photo moved if the kept child has none.
    UPDATE branch_transfers SET status = 'cancelled', decided_by = v_user, decided_at = now()
      WHERE organization_id = v_org AND student_id = p_source AND status IN ('pending', 'accepted');
    UPDATE enrollments SET ends_on = greatest(starts_on, current_date), end_reason_code = 'merged'
      WHERE organization_id = v_org AND student_id = p_source AND ends_on IS NULL;
    IF t.photo_file_id IS NULL AND s.photo_file_id IS NOT NULL THEN
      UPDATE students SET photo_file_id = s.photo_file_id WHERE id = p_target;
    END IF;
    UPDATE students SET enrollment_status = 'merged', merged_into_id = p_target, photo_file_id = NULL,
           version = version + 1 WHERE id = p_source;
    UPDATE students SET version = version + 1 WHERE id = p_target;

    PERFORM app_maintenance_close();
    RETURN v_out;
  END $$;
  REVOKE ALL ON FUNCTION students_merge(uuid, uuid) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION students_merge(uuid, uuid) TO app_user;
`;

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql.raw(DOWN).execute(db);
}
