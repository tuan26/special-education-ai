import { type Kysely, sql } from "kysely";

/**
 * Feature 002 — consent by purpose, data subject request register, platform data controls
 * (data-model.md §2.1 consent_purposes, §2.4; FR-015 → FR-020, FR-018a, FR-027b, FR-069; research R2-05, R2-17).
 * Consent records are immutable. The effective state is computed when read (no cache table).
 * Per-child RLS policies are created in 0019 (org_data_controls is a platform table and gets its policies here).
 */
const TENANT_TABLES = [
  "consent_form_versions",
  "consent_records",
  "consent_record_items",
  "data_subject_requests",
  "consent_org_settings",
];
const PURPOSES = `('M1_EDUCATION_RECORD', 'M2_HEALTH_RECORD', 'M3_CHILD_PHOTO', 'M4_GUARDIAN_ONLINE_SHARING', 'M5_AI_PROCESSING')`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(
      `
    CREATE TABLE consent_purposes (
      code text NOT NULL CHECK (code IN ${PURPOSES}),
      version integer NOT NULL CHECK (version >= 1),
      title_vi text NOT NULL,
      description_vi text NOT NULL,
      legal_status text NOT NULL DEFAULT 'sample' CHECK (legal_status IN ('sample', 'approved')),
      is_ai_processing boolean NOT NULL DEFAULT false,
      effective_from date NOT NULL,
      PRIMARY KEY (code, version)
    );
    -- Sample texts until NB-03 provides the approved wording (legal_status changes only by migration).
    INSERT INTO consent_purposes (code, version, title_vi, description_vi, is_ai_processing, effective_from) VALUES
      ('M1_EDUCATION_RECORD', 1, 'Hồ sơ giáo dục của trẻ',
        'MẪU — CHƯA DUYỆT PHÁP LÝ. Lưu và sử dụng hồ sơ phát triển, điểm mạnh, nhu cầu hỗ trợ để giáo dục trẻ.', false, '2026-01-01'),
      ('M2_HEALTH_RECORD', 1, 'Hồ sơ khám và thông tin sức khỏe',
        'MẪU — CHƯA DUYỆT PHÁP LÝ. Lưu hồ sơ khám, tài liệu y tế do gia đình cung cấp để hỗ trợ giáo dục phù hợp.', false, '2026-01-01'),
      ('M3_CHILD_PHOTO', 1, 'Ảnh của trẻ',
        'MẪU — CHƯA DUYỆT PHÁP LÝ. Lưu ảnh đại diện của trẻ để nhận diện trong ứng dụng.', false, '2026-01-01'),
      ('M4_GUARDIAN_ONLINE_SHARING', 1, 'Chia sẻ trực tuyến với gia đình',
        'MẪU — CHƯA DUYỆT PHÁP LÝ. Chia sẻ thông tin của trẻ với người giám hộ qua ứng dụng.', false, '2026-01-01'),
      ('M5_AI_PROCESSING', 1, 'Xử lý bằng trí tuệ nhân tạo',
        'MẪU — CHƯA DUYỆT PHÁP LÝ. Dùng dữ liệu đã bí danh hóa để AI gợi ý; con người luôn duyệt trước khi dùng.', true, '2026-01-01');
    GRANT SELECT ON consent_purposes TO app_user, app_job;

    CREATE TABLE consent_form_versions (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      version_label text NOT NULL CHECK (length(version_label) BETWEEN 1 AND 40),
      body_text text NOT NULL CHECK (length(body_text) BETWEEN 1 AND 20000),
      purpose_versions jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(purpose_versions) = 'array'),
      is_sample boolean NOT NULL DEFAULT true,
      effective_from date NOT NULL,
      superseded_at timestamptz,
      created_by uuid REFERENCES users (id),
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (organization_id, version_label)
    );

    CREATE TABLE consent_records (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      student_id uuid NOT NULL REFERENCES students (id),
      guardian_relationship_id uuid NOT NULL REFERENCES guardian_relationships (id),
      kind text NOT NULL CHECK (kind IN ('decision', 'withdrawal')),
      form_version_id uuid REFERENCES consent_form_versions (id),
      method text NOT NULL CHECK (method IN ('paper_signed', 'in_person_minutes', 'other_recorded')),
      signed_on date NOT NULL CHECK (signed_on <= current_date),
      recorded_by uuid NOT NULL REFERENCES users (id),
      scan_document_id uuid,
      note text CHECK (length(note) <= 300),
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT consent_records_form CHECK (kind = 'withdrawal' OR form_version_id IS NOT NULL)
    );
    CREATE INDEX consent_records_student ON consent_records (student_id, created_at);

    CREATE TABLE consent_record_items (
      record_id uuid NOT NULL REFERENCES consent_records (id),
      organization_id uuid NOT NULL REFERENCES organizations (id),
      purpose_code text NOT NULL,
      purpose_version integer NOT NULL,
      decision text NOT NULL CHECK (decision IN ('granted', 'refused', 'withdrawn')),
      PRIMARY KEY (record_id, purpose_code),
      FOREIGN KEY (purpose_code, purpose_version) REFERENCES consent_purposes (code, version)
    );

    CREATE TABLE data_subject_requests (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      student_id uuid NOT NULL REFERENCES students (id),
      request_type text NOT NULL CHECK (request_type IN ('access', 'rectification', 'export', 'erasure', 'withdrawal_followup')),
      requester_relationship_id uuid REFERENCES guardian_relationships (id),
      requester_verified boolean NOT NULL DEFAULT false,
      channel text NOT NULL CHECK (channel IN ('in_person', 'paper', 'phone', 'email', 'system')),
      received_on date NOT NULL,
      due_on date NOT NULL CHECK (due_on >= received_on),
      assignee_user_id uuid REFERENCES users (id),
      status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'verifying_requester', 'in_progress', 'completed', 'rejected')),
      related_purpose_code text CHECK (related_purpose_code IN ${PURPOSES}),
      resolution_note text CHECK (length(resolution_note) <= 1000),
      runbook_step text CHECK (runbook_step ~ '^R[1-6](\\.[0-9]{1,2})?$'),
      closed_by uuid REFERENCES users (id),
      closed_at timestamptz,
      created_by uuid REFERENCES users (id),
      version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT dsr_requester CHECK ((request_type = 'withdrawal_followup') = (requester_relationship_id IS NULL)),
      CONSTRAINT dsr_followup_purpose CHECK (request_type <> 'withdrawal_followup' OR related_purpose_code IS NOT NULL),
      CONSTRAINT dsr_rejected_note CHECK (status <> 'rejected' OR resolution_note IS NOT NULL),
      CONSTRAINT dsr_closed CHECK ((status IN ('completed', 'rejected')) = (closed_at IS NOT NULL))
    );
    CREATE INDEX data_subject_requests_worklist ON data_subject_requests (organization_id, status, due_on);
    CREATE INDEX data_subject_requests_student ON data_subject_requests (student_id);
    CREATE TRIGGER data_subject_requests_touch BEFORE UPDATE ON data_subject_requests
      FOR EACH ROW EXECUTE FUNCTION app_touch_updated_at();

    CREATE TABLE consent_org_settings (
      organization_id uuid PRIMARY KEY REFERENCES organizations (id),
      dsr_due_days smallint NOT NULL DEFAULT 30 CHECK (dsr_due_days BETWEEN 1 AND 90),
      dsr_warning_days smallint NOT NULL DEFAULT 7 CHECK (dsr_warning_days BETWEEN 1 AND 30),
      updated_by uuid REFERENCES users (id),
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    -- Platform-class table (R2-17): tenants read their own row; only the platform role writes. No row = all locked.
    CREATE TABLE org_data_controls (
      organization_id uuid PRIMARY KEY REFERENCES organizations (id),
      real_data_enabled boolean NOT NULL DEFAULT false,
      guardian_v2_enabled boolean NOT NULL DEFAULT false,
      bulk_verification_enabled boolean NOT NULL DEFAULT false,
      reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 500),
      updated_by uuid REFERENCES users (id),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE org_data_controls ENABLE ROW LEVEL SECURITY;
    ALTER TABLE org_data_controls FORCE ROW LEVEL SECURITY;
    CREATE POLICY owner_access ON org_data_controls FOR ALL TO app_owner USING (true) WITH CHECK (true);
    CREATE POLICY tenant_read ON org_data_controls FOR SELECT TO app_user, app_job
      USING (organization_id = app_current_org());
    CREATE POLICY platform_manage ON org_data_controls FOR ALL TO app_platform USING (true) WITH CHECK (true);
    GRANT SELECT ON org_data_controls TO app_user, app_job;
    GRANT SELECT, INSERT, UPDATE ON org_data_controls TO app_platform;

    -- Only the platform role; a reason is mandatory (audited by the platform endpoint, lane B / T079).
    CREATE FUNCTION platform_set_data_controls(p_org uuid, p_real boolean, p_v2 boolean, p_bulk boolean, p_reason text,
      p_actor uuid) RETURNS void
    LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    BEGIN
      IF session_user <> 'app_platform' THEN RAISE EXCEPTION 'not allowed'; END IF;
      IF p_reason IS NULL OR length(btrim(p_reason)) = 0 THEN RAISE EXCEPTION 'reason required'; END IF;
      INSERT INTO org_data_controls AS c (organization_id, real_data_enabled, guardian_v2_enabled,
        bulk_verification_enabled, reason, updated_by, updated_at)
      VALUES (p_org, p_real, p_v2, p_bulk, p_reason, p_actor, now())
      ON CONFLICT (organization_id) DO UPDATE SET real_data_enabled = EXCLUDED.real_data_enabled,
        guardian_v2_enabled = EXCLUDED.guardian_v2_enabled, bulk_verification_enabled = EXCLUDED.bulk_verification_enabled,
        reason = EXCLUDED.reason, updated_by = EXCLUDED.updated_by, updated_at = now();
    END $$;
    REVOKE ALL ON FUNCTION platform_set_data_controls(uuid, boolean, boolean, boolean, text, uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION platform_set_data_controls(uuid, boolean, boolean, boolean, text, uuid) TO app_platform;

    -- FR-016: consent is recorded only from an active, verified relationship with consent authority, of that child.
    -- Same rule as students_relationship_can_consent() minus its caller check: who may insert at all is decided by
    -- the S1 INSERT policy (0019); this trigger applies to every writer.
    CREATE FUNCTION consent_records_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    DECLARE v_rel record;
    BEGIN
      SELECT student_id, organization_id, status, has_consent_authority, verification_status INTO v_rel
        FROM guardian_relationships WHERE id = NEW.guardian_relationship_id;
      IF v_rel.student_id IS DISTINCT FROM NEW.student_id OR v_rel.organization_id IS DISTINCT FROM NEW.organization_id
         OR v_rel.status IS DISTINCT FROM 'active' OR v_rel.has_consent_authority IS NOT TRUE
         OR v_rel.verification_status IS DISTINCT FROM 'verified' THEN
        RAISE EXCEPTION 'relationship_not_verified' USING ERRCODE = 'P0022';
      END IF;
      RETURN NEW;
    END $$;
    REVOKE ALL ON FUNCTION consent_records_guard() FROM PUBLIC;
    CREATE TRIGGER consent_records_guard BEFORE INSERT ON consent_records
      FOR EACH ROW EXECUTE FUNCTION consent_records_guard();

    -- "withdrawn" only inside a withdrawal record, and a withdrawal record only withdraws; same organization.
    CREATE FUNCTION consent_items_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    DECLARE v_kind text; v_org uuid;
    BEGIN
      SELECT kind, organization_id INTO v_kind, v_org FROM consent_records WHERE id = NEW.record_id;
      IF v_org IS DISTINCT FROM NEW.organization_id THEN RAISE EXCEPTION 'consent item organization mismatch'; END IF;
      IF (NEW.decision = 'withdrawn') <> (v_kind = 'withdrawal') THEN
        RAISE EXCEPTION 'withdrawn decisions belong to withdrawal records only';
      END IF;
      RETURN NEW;
    END $$;
    REVOKE ALL ON FUNCTION consent_items_guard() FROM PUBLIC;
    CREATE TRIGGER consent_items_guard BEFORE INSERT ON consent_record_items
      FOR EACH ROW EXECUTE FUNCTION consent_items_guard();

    -- Consent records and their items are immutable (FR-019, Constitution IX).
    CREATE FUNCTION consent_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'consent records are immutable'; END $$;
    CREATE TRIGGER consent_records_immutable BEFORE UPDATE OR DELETE ON consent_records
      FOR EACH ROW EXECUTE FUNCTION consent_immutable();
    CREATE TRIGGER consent_records_no_truncate BEFORE TRUNCATE ON consent_records
      FOR EACH STATEMENT EXECUTE FUNCTION consent_immutable();
    CREATE TRIGGER consent_record_items_immutable BEFORE UPDATE OR DELETE ON consent_record_items
      FOR EACH ROW EXECUTE FUNCTION consent_immutable();
    CREATE TRIGGER consent_record_items_no_truncate BEFORE TRUNCATE ON consent_record_items
      FOR EACH STATEMENT EXECUTE FUNCTION consent_immutable();

    -- Effective state of one purpose for one child, WITHOUT any caller check (R2-05). Internal: used by
    -- consent_purpose_state() and app_student_levels(); never granted to application roles.
    -- Latest decision of each relationship that holds consent authority and is not ended:
    -- any withdrawn → withdrawn; granted and refused → conflict; only granted → granted; only refused → refused; none → none.
    -- (T012, Phase 2B) A GRANT counts only while its relationship is still active AND verified (FR-016, fail closed);
    -- a refusal/withdrawal counts as long as the relationship is not ended. TS twin: consent/domain/state.ts.
    CREATE FUNCTION consent_state_internal(p_student uuid, p_purpose text) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
      WITH latest AS (
        SELECT DISTINCT ON (r.guardian_relationship_id) i.decision,
          (g.status = 'active' AND g.verification_status = 'verified') AS grant_counts
        FROM consent_records r
        JOIN consent_record_items i ON i.record_id = r.id AND i.purpose_code = p_purpose
        JOIN guardian_relationships g ON g.id = r.guardian_relationship_id
        WHERE r.student_id = p_student AND g.has_consent_authority AND g.status <> 'ended'
        ORDER BY r.guardian_relationship_id, r.created_at DESC, r.id DESC
      ), counted AS (
        SELECT decision FROM latest WHERE decision <> 'granted' OR grant_counts
      )
      SELECT CASE
        WHEN bool_or(decision = 'withdrawn') THEN 'withdrawn'
        WHEN bool_or(decision = 'granted') AND bool_or(decision = 'refused') THEN 'conflict'
        WHEN bool_or(decision = 'granted') THEN 'granted'
        WHEN bool_or(decision = 'refused') THEN 'refused'
        ELSE 'none' END
      FROM counted $$;
    REVOKE ALL ON FUNCTION consent_state_internal(uuid, text) FROM PUBLIC;

    -- Public state function: 'none' when the caller has no level at all for the child (fail closed, data-model §3).
    CREATE FUNCTION consent_purpose_state(p_student uuid, p_purpose text) RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    BEGIN
      IF session_user NOT IN ('app_user', 'app_job') OR app_current_org() IS NULL
         OR NOT EXISTS (SELECT 1 FROM students WHERE id = p_student AND organization_id = app_current_org())
         OR cardinality(app_student_base_levels(p_student)) = 0 THEN
        RETURN 'none';
      END IF;
      RETURN consent_state_internal(p_student, p_purpose);
    END $$;
    REVOKE ALL ON FUNCTION consent_purpose_state(uuid, text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION consent_purpose_state(uuid, text) TO app_user, app_job;

    -- Raw decision facts for the TypeScript twin (consent gate, T029; added in Phase 2B): every decision of the purpose
    -- with the CURRENT state of its relationship — no names or content. Same caller check as consent_purpose_state;
    -- the gate computes the state in TS and denies when it disagrees with consent_purpose_state (fail closed).
    CREATE FUNCTION consent_decision_facts(p_student uuid, p_purpose text)
    RETURNS TABLE (record_id uuid, relationship_id uuid, recorded_at timestamptz, decision text, form_version_id uuid,
      relationship_status text, has_consent_authority boolean, relationship_verified boolean)
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    BEGIN
      IF session_user NOT IN ('app_user', 'app_job') OR app_current_org() IS NULL
         OR NOT EXISTS (SELECT 1 FROM students WHERE id = p_student AND organization_id = app_current_org())
         OR cardinality(app_student_base_levels(p_student)) = 0 THEN
        RETURN;
      END IF;
      RETURN QUERY SELECT r.id, r.guardian_relationship_id, r.created_at, i.decision, r.form_version_id, g.status,
          g.has_consent_authority, g.verification_status = 'verified'
        FROM consent_records r
        JOIN consent_record_items i ON i.record_id = r.id AND i.purpose_code = p_purpose
        JOIN guardian_relationships g ON g.id = r.guardian_relationship_id
        WHERE r.student_id = p_student AND r.organization_id = app_current_org();
    END $$;
    REVOKE ALL ON FUNCTION consent_decision_facts(uuid, text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION consent_decision_facts(uuid, text) TO app_user, app_job;

    -- Handler of the open "withdrawal follow-up" request for (child, purpose): keeps access to process it (FR-018).
    CREATE FUNCTION consent_withdrawal_handler(p_student uuid, p_purpose text) RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
      SELECT assignee_user_id FROM data_subject_requests
      WHERE student_id = p_student AND request_type = 'withdrawal_followup' AND related_purpose_code = p_purpose
        AND status NOT IN ('completed', 'rejected') AND assignee_user_id IS NOT NULL
      ORDER BY created_at DESC LIMIT 1 $$;
    REVOKE ALL ON FUNCTION consent_withdrawal_handler(uuid, text) FROM PUBLIC;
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
    DROP FUNCTION IF EXISTS consent_withdrawal_handler(uuid, text);
    DROP FUNCTION IF EXISTS consent_decision_facts(uuid, text);
    DROP FUNCTION IF EXISTS consent_purpose_state(uuid, text);
    DROP FUNCTION IF EXISTS consent_state_internal(uuid, text);
    DROP FUNCTION IF EXISTS platform_set_data_controls(uuid, boolean, boolean, boolean, text, uuid);
    DROP TABLE IF EXISTS org_data_controls, consent_org_settings, data_subject_requests, consent_record_items,
      consent_records, consent_form_versions, consent_purposes;
    DROP FUNCTION IF EXISTS consent_items_guard();
    DROP FUNCTION IF EXISTS consent_records_guard();
    DROP FUNCTION IF EXISTS consent_immutable();
  `.execute(db);
}
