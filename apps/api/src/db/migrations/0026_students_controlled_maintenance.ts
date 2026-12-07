import { type Kysely, sql } from "kysely";

/**
 * Feature 002 — controlled maintenance functions (founder D-35 and D-36, 2026-12-06; FR-006, FR-063, FR-064,
 * FR-078 → FR-080). New migration: 0014–0025 are never edited in place.
 *
 * 1. Maintenance window. Append-only / immutable guards (timeline, revisions, prior assessments, consent records,
 *    verified external assessments) may be passed ONLY inside one of the narrow SECURITY DEFINER functions below. The
 *    function opens a window for ITS OWN transaction (row in `maintenance_windows`, a table no application role can
 *    read or write) and closes it before returning; `app_maintenance_active()` is what the guards check. A session
 *    cannot forge it (setting a GUC is not enough).
 * 2. `students_merge(source, target)` — FR-006: moves ALL child data of the source to the kept profile; the source
 *    becomes `merged` (read-only, "Đã gộp vào [mã]"). Owner / branch manager with S1 on BOTH children.
 * 3. `students_delete_mistaken(student)` — FR-064: hard delete of a profile created by mistake ≤ 7 days, without
 *    consent, records, documents or data from other features. Owner / branch manager with S1.
 * 4. `imports_undo_created_student(student, batch)` — FR-063: removes a child created by an import batch being undone,
 *    only from the import undo job (app_job + the importer's signed role), only while the child has no data added
 *    after the import. Returns false (changes nothing) when it has.
 * 5. Mapping templates may be deleted (FR-057): DELETE grant + policy (organization, import roles).
 * 6. Expired export cleanup (001 + 002 exports): platform functions listing expired export files and marking them
 *    deleted; the worker deletes the stored content in between (idempotent).
 * 7. Branch transfers (US10): one internal apply routine (adds the timeline event, returns the number of linked parent
 *    accounts that need a parent role at the destination — FR-079 reminder), used by the existing tenant job
 *    function, by `students_apply_transfer` (decider in the API: accept / direct transfer due today) and by the daily
 *    platform job `students_platform_transfers_daily()` (expire pending after 14 days, apply accepted transfers due).
 *
 * Every function: one child (or one transfer) in the caller's organization, guards re-checked inside, returns IDs /
 * counts only (never names or content). Audit is written by the TypeScript caller (IDs / codes only).
 */
const ORIGINAL_GUARDS = `
  CREATE OR REPLACE FUNCTION append_only_guard() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME; END $$;
  CREATE OR REPLACE FUNCTION consent_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN RAISE EXCEPTION 'consent records are immutable'; END $$;
  CREATE OR REPLACE FUNCTION ea_contents_immutable() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  BEGIN
    IF EXISTS (SELECT 1 FROM external_assessments WHERE id = OLD.assessment_id
               AND verification_status IN ('verified', 'superseded')) THEN
      RAISE EXCEPTION 'content of a verified external assessment is immutable' USING ERRCODE = 'P0025';
    END IF;
    RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
  END $$;
`;

