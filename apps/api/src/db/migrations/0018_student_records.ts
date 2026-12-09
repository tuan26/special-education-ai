import { type Kysely, sql } from "kysely";

/**
 * Feature 002 — education profile, external assessments (S3M/S3), shared recommendations, documents, timeline,
 * access-with-reason sessions and view marks (data-model.md §2.5–§2.9; FR-031 → FR-047, FR-050; research R2-04,
 * R2-07, R2-08, R2-15). Per-child RLS policies are created in 0019.
 */
const TENANT_TABLES = [
  "sensitive_access_sessions",
  "student_view_marks",
  "development_profile_domains",
  "student_profile_items",
  "student_profile_section_states",
  "prior_educational_assessments",
  "record_revisions",
  "external_assessments",
  "external_assessment_contents",
  "external_assessment_documents",
  "shared_recommendations",
  "student_documents",
  "timeline_events",
];

/** Manual sources only: N1 (from external assessments), N6 (locked AI) and SYSTEM are not typed by people. */
const NOT_MANUAL = `('N1_EXTERNAL_PROFESSIONAL', 'N6_AI_SUGGESTED', 'SYSTEM')`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(
      `
    CREATE TABLE sensitive_access_sessions (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      user_id uuid NOT NULL REFERENCES users (id),
      student_id uuid NOT NULL REFERENCES students (id),
      active_role text NOT NULL CHECK (active_role IN ('owner', 'branch_manager', 'specialist')),
      reason_code text NOT NULL CHECK (reason_code IN
        ('verify_record', 'data_request', 'complaint_or_safety', 'coordination_no_specialist', 'full_export')),
      note text NOT NULL CHECK (length(btrim(note)) BETWEEN 10 AND 200),
      dsr_id uuid REFERENCES data_subject_requests (id),
      started_at timestamptz NOT NULL DEFAULT now(),
      expires_at timestamptz NOT NULL DEFAULT now() + interval '30 minutes',
      ended_at timestamptz,
      end_reason text CHECK (end_reason IN ('left', 'expired', 'switched_student', 'logout')),
      CONSTRAINT sensitive_access_dsr CHECK (reason_code <> 'data_request' OR dsr_id IS NOT NULL),
      -- FR-033a: at most 30 minutes, enforced in the database (not only by the client).
      CONSTRAINT sensitive_access_window CHECK (expires_at > started_at AND expires_at <= started_at + interval '30 minutes'),
      CONSTRAINT sensitive_access_end CHECK ((ended_at IS NULL) = (end_reason IS NULL))
    );
    CREATE UNIQUE INDEX sensitive_access_one_open ON sensitive_access_sessions (user_id) WHERE ended_at IS NULL;
    CREATE INDEX sensitive_access_student ON sensitive_access_sessions (student_id, user_id) WHERE ended_at IS NULL;

    CREATE TABLE student_view_marks (
      user_id uuid NOT NULL REFERENCES users (id),
      student_id uuid NOT NULL REFERENCES students (id),
      section text NOT NULL CHECK (section ~ '^[a-z][a-z_]{1,40}$'),
      organization_id uuid NOT NULL REFERENCES organizations (id),
      last_logged_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, student_id, section)
    );

    CREATE TABLE development_profile_domains (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      student_id uuid NOT NULL REFERENCES students (id),
      domain_code text NOT NULL REFERENCES development_domains (code),
      data_state text NOT NULL DEFAULT 'no_data' CHECK (data_state IN ('has_data', 'unknown', 'not_assessed', 'no_data')),
      current_description text CHECK (length(current_description) <= 2000),
      does_well text CHECK (length(does_well) <= 1000),
      difficulties text CHECK (length(difficulties) <= 1000),
      source_code text REFERENCES source_categories (code) CHECK (source_code NOT IN ${NOT_MANUAL}),
      recorded_on date,
      updated_by uuid REFERENCES users (id),
      version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (student_id, domain_code),
      CONSTRAINT development_profile_domains_source CHECK (data_state <> 'has_data' OR source_code IS NOT NULL)
    );
    CREATE TRIGGER development_profile_domains_touch BEFORE UPDATE ON development_profile_domains
      FOR EACH ROW EXECUTE FUNCTION app_touch_updated_at();

    -- Allowed keys of student_profile_items.details per kind (data-model §2.6; Zod repeats the rule).
    CREATE FUNCTION students_item_details_ok(p_kind text, p_details jsonb) RETURNS boolean
    LANGUAGE sql IMMUTABLE AS $$
      SELECT jsonb_typeof(p_details) = 'object' AND NOT EXISTS (
        SELECT 1 FROM jsonb_object_keys(p_details) k
        WHERE k <> ALL (CASE p_kind
          WHEN 'interest' THEN ARRAY['level', 'usedAsReward']
          WHEN 'applied_approach' THEN ARRAY['period', 'resultNote']
          WHEN 'helpful_support' THEN ARRAY['context', 'supportNeedId']
          WHEN 'family_priority' THEN ARRAY['rank', 'statedByRelationshipId']
          WHEN 'safety_note' THEN ARRAY['hasHealthContent']
          WHEN 'support_need' THEN ARRAY['helpfulSupportIds']
          ELSE ARRAY[]::text[] END)) $$;

    CREATE TABLE student_profile_items (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      student_id uuid NOT NULL REFERENCES students (id),
      kind text NOT NULL CHECK (kind IN ('strength', 'interest', 'motivator', 'support_need', 'safety_note',
        'helpful_support', 'applied_approach', 'environment_factor', 'family_priority', 'milestone')),
      content text NOT NULL CHECK (length(btrim(content)) BETWEEN 1 AND 500),
      domain_code text REFERENCES development_domains (code),
      category text,
      details jsonb NOT NULL DEFAULT '{}',
      shared_with_teachers boolean NOT NULL DEFAULT false,
      sensitivity text GENERATED ALWAYS AS (CASE
        WHEN (kind = 'environment_factor' AND category IN ('family_context', 'home_routine'))
          OR (kind = 'family_priority' AND NOT shared_with_teachers) THEN 'S2F'
        ELSE 'S2' END) STORED,
      source_code text NOT NULL REFERENCES source_categories (code) CHECK (source_code NOT IN ('N6_AI_SUGGESTED', 'SYSTEM')),
      status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended')),
      occurred_on date,
      recorded_on date NOT NULL DEFAULT current_date,
      essential_safety boolean NOT NULL DEFAULT false,
      essential_safety_note text CHECK (length(btrim(essential_safety_note)) BETWEEN 10 AND 300),
      consent_review_status text NOT NULL DEFAULT 'none'
        CHECK (consent_review_status IN ('none', 'needs_review', 'basis_confirmed', 'closed_hidden')),
      consent_review_owner_id uuid REFERENCES users (id),
      safety_basis_confirmed_by uuid REFERENCES users (id),
      safety_basis_confirmed_at timestamptz,
      safety_basis_note text CHECK (length(btrim(safety_basis_note)) BETWEEN 10 AND 300),
      import_row_id uuid UNIQUE,
      created_by uuid REFERENCES users (id),
      updated_by uuid REFERENCES users (id),
      version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT profile_items_milestone_length CHECK (kind <> 'milestone' OR length(content) <= 200),
      CONSTRAINT profile_items_details CHECK (students_item_details_ok(kind, details)),
      CONSTRAINT profile_items_category CHECK (category IS NULL OR category = ANY (CASE kind
        WHEN 'interest' THEN ARRAY['object', 'activity', 'character_topic', 'sensory', 'other']
        WHEN 'support_need' THEN ARRAY['communication', 'sensory', 'behavior', 'motor', 'learning', 'daily_living', 'safety_health']
        WHEN 'motivator' THEN ARRAY['preferred_item_activity', 'praise_interaction', 'choice', 'advance_notice_visual', 'other']
        WHEN 'environment_factor' THEN ARRAY['family_context', 'home_routine', 'home_language', 'triggers']
        WHEN 'applied_approach' THEN ARRAY['center', 'elsewhere', 'home']
        ELSE ARRAY[]::text[] END)),
      -- FR-018c (FQ-4/6): "essential for safety" exists only for safety notes and always carries its reason.
      CONSTRAINT profile_items_essential_kind CHECK (NOT essential_safety OR kind = 'safety_note'),
      CONSTRAINT profile_items_essential_note CHECK (NOT essential_safety OR essential_safety_note IS NOT NULL),
      CONSTRAINT profile_items_review_owner CHECK (consent_review_status NOT IN ('needs_review', 'basis_confirmed')
        OR consent_review_owner_id IS NOT NULL),
      CONSTRAINT profile_items_basis CHECK (consent_review_status <> 'basis_confirmed' OR (essential_safety
        AND safety_basis_confirmed_by IS NOT NULL AND safety_basis_confirmed_at IS NOT NULL AND safety_basis_note IS NOT NULL))
    );
    CREATE INDEX student_profile_items_lookup ON student_profile_items (organization_id, student_id, kind, status);
    CREATE TRIGGER student_profile_items_touch BEFORE UPDATE ON student_profile_items
      FOR EACH ROW EXECUTE FUNCTION app_touch_updated_at();

    CREATE TABLE student_profile_section_states (
      student_id uuid NOT NULL REFERENCES students (id),
      section_code text NOT NULL CHECK (section_code IN ('strengths', 'interests', 'motivators', 'support_needs',
        'safety_notes', 'helpful_supports', 'applied_approaches', 'environment_factors', 'family_priorities')),
      organization_id uuid NOT NULL REFERENCES organizations (id),
      state text NOT NULL CHECK (state IN ('has_data', 'unknown', 'not_assessed', 'no_data', 'none_confirmed')),
      sensitivity text GENERATED ALWAYS AS (CASE
        WHEN section_code IN ('environment_factors', 'family_priorities') THEN 'S2F' ELSE 'S2' END) STORED,
      confirmed_by uuid REFERENCES users (id),
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (student_id, section_code),
      CONSTRAINT section_states_none_confirmed CHECK (state <> 'none_confirmed' OR section_code = 'safety_notes')
    );

    CREATE TABLE student_documents (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      student_id uuid NOT NULL REFERENCES students (id),
      doc_type text NOT NULL CHECK (doc_type IN ('external_assessment', 'other_medical', 'consent_form',
        'prior_education_record', 'child_work', 'administrative', 'student_photo')),
      sensitivity text GENERATED ALWAYS AS (CASE
        WHEN doc_type IN ('external_assessment', 'other_medical') THEN 'S3'
        WHEN doc_type IN ('prior_education_record', 'child_work') THEN 'S2'
        WHEN doc_type IN ('consent_form', 'administrative') THEN 'S1'
        ELSE 'S0' END) STORED,
      file_object_id uuid NOT NULL REFERENCES file_objects (id),
      display_name text NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 120),
      uploaded_by uuid NOT NULL REFERENCES users (id),
      deleted_at timestamptz,
      deleted_by uuid REFERENCES users (id),
      delete_reason text CHECK (length(delete_reason) <= 200),
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT student_documents_deleted CHECK (deleted_at IS NULL OR (deleted_by IS NOT NULL AND delete_reason IS NOT NULL))
    );
    CREATE INDEX student_documents_student ON student_documents (student_id) WHERE deleted_at IS NULL;
    ALTER TABLE consent_records ADD CONSTRAINT consent_records_scan_fk
      FOREIGN KEY (scan_document_id) REFERENCES student_documents (id);

    CREATE TABLE prior_educational_assessments (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      student_id uuid NOT NULL REFERENCES students (id),
      assessor text NOT NULL CHECK (length(btrim(assessor)) BETWEEN 1 AND 200),
      assessed_on date NOT NULL CHECK (assessed_on <= current_date),
      tool_name text CHECK (length(tool_name) <= 120),
      summary text NOT NULL CHECK (length(btrim(summary)) BETWEEN 1 AND 4000),
      is_verbatim boolean NOT NULL DEFAULT false,
      source_code text NOT NULL DEFAULT 'N2_EDUCATIONAL_ASSESSMENT' CHECK (source_code = 'N2_EDUCATIONAL_ASSESSMENT')
        REFERENCES source_categories (code),
      document_id uuid REFERENCES student_documents (id),
      corrects_id uuid REFERENCES prior_educational_assessments (id),
      correction_reason text CHECK (length(correction_reason) <= 300),
      created_by uuid REFERENCES users (id),
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT prior_assessment_correction CHECK (corrects_id IS NULL OR correction_reason IS NOT NULL)
    );

    CREATE TABLE record_revisions (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      student_id uuid NOT NULL REFERENCES students (id),
      target_type text NOT NULL CHECK (target_type IN ('development_domain', 'profile_item', 'shared_recommendation')),
      target_id uuid NOT NULL,
      revision_no integer NOT NULL CHECK (revision_no >= 1),
      sensitivity text NOT NULL CHECK (sensitivity IN ('S2', 'S2F')),
      snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
      source_code text REFERENCES source_categories (code),
      changed_by uuid REFERENCES users (id),
      changed_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (target_type, target_id, revision_no)
    );

    CREATE TABLE external_assessments (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      student_id uuid NOT NULL REFERENCES students (id),
      record_type text NOT NULL CHECK (record_type IN ('diagnosis', 'developmental_assessment', 'specialty_assessment', 'other')),
      specialty text CHECK (specialty IN ('language', 'motor', 'hearing', 'vision', 'other')),
      facility_name text NOT NULL CHECK (length(btrim(facility_name)) BETWEEN 1 AND 200),
      facility_type text NOT NULL CHECK (facility_type IN ('hospital', 'clinic', 'assessment_center', 'other')),
      examined_on date NOT NULL CHECK (examined_on <= current_date),
      provided_by text NOT NULL CHECK (provided_by IN ('guardian', 'facility_direct')),
      verification_status text NOT NULL DEFAULT 'unverified'
        CHECK (verification_status IN ('unverified', 'verified', 'unverifiable', 'superseded')),
      verified_by uuid REFERENCES users (id),
      verified_at timestamptz,
      verification_document_type text CHECK (verification_document_type IN ('original', 'certified_copy')),
      verification_note text CHECK (length(verification_note) <= 300),
      corrects_id uuid REFERENCES external_assessments (id),
      correction_reason text CHECK (length(correction_reason) <= 300),
      superseded_by_id uuid REFERENCES external_assessments (id),
      created_by uuid NOT NULL REFERENCES users (id),
      version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      -- Constitution I / FR-031: a diagnosis is only ever recorded as provided by the guardian.
      CONSTRAINT external_assessments_diagnosis_source CHECK (record_type <> 'diagnosis' OR provided_by = 'guardian'),
      CONSTRAINT external_assessments_specialty CHECK ((record_type = 'specialty_assessment') = (specialty IS NOT NULL)),
      CONSTRAINT external_assessments_verified CHECK (verification_status NOT IN ('verified', 'superseded')
        OR (verified_by IS NOT NULL AND verified_at IS NOT NULL AND verification_document_type IS NOT NULL)),
      CONSTRAINT external_assessments_correction CHECK (corrects_id IS NULL OR correction_reason IS NOT NULL),
      CONSTRAINT external_assessments_superseded CHECK ((verification_status = 'superseded') = (superseded_by_id IS NOT NULL))
    );
    CREATE INDEX external_assessments_student ON external_assessments (student_id);
    CREATE TRIGGER external_assessments_touch BEFORE UPDATE ON external_assessments
      FOR EACH ROW EXECUTE FUNCTION app_touch_updated_at();

    CREATE TABLE external_assessment_contents (
      assessment_id uuid PRIMARY KEY REFERENCES external_assessments (id),
      organization_id uuid NOT NULL REFERENCES organizations (id),
      student_id uuid NOT NULL REFERENCES students (id),
      verbatim_result text NOT NULL CHECK (length(verbatim_result) BETWEEN 1 AND 20000),
      is_partial_transcription boolean NOT NULL DEFAULT false,
      recommendations_original text CHECK (length(recommendations_original) <= 8000),
      tool_name text CHECK (length(tool_name) <= 120),
      classification_code text CHECK (length(classification_code) <= 40),
      center_specialist_note text CHECK (length(center_specialist_note) <= 2000),
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE external_assessment_documents (
      assessment_id uuid NOT NULL REFERENCES external_assessments (id),
      document_id uuid NOT NULL REFERENCES student_documents (id),
      organization_id uuid NOT NULL REFERENCES organizations (id),
      student_id uuid NOT NULL REFERENCES students (id),
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (assessment_id, document_id)
    );

    CREATE TABLE shared_recommendations (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      student_id uuid NOT NULL REFERENCES students (id),
      assessment_id uuid NOT NULL REFERENCES external_assessments (id),
      text text NOT NULL CHECK (length(btrim(text)) BETWEEN 1 AND 1000),
      facility_name text NOT NULL CHECK (length(btrim(facility_name)) BETWEEN 1 AND 200),
      examined_on date NOT NULL,
      source_version integer NOT NULL CHECK (source_version >= 1),
      source_recommendations_sha256 bytea NOT NULL CHECK (length(source_recommendations_sha256) = 32),
      confirmed_faithful_at timestamptz NOT NULL,
      shared_by uuid NOT NULL REFERENCES users (id),
      shared_at timestamptz NOT NULL DEFAULT now(),
      revoked_at timestamptz,
      revoked_by uuid REFERENCES users (id),
      revoked_reason text CHECK (revoked_reason IN ('manual', 'source_corrected', 'source_superseded', 'consent_withdrawn')),
      version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT shared_recommendations_revoked CHECK ((revoked_at IS NULL) = (revoked_reason IS NULL))
    );
    CREATE UNIQUE INDEX shared_recommendations_one_open ON shared_recommendations (assessment_id) WHERE revoked_at IS NULL;
    CREATE TRIGGER shared_recommendations_touch BEFORE UPDATE ON shared_recommendations
      FOR EACH ROW EXECUTE FUNCTION app_touch_updated_at();

    CREATE TABLE timeline_events (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      student_id uuid NOT NULL REFERENCES students (id),
      event_type text NOT NULL CHECK (event_type ~ '^[a-z][a-z0-9_]*\\.[a-z][a-z0-9_]*\\.[a-z][a-z0-9_]*$'),
      owner_feature text NOT NULL CHECK (owner_feature ~ '^[0-9]{3}$'),
      occurred_on date NOT NULL,
      recorded_at timestamptz NOT NULL DEFAULT now(),
      -- Never S3: a timeline summary never carries S3 content (FR-049).
      sensitivity text NOT NULL CHECK (sensitivity IN ('S0', 'S1', 'S2', 'S2F', 'S3M')),
      source_code text NOT NULL REFERENCES source_categories (code),
      actor_user_id uuid REFERENCES users (id),
      summary_key text NOT NULL CHECK (summary_key ~ '^[a-z][a-z0-9_.]{2,80}$'),
      summary_params jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(summary_params) = 'object'),
      ref_type text CHECK (ref_type ~ '^[a-z][a-z0-9_]{1,40}$'),
      ref_id uuid,
      domain_code text REFERENCES development_domains (code)
    );
    CREATE INDEX timeline_events_student ON timeline_events (student_id, occurred_on DESC);

    -- Append-only tables (Constitution IX, FR-038a, FR-041, FR-045).
    CREATE FUNCTION append_only_guard() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME; END $$;
    CREATE TRIGGER record_revisions_append_only BEFORE UPDATE OR DELETE ON record_revisions
      FOR EACH ROW EXECUTE FUNCTION append_only_guard();
    CREATE TRIGGER timeline_events_append_only BEFORE UPDATE OR DELETE ON timeline_events
      FOR EACH ROW EXECUTE FUNCTION append_only_guard();
    CREATE TRIGGER prior_educational_assessments_append_only BEFORE UPDATE OR DELETE ON prior_educational_assessments
      FOR EACH ROW EXECUTE FUNCTION append_only_guard();
    CREATE TRIGGER record_revisions_no_truncate BEFORE TRUNCATE ON record_revisions
      FOR EACH STATEMENT EXECUTE FUNCTION append_only_guard();
    CREATE TRIGGER timeline_events_no_truncate BEFORE TRUNCATE ON timeline_events
      FOR EACH STATEMENT EXECUTE FUNCTION append_only_guard();
    CREATE TRIGGER prior_educational_assessments_no_truncate BEFORE TRUNCATE ON prior_educational_assessments
      FOR EACH STATEMENT EXECUTE FUNCTION append_only_guard();

    -- FR-035: a second person verifies (when the organization requires it); a verified/superseded record is immutable
    -- except for the supersede transition (FR-036, FR-037).
    CREATE FUNCTION ea_verifier_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    DECLARE v_required boolean;
    BEGIN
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
    REVOKE ALL ON FUNCTION ea_verifier_guard() FROM PUBLIC;
    CREATE TRIGGER ea_verifier_guard BEFORE UPDATE ON external_assessments
      FOR EACH ROW EXECUTE FUNCTION ea_verifier_guard();
    CREATE FUNCTION ea_verifier_insert_guard() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.verification_status <> 'unverified' THEN
        RAISE EXCEPTION 'external assessments start unverified';
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER ea_verifier_insert_guard BEFORE INSERT ON external_assessments
      FOR EACH ROW EXECUTE FUNCTION ea_verifier_insert_guard();

    -- Content of a verified/superseded record never changes (corrections create a new record, FR-036).
    CREATE FUNCTION ea_contents_immutable() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    BEGIN
      IF EXISTS (SELECT 1 FROM external_assessments WHERE id = OLD.assessment_id
                 AND verification_status IN ('verified', 'superseded')) THEN
        RAISE EXCEPTION 'content of a verified external assessment is immutable' USING ERRCODE = 'P0025';
      END IF;
      RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
    END $$;
    REVOKE ALL ON FUNCTION ea_contents_immutable() FROM PUBLIC;
    CREATE TRIGGER ea_contents_immutable BEFORE UPDATE OR DELETE ON external_assessment_contents
      FOR EACH ROW EXECUTE FUNCTION ea_contents_immutable();
  `,
    )
    .execute(db);

  for (const t of TENANT_TABLES) {
    await sql
      .raw(
        `
      ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY;
      ALTER TABLE ${t} FORCE ROW LEVEL SECURITY;
      CREATE POLICY owner_access ON ${t} FOR ALL TO app_owner USING (true) WITH CHECK (true);
    `,
      )
      .execute(db);
  }
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE consent_records DROP CONSTRAINT IF EXISTS consent_records_scan_fk;
    DROP TABLE IF EXISTS timeline_events, shared_recommendations, external_assessment_documents,
      external_assessment_contents, external_assessments, record_revisions, prior_educational_assessments,
      student_documents, student_profile_section_states, student_profile_items, development_profile_domains,
      student_view_marks, sensitive_access_sessions;
    DROP FUNCTION IF EXISTS ea_contents_immutable();
    DROP FUNCTION IF EXISTS ea_verifier_insert_guard();
    DROP FUNCTION IF EXISTS ea_verifier_guard();
    DROP FUNCTION IF EXISTS append_only_guard();
    DROP FUNCTION IF EXISTS students_item_details_ok(text, jsonb);
  `.execute(db);
}