/** ea_verifier_guard body with an optional maintenance bypass in front (the rest is 0018 unchanged). */
const eaVerifierGuard = (bypass: boolean) => `
  CREATE OR REPLACE FUNCTION ea_verifier_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DECLARE v_required boolean;
  BEGIN
    ${
      bypass
        ? `IF app_maintenance_active() AND NEW.organization_id = OLD.organization_id
       AND NEW.verification_status = OLD.verification_status THEN RETURN NEW; END IF;`
        : ""
    }
    IF OLD.verification_status IN ('verified', 'superseded') THEN
      IF NEW.record_type IS DISTINCT FROM OLD.record_type OR NEW.specialty IS DISTINCT FROM OLD.specialty
         OR NEW.facility_name IS DISTINCT FROM OLD.facility_name OR NEW.facility_type IS DISTINCT FROM OLD.facility_type
         OR NEW.examined_on IS DISTINCT FROM OLD.examined_on OR NEW.provided_by IS DISTINCT FROM OLD.provided_by
         OR NEW.verified_by IS DISTINCT FROM OLD.verified_by OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
         OR NEW.verification_document_type IS DISTINCT FROM OLD.verification_document_type
         OR NEW.verification_note IS DISTINCT FROM OLD.verification_note
         OR NEW.corrects_id IS DISTINCT FROM OLD.corrects_id OR NEW.created_by IS DISTINCT FROM OLD.created_by
         OR NEW.student_id IS DISTINCT FROM OLD.student_id OR NEW.organization_id IS DISTINCT FROM OLD.organization_id
         OR (OLD.verification_status = 'superseded' AND NEW.verification_status <> 'superseded')
         OR (OLD.verification_status = 'verified' AND NEW.verification_status NOT IN ('verified', 'superseded')) THEN
        RAISE EXCEPTION 'verified external assessments are immutable' USING ERRCODE = 'P0025';
      END IF;
      RETURN NEW;
    END IF;
    IF NEW.verification_status = 'verified' THEN
      SELECT second_verifier_required INTO v_required FROM student_org_settings WHERE organization_id = NEW.organization_id;
      IF coalesce(v_required, true) AND NEW.verified_by = NEW.created_by THEN
        RAISE EXCEPTION 'second_verifier_required' USING ERRCODE = 'P0026';
      END IF;
    END IF;
    RETURN NEW;
  END $$;
`;

const ORIGINAL_APPLY = `
  CREATE OR REPLACE FUNCTION students_job_apply_transfer(p_transfer uuid) RETURNS boolean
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
`;

const UP = `
  -- 1. Maintenance window --------------------------------------------------------------------------------------
  CREATE TABLE maintenance_windows (
    xact xid8 PRIMARY KEY,
    op text NOT NULL CHECK (op IN ('merge', 'delete_mistaken', 'import_undo')),
    opened_at timestamptz NOT NULL DEFAULT now()
  );
  ALTER TABLE maintenance_windows ENABLE ROW LEVEL SECURITY;
  ALTER TABLE maintenance_windows FORCE ROW LEVEL SECURITY;
  CREATE POLICY owner_access ON maintenance_windows FOR ALL TO app_owner USING (true) WITH CHECK (true);
  REVOKE ALL ON maintenance_windows FROM PUBLIC;

  CREATE FUNCTION app_maintenance_active() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT EXISTS (SELECT 1 FROM maintenance_windows WHERE xact = pg_current_xact_id()) $$;
  REVOKE ALL ON FUNCTION app_maintenance_active() FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION app_maintenance_active() TO app_user, app_job;

  -- Opens / closes the window of the current transaction (internal: no grants).
  CREATE FUNCTION app_maintenance_open(p_op text) RETURNS void
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    INSERT INTO maintenance_windows (xact, op) VALUES (pg_current_xact_id(), p_op) $$;
  CREATE FUNCTION app_maintenance_close() RETURNS void
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    DELETE FROM maintenance_windows WHERE xact = pg_current_xact_id() $$;
  REVOKE ALL ON FUNCTION app_maintenance_open(text), app_maintenance_close() FROM PUBLIC;

  CREATE OR REPLACE FUNCTION append_only_guard() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF TG_LEVEL = 'ROW' AND app_maintenance_active() THEN
      RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
    END IF;
    RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
  END $$;
  CREATE OR REPLACE FUNCTION consent_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF TG_LEVEL = 'ROW' AND app_maintenance_active() THEN
      RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
    END IF;
    RAISE EXCEPTION 'consent records are immutable';
  END $$;
  CREATE OR REPLACE FUNCTION ea_contents_immutable() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  BEGIN
    IF NOT app_maintenance_active() AND EXISTS (SELECT 1 FROM external_assessments WHERE id = OLD.assessment_id
               AND verification_status IN ('verified', 'superseded')) THEN
      RAISE EXCEPTION 'content of a verified external assessment is immutable' USING ERRCODE = 'P0025';
    END IF;
    RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
  END $$;
  ${eaVerifierGuard(true)}

  -- Data that blocks removing a child automatically (FR-063 / FR-064). p_import_row: the row that created the child
  -- (import undo) — profile items and relationships created by that same row do not block. Internal: no grants.
  CREATE FUNCTION students_removal_blockers(p_org uuid, p_student uuid, p_import_row uuid) RETURNS text[]
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DECLARE r text[] := '{}';
  BEGIN
    IF EXISTS (SELECT 1 FROM consent_records WHERE organization_id = p_org AND student_id = p_student) THEN
      r := array_append(r, 'consent'); END IF;
    IF EXISTS (SELECT 1 FROM external_assessments WHERE organization_id = p_org AND student_id = p_student)
       OR EXISTS (SELECT 1 FROM prior_educational_assessments WHERE organization_id = p_org AND student_id = p_student) THEN
      r := array_append(r, 'assessment'); END IF;
    IF EXISTS (SELECT 1 FROM student_documents WHERE organization_id = p_org AND student_id = p_student) THEN
      r := array_append(r, 'document'); END IF;
    IF EXISTS (SELECT 1 FROM student_profile_items WHERE organization_id = p_org AND student_id = p_student
               AND import_row_id IS DISTINCT FROM p_import_row)
       OR EXISTS (SELECT 1 FROM development_profile_domains WHERE organization_id = p_org AND student_id = p_student
                  AND data_state = 'has_data')
       OR EXISTS (SELECT 1 FROM shared_recommendations WHERE organization_id = p_org AND student_id = p_student) THEN
      r := array_append(r, 'profile_item'); END IF;
    IF EXISTS (SELECT 1 FROM data_subject_requests WHERE organization_id = p_org AND student_id = p_student) THEN
      r := array_append(r, 'data_request'); END IF;
    IF EXISTS (SELECT 1 FROM branch_transfers WHERE organization_id = p_org AND student_id = p_student) THEN
      r := array_append(r, 'transfer'); END IF;
    IF EXISTS (SELECT 1 FROM guardian_account_links l JOIN guardian_relationships g ON g.id = l.relationship_id
               WHERE g.organization_id = p_org AND g.student_id = p_student) THEN
      r := array_append(r, 'parent_link'); END IF;
    IF EXISTS (SELECT 1 FROM students WHERE organization_id = p_org AND merged_into_id = p_student)
       OR EXISTS (SELECT 1 FROM students WHERE id = p_student AND photo_file_id IS NOT NULL) THEN
      r := array_append(r, 'linked_record'); END IF;
    IF p_import_row IS NOT NULL THEN
      -- Import undo is stricter: anything a person did after the import blocks it.
      IF EXISTS (SELECT 1 FROM student_assignments WHERE organization_id = p_org AND student_id = p_student) THEN
        r := array_append(r, 'assignment'); END IF;
      IF EXISTS (SELECT 1 FROM guardian_relationships WHERE organization_id = p_org AND student_id = p_student
                 AND import_row_id IS DISTINCT FROM p_import_row) THEN
        r := array_append(r, 'guardian'); END IF;
      IF EXISTS (SELECT 1 FROM students WHERE id = p_student AND (version > 1 OR enrollment_status <> 'intake'))
         OR (SELECT count(*) FROM enrollments WHERE student_id = p_student) > 1 THEN
        r := array_append(r, 'edited'); END IF;
    END IF;
    RETURN r;
  END $$;
  REVOKE ALL ON FUNCTION students_removal_blockers(uuid, uuid, uuid) FROM PUBLIC;

  -- Removes one child and everything attached to it (internal: callers check permission + blockers first).
  -- Guardians that end up with no relationship at all are removed too (nothing else refers to them).
  CREATE FUNCTION students_remove_child_internal(p_org uuid, p_student uuid) RETURNS void
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DECLARE v_guardians uuid[];
  BEGIN
    SELECT coalesce(array_agg(DISTINCT guardian_id), '{}') INTO v_guardians FROM guardian_relationships
      WHERE organization_id = p_org AND student_id = p_student;
    DELETE FROM timeline_events WHERE organization_id = p_org AND student_id = p_student;
    DELETE FROM record_revisions WHERE organization_id = p_org AND student_id = p_student;
    DELETE FROM student_view_marks WHERE organization_id = p_org AND student_id = p_student;
    DELETE FROM sensitive_access_sessions WHERE organization_id = p_org AND student_id = p_student;
    DELETE FROM student_profile_section_states WHERE organization_id = p_org AND student_id = p_student;
    DELETE FROM student_profile_items WHERE organization_id = p_org AND student_id = p_student;
    DELETE FROM development_profile_domains WHERE organization_id = p_org AND student_id = p_student;
    DELETE FROM student_assignments WHERE organization_id = p_org AND student_id = p_student;
    DELETE FROM guardian_relationships WHERE organization_id = p_org AND student_id = p_student;
    DELETE FROM guardians g WHERE g.organization_id = p_org AND g.id = ANY (v_guardians)
      AND NOT EXISTS (SELECT 1 FROM guardian_relationships r WHERE r.guardian_id = g.id);
    DELETE FROM enrollments WHERE organization_id = p_org AND student_id = p_student;
    DELETE FROM student_details WHERE organization_id = p_org AND student_id = p_student;
    DELETE FROM students WHERE organization_id = p_org AND id = p_student;
  END $$;
  REVOKE ALL ON FUNCTION students_remove_child_internal(uuid, uuid) FROM PUBLIC;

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

  -- 3. Delete a profile created by mistake (FR-064) -------------------------------------------------------------
  -- Raises P0031 has_dependent_data (DETAIL = comma-separated reason codes), P0032 delete_window_passed, 42501.
  CREATE FUNCTION students_delete_mistaken(p_student uuid) RETURNS void
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DECLARE
    v_org uuid := app_current_org();
    s students;
    v_block text[];
  BEGIN
    IF session_user <> 'app_user' OR v_org IS NULL OR app_current_user() IS NULL
       OR NOT app_acting_as(ARRAY['owner', 'branch_manager'])
       OR NOT ('S1' = ANY (app_student_base_levels(p_student))) THEN
      RAISE EXCEPTION 'not permitted' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO s FROM students WHERE id = p_student AND organization_id = v_org FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'not permitted' USING ERRCODE = '42501'; END IF;
    IF s.enrollment_status = 'merged' OR s.created_at < now() - interval '7 days' THEN
      RAISE EXCEPTION 'delete_window_passed' USING ERRCODE = 'P0032';
    END IF;
    v_block := students_removal_blockers(v_org, p_student, NULL);
    IF cardinality(v_block) > 0 THEN
      RAISE EXCEPTION 'has_dependent_data' USING ERRCODE = 'P0031', DETAIL = array_to_string(v_block, ',');
    END IF;
    PERFORM app_maintenance_open('delete_mistaken');
    PERFORM students_remove_child_internal(v_org, p_student);
    PERFORM app_maintenance_close();
  END $$;
  REVOKE ALL ON FUNCTION students_delete_mistaken(uuid) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION students_delete_mistaken(uuid) TO app_user;

  -- 4. Import undo of a created child (FR-063) ------------------------------------------------------------------
  -- Only the import undo job (app_job with the importer's signed role): the batch is completed and not undone (the
  -- 48-hour window is checked by the API before the job is queued, with the service clock); the caller may undo it
  -- (owner, or the importer as branch manager / admin staff) and has S1 on the child; the child was created by THIS batch and has no data added after the import.
  -- Returns false and changes nothing otherwise.
  CREATE FUNCTION imports_undo_created_student(p_student uuid, p_batch uuid) RETURNS boolean
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DECLARE
    v_org uuid := app_current_org();
    v_user uuid := app_current_user();
    b import_batches;
    s students;
  BEGIN
    IF session_user <> 'app_job' OR v_org IS NULL OR v_user IS NULL THEN RETURN false; END IF;
    SELECT * INTO b FROM import_batches WHERE id = p_batch AND organization_id = v_org FOR UPDATE;
    IF NOT FOUND OR b.status NOT IN ('completed', 'partially_completed') OR b.undone_at IS NOT NULL
       OR b.undo_deadline IS NULL THEN
      RETURN false;
    END IF;
    IF NOT (app_acting_as(ARRAY['owner'])
            OR (app_acting_as(ARRAY['branch_manager', 'admin_staff']) AND b.created_by = v_user)) THEN
      RETURN false;
    END IF;
    SELECT * INTO s FROM students WHERE id = p_student AND organization_id = v_org FOR UPDATE;
    IF NOT FOUND OR s.import_batch_id IS DISTINCT FROM p_batch OR s.import_row_id IS NULL
       OR NOT ('S1' = ANY (app_student_base_levels(p_student))) THEN
      RETURN false;
    END IF;
    IF cardinality(students_removal_blockers(v_org, p_student, s.import_row_id)) > 0 THEN RETURN false; END IF;
    PERFORM app_maintenance_open('import_undo');
    PERFORM students_remove_child_internal(v_org, p_student);
    PERFORM app_maintenance_close();
    RETURN true;
  END $$;
  REVOKE ALL ON FUNCTION imports_undo_created_student(uuid, uuid) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION imports_undo_created_student(uuid, uuid) TO app_job;

  -- 5. Mapping templates can be deleted (FR-057) ----------------------------------------------------------------
  CREATE POLICY tenant_delete ON import_mapping_templates FOR DELETE TO app_user, app_job
    USING (organization_id = app_current_org() AND app_acting_as(ARRAY['owner', 'branch_manager', 'admin_staff']));
  GRANT DELETE ON import_mapping_templates TO app_user;

  -- 6. Expired export files (001 + 002 exports) -----------------------------------------------------------------
  CREATE FUNCTION platform_expired_export_files(p_limit integer) RETURNS TABLE (file_id uuid, storage_key text)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  BEGIN
    IF session_user <> 'app_job' OR app_current_org() IS NOT NULL THEN RAISE EXCEPTION 'not allowed'; END IF;
    RETURN QUERY SELECT f.id, f.storage_key FROM data_exports d JOIN file_objects f ON f.id = d.file_object_id
      WHERE d.status = 'ready' AND d.expires_at < now() AND f.deleted_at IS NULL
        AND f.purpose IN ('data_export', 'student_bundle_export')
      ORDER BY d.expires_at LIMIT least(greatest(coalesce(p_limit, 100), 1), 500);
  END $$;
  CREATE FUNCTION platform_mark_exports_expired(p_file_ids uuid[]) RETURNS integer
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DECLARE n integer;
  BEGIN
    IF session_user <> 'app_job' OR app_current_org() IS NOT NULL THEN RAISE EXCEPTION 'not allowed'; END IF;
    UPDATE data_exports SET status = 'expired'
      WHERE file_object_id = ANY (p_file_ids) AND status = 'ready' AND expires_at < now();
    GET DIAGNOSTICS n = ROW_COUNT;
    UPDATE file_objects f SET deleted_at = now()
      WHERE f.id = ANY (p_file_ids) AND f.deleted_at IS NULL AND f.purpose IN ('data_export', 'student_bundle_export')
        AND EXISTS (SELECT 1 FROM data_exports d WHERE d.file_object_id = f.id AND d.status = 'expired');
    RETURN n;
  END $$;
  REVOKE ALL ON FUNCTION platform_expired_export_files(integer), platform_mark_exports_expired(uuid[]) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION platform_expired_export_files(integer), platform_mark_exports_expired(uuid[]) TO app_job;

  -- 7. Branch transfers (US10) ----------------------------------------------------------------------------------
  -- Applies one ACCEPTED transfer whose effective date has come (FR-079). Returns -1 when not applicable, else the
  -- number of verified parent accounts linked to the child that hold no parent role covering the destination (the
  -- FR-079 reminder). Internal: no grants.
  CREATE FUNCTION students_transfer_apply_internal(p_org uuid, p_transfer uuid) RETURNS integer
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DECLARE t branch_transfers; v_open enrollments; v_missing integer;
  BEGIN
    SELECT * INTO t FROM branch_transfers WHERE id = p_transfer AND organization_id = p_org FOR UPDATE;
    IF NOT FOUND OR t.status <> 'accepted' OR t.effective_on > current_date THEN RETURN -1; END IF;
    PERFORM 1 FROM students WHERE id = t.student_id AND organization_id = p_org FOR UPDATE;
    IF NOT EXISTS (SELECT 1 FROM students WHERE id = t.student_id AND current_branch_id = t.from_branch_id
                   AND enrollment_status <> 'merged') THEN
      UPDATE branch_transfers SET status = 'cancelled' WHERE id = t.id;
      RETURN -1;
    END IF;
    SELECT * INTO v_open FROM enrollments WHERE student_id = t.student_id AND ends_on IS NULL FOR UPDATE;
    IF FOUND THEN
      UPDATE enrollments SET ends_on = greatest(starts_on, t.effective_on - 1), end_reason_code = 'transfer'
        WHERE id = v_open.id;
      INSERT INTO enrollments (id, organization_id, student_id, branch_id, status, starts_on, created_by)
        VALUES (gen_random_uuid(), p_org, t.student_id, t.to_branch_id, v_open.status,
                greatest(t.effective_on, v_open.starts_on + 1), coalesce(t.decided_by, t.requested_by));
    END IF;
    UPDATE student_assignments SET ends_on = greatest(starts_on, current_date), end_reason_code = 'transferred'
      WHERE student_id = t.student_id AND organization_id = p_org AND ends_on IS NULL
        AND NOT (id = ANY (t.kept_assignment_ids));
    UPDATE students SET current_branch_id = t.to_branch_id, version = version + 1 WHERE id = t.student_id;
    UPDATE branch_transfers SET status = 'applied' WHERE id = t.id;
    INSERT INTO timeline_events (id, organization_id, student_id, event_type, owner_feature, occurred_on, recorded_at,
                                 sensitivity, source_code, actor_user_id, summary_key, summary_params, ref_type, ref_id)
      VALUES (gen_random_uuid(), p_org, t.student_id, 'student.branch.transferred', '002', t.effective_on, now(), 'S1',
              'SYSTEM', coalesce(t.decided_by, t.requested_by), 'timeline.student.branch.transferred',
              jsonb_build_object('fromBranchId', t.from_branch_id, 'toBranchId', t.to_branch_id),
              'branch_transfer', t.id);
    SELECT count(DISTINCT l.membership_id) INTO v_missing
      FROM guardian_account_links l JOIN guardian_relationships r ON r.id = l.relationship_id
      WHERE r.organization_id = p_org AND r.student_id = t.student_id AND l.status = 'verified'
        AND NOT EXISTS (SELECT 1 FROM role_assignments ra WHERE ra.membership_id = l.membership_id
                        AND ra.role = 'parent' AND ra.revoked_at IS NULL
                        AND (ra.branch_id IS NULL OR ra.branch_id = t.to_branch_id));
    RETURN v_missing;
  END $$;
  REVOKE ALL ON FUNCTION students_transfer_apply_internal(uuid, uuid) FROM PUBLIC;

  CREATE OR REPLACE FUNCTION students_job_apply_transfer(p_transfer uuid) RETURNS boolean
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  BEGIN
    RETURN students_transfer_apply_internal(students_job_guard(), p_transfer) >= 0;
  END $$;

  -- Called by the API right after the decider accepts (or a direct transfer) when the effective date is today or
  -- earlier: owner, or a branch manager covering the destination. Returns -1 / reminder count as above.
  CREATE FUNCTION students_apply_transfer(p_transfer uuid) RETURNS integer
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DECLARE v_org uuid := app_current_org(); v_to uuid;
  BEGIN
    IF session_user <> 'app_user' OR v_org IS NULL OR app_current_user() IS NULL THEN
      RAISE EXCEPTION 'not permitted' USING ERRCODE = '42501';
    END IF;
    SELECT to_branch_id INTO v_to FROM branch_transfers WHERE id = p_transfer AND organization_id = v_org;
    IF NOT FOUND OR NOT (app_acting_as(ARRAY['owner']) OR app_acting_in_branch(v_to, ARRAY['branch_manager'])) THEN
      RAISE EXCEPTION 'not permitted' USING ERRCODE = '42501';
    END IF;
    RETURN students_transfer_apply_internal(v_org, p_transfer);
  END $$;
  REVOKE ALL ON FUNCTION students_apply_transfer(uuid) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION students_apply_transfer(uuid) TO app_user;

  -- Daily platform job: pending transfers older than 14 days expire; accepted transfers whose date has come apply.
  -- In-app notifications (fixed text per kind): requester when expired, decider when parent roles are missing.
  -- Returns one row per handled transfer (IDs, outcome, reminder count) so the worker can audit.
  CREATE FUNCTION students_platform_transfers_daily()
  RETURNS TABLE (organization_id uuid, transfer_id uuid, student_id uuid, decided_by uuid, outcome text,
                 parent_role_missing integer)
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DECLARE r record; v integer;
  BEGIN
    IF session_user <> 'app_job' OR app_current_org() IS NOT NULL THEN RAISE EXCEPTION 'platform context required'; END IF;
    FOR r IN UPDATE branch_transfers b SET status = 'expired'
             WHERE b.status = 'pending' AND b.expires_at < now()
             RETURNING b.organization_id, b.id, b.student_id, b.requested_by LOOP
      organization_id := r.organization_id; transfer_id := r.id; student_id := r.student_id;
      decided_by := r.requested_by; outcome := 'expired'; parent_role_missing := 0;
      INSERT INTO in_app_notifications (id, organization_id, user_id, kind, ref_type, ref_id)
        SELECT gen_random_uuid(), r.organization_id, r.requested_by, 'transfer.decided', 'branch_transfer', r.id
        WHERE EXISTS (SELECT 1 FROM memberships m WHERE m.organization_id = r.organization_id
                      AND m.user_id = r.requested_by AND m.status = 'active');
      RETURN NEXT;
    END LOOP;
    FOR r IN SELECT b.organization_id, b.id, b.student_id, b.decided_by FROM branch_transfers b
             WHERE b.status = 'accepted' AND b.effective_on <= current_date ORDER BY b.organization_id, b.id LOOP
      v := students_transfer_apply_internal(r.organization_id, r.id);
      organization_id := r.organization_id; transfer_id := r.id; student_id := r.student_id;
      decided_by := r.decided_by; outcome := CASE WHEN v >= 0 THEN 'applied' ELSE 'cancelled' END;
      parent_role_missing := greatest(v, 0);
      -- FR-079 reminder (fixed-text notification kind, IDs only) to the person who accepted the transfer.
      IF v > 0 AND r.decided_by IS NOT NULL THEN
        INSERT INTO in_app_notifications (id, organization_id, user_id, kind, ref_type, ref_id)
          SELECT gen_random_uuid(), r.organization_id, r.decided_by, 'transfer.parent_role_needed', 'branch_transfer', r.id
          WHERE EXISTS (SELECT 1 FROM memberships m WHERE m.organization_id = r.organization_id
                        AND m.user_id = r.decided_by AND m.status = 'active');
      END IF;
      RETURN NEXT;
    END LOOP;
  END $$;
  REVOKE ALL ON FUNCTION students_platform_transfers_daily() FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION students_platform_transfers_daily() TO app_job;
`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql.raw(UP).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(
      `
    DROP FUNCTION IF EXISTS students_platform_transfers_daily();
    DROP FUNCTION IF EXISTS students_apply_transfer(uuid);
    ${ORIGINAL_APPLY}
    DROP FUNCTION IF EXISTS students_transfer_apply_internal(uuid, uuid);
    DROP FUNCTION IF EXISTS platform_mark_exports_expired(uuid[]);
    DROP FUNCTION IF EXISTS platform_expired_export_files(integer);
    REVOKE DELETE ON import_mapping_templates FROM app_user;
    DROP POLICY IF EXISTS tenant_delete ON import_mapping_templates;
    DROP FUNCTION IF EXISTS imports_undo_created_student(uuid, uuid);
    DROP FUNCTION IF EXISTS students_delete_mistaken(uuid);
    DROP FUNCTION IF EXISTS students_merge(uuid, uuid);
    DROP FUNCTION IF EXISTS students_remove_child_internal(uuid, uuid);
    DROP FUNCTION IF EXISTS students_removal_blockers(uuid, uuid, uuid);
    ${ORIGINAL_GUARDS}
    ${eaVerifierGuard(false)}
    DROP FUNCTION IF EXISTS app_maintenance_open(text);
    DROP FUNCTION IF EXISTS app_maintenance_close();
    DROP FUNCTION IF EXISTS app_maintenance_active();
    DROP TABLE IF EXISTS maintenance_windows;
  `,
    )
    .execute(db);
}
