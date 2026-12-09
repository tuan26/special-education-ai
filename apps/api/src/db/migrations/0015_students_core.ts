import { type Kysely, sql } from "kysely";

/**
 * Feature 002 — children and their lifecycle (data-model.md §2.1, §2.2; FR-001 → FR-008, FR-021 → FR-023, FR-069,
 * FR-082a; research R2-12, R2-13, R2-17, R2-20).
 *
 * RLS: tables are created with ENABLE + FORCE and the owner policy only (deny-all for app roles). The per-child
 * policies for every table of 0015–0018 are created together in 0019 (one place to review, data-model.md §5).
 * Functions that need app_student_levels (0019) are plpgsql so they resolve it at call time.
 */
const TENANT_TABLES = [
  "student_org_settings",
  "students",
  "student_details",
  "student_profile_drafts",
  "enrollments",
  "branch_transfers",
  "student_assignments",
];

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TYPE enrollment_status AS ENUM ('intake', 'active', 'paused', 'withdrawn', 'merged');
    CREATE TYPE care_role AS ENUM ('lead_teacher', 'teacher', 'lead_specialist', 'consulting_specialist');

    -- Global catalogs (no personal data; read-only for application roles). Codes are a 002↔003 contract (R2-20).
    CREATE TABLE development_domains (
      code text PRIMARY KEY CHECK (code ~ '^[A-Z_]{3,40}$'),
      name_vi text NOT NULL CHECK (length(name_vi) BETWEEN 1 AND 120),
      sort_order smallint NOT NULL,
      status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired'))
    );
    INSERT INTO development_domains (code, name_vi, sort_order) VALUES
      ('COMMUNICATION', 'Giao tiếp và ngôn ngữ', 1),
      ('SOCIAL_INTERACTION', 'Tương tác xã hội', 2),
      ('PLAY_ENGAGEMENT', 'Chơi và tham gia hoạt động', 3),
      ('SELF_CARE', 'Tự phục vụ', 4),
      ('MOTOR', 'Vận động', 5),
      ('LEARNING_SKILLS', 'Kỹ năng học tập', 6),
      ('EMOTION_REGULATION', 'Điều hòa cảm xúc', 7),
      ('ADAPTIVE', 'Khả năng thích nghi', 8),
      ('SENSORY', 'Nhu cầu hỗ trợ cảm giác', 9);

    CREATE TABLE source_categories (
      code text PRIMARY KEY CHECK (code IN ('N1_EXTERNAL_PROFESSIONAL', 'N2_EDUCATIONAL_ASSESSMENT',
        'N3_TEACHER_OBSERVATION', 'N4_PARENT_REPORTED', 'N5_SPECIALIST_JUDGEMENT', 'N6_AI_SUGGESTED', 'SYSTEM')),
      name_vi text NOT NULL,
      locked boolean NOT NULL DEFAULT false,
      manual_selectable boolean NOT NULL DEFAULT true
    );
    INSERT INTO source_categories (code, name_vi, locked, manual_selectable) VALUES
      ('N1_EXTERNAL_PROFESSIONAL', 'Cơ sở chuyên môn bên ngoài', false, false),
      ('N2_EDUCATIONAL_ASSESSMENT', 'Đánh giá giáo dục', false, true),
      ('N3_TEACHER_OBSERVATION', 'Giáo viên quan sát', false, true),
      ('N4_PARENT_REPORTED', 'Phụ huynh cung cấp', false, true),
      ('N5_SPECIALIST_JUDGEMENT', 'Nhận định chuyên gia', false, true),
      ('N6_AI_SUGGESTED', 'AI đề xuất', true, false),
      ('SYSTEM', 'Hệ thống', false, false);

    CREATE TABLE student_org_settings (
      organization_id uuid PRIMARY KEY REFERENCES organizations (id),
      code_prefix text NOT NULL DEFAULT 'HS' CHECK (code_prefix ~ '^[A-Z0-9]{1,6}$'),
      code_padding smallint NOT NULL DEFAULT 5 CHECK (code_padding BETWEEN 3 AND 8),
      next_code_seq integer NOT NULL DEFAULT 1 CHECK (next_code_seq >= 1),
      second_verifier_required boolean NOT NULL DEFAULT true,
      version integer NOT NULL DEFAULT 1,
      updated_at timestamptz NOT NULL DEFAULT now(),
      updated_by uuid REFERENCES users (id)
    );

    -- Random 10-character base32 label (FR-017a "pseudonym for AI"); derived from random bytes, never from identity.
    CREATE FUNCTION students_new_pseudonym() RETURNS text LANGUAGE sql VOLATILE AS $$
      SELECT string_agg(substr('ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', (get_byte(b, i) % 32) + 1, 1), '' ORDER BY i)
      FROM (SELECT uuid_send(gen_random_uuid()) AS b) r,
           unnest(ARRAY[0, 1, 2, 3, 4, 5, 7, 9, 10, 11]) AS i $$;
    REVOKE ALL ON FUNCTION students_new_pseudonym() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION students_new_pseudonym() TO app_user, app_job;

    CREATE TABLE students (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      student_code text NOT NULL CHECK (length(student_code) BETWEEN 1 AND 32),
      full_name text NOT NULL CHECK (length(full_name) BETWEEN 1 AND 120 AND btrim(full_name) <> ''
        AND full_name IS NFC NORMALIZED),
      preferred_name text CHECK (length(preferred_name) <= 60),
      name_search text NOT NULL CHECK (length(name_search) BETWEEN 1 AND 160),
      birth_month date NOT NULL CHECK (extract(day FROM birth_month) = 1),
      current_branch_id uuid NOT NULL REFERENCES branches (id),
      enrollment_status enrollment_status NOT NULL DEFAULT 'intake',
      merged_into_id uuid REFERENCES students (id),
      photo_file_id uuid REFERENCES file_objects (id),
      pseudonym_label text NOT NULL DEFAULT students_new_pseudonym() CHECK (pseudonym_label ~ '^[A-Z2-7]{10}$'),
      is_synthetic boolean NOT NULL,
      import_batch_id uuid,
      import_row_id uuid UNIQUE,
      created_by uuid REFERENCES users (id),
      version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT students_merged_state CHECK ((enrollment_status = 'merged') = (merged_into_id IS NOT NULL)),
      CONSTRAINT students_not_merged_into_self CHECK (merged_into_id <> id),
      UNIQUE (organization_id, student_code),
      UNIQUE (organization_id, pseudonym_label)
    );
    CREATE INDEX students_org_name ON students (organization_id, name_search);
    CREATE INDEX students_org_branch ON students (organization_id, current_branch_id, enrollment_status);
    CREATE TRIGGER students_touch BEFORE UPDATE ON students FOR EACH ROW EXECUTE FUNCTION app_touch_updated_at();

    CREATE TABLE student_details (
      student_id uuid PRIMARY KEY REFERENCES students (id),
      organization_id uuid NOT NULL REFERENCES organizations (id),
      date_of_birth date NOT NULL CHECK (date_of_birth <= current_date),
      dob_precision text NOT NULL DEFAULT 'day' CHECK (dob_precision IN ('day', 'month')),
      gender text CHECK (gender IN ('female', 'male', 'other', 'unspecified')),
      home_language text CHECK (length(home_language) <= 60),
      group_label text CHECK (length(group_label) <= 60),
      admin_note text CHECK (length(admin_note) <= 1000),
      version integer NOT NULL DEFAULT 1,
      updated_at timestamptz NOT NULL DEFAULT now(),
      updated_by uuid REFERENCES users (id),
      CONSTRAINT student_details_month_precision CHECK (dob_precision = 'day' OR extract(day FROM date_of_birth) = 1)
    );
    CREATE TRIGGER student_details_touch BEFORE UPDATE ON student_details FOR EACH ROW EXECUTE FUNCTION app_touch_updated_at();

    CREATE TABLE student_profile_drafts (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      created_by uuid NOT NULL REFERENCES users (id),
      payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object' AND pg_column_size(payload) <= 65536),
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days'
    );
    CREATE INDEX student_profile_drafts_owner ON student_profile_drafts (organization_id, created_by);
    -- FR-082a: a draft expires 7 days after its last change.
    CREATE FUNCTION students_draft_touch() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN NEW.updated_at := now(); NEW.expires_at := now() + interval '7 days'; RETURN NEW; END $$;
    CREATE TRIGGER student_profile_drafts_touch BEFORE UPDATE ON student_profile_drafts
      FOR EACH ROW EXECUTE FUNCTION students_draft_touch();

    CREATE TABLE enrollments (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      student_id uuid NOT NULL REFERENCES students (id),
      branch_id uuid NOT NULL REFERENCES branches (id),
      status enrollment_status NOT NULL CHECK (status <> 'merged'),
      starts_on date NOT NULL,
      ends_on date CHECK (ends_on >= starts_on),
      end_reason_code text CHECK (end_reason_code IN ('transfer', 'withdrawn', 'paused', 'reopened', 'merged', 'correction')),
      end_reason_note text CHECK (length(end_reason_note) <= 300),
      created_by uuid REFERENCES users (id),
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT enrollments_end_reason CHECK (end_reason_code IS NULL OR ends_on IS NOT NULL)
    );
    CREATE UNIQUE INDEX enrollments_one_open ON enrollments (student_id) WHERE ends_on IS NULL;

    CREATE TABLE branch_transfers (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      student_id uuid NOT NULL REFERENCES students (id),
      from_branch_id uuid NOT NULL REFERENCES branches (id),
      to_branch_id uuid NOT NULL REFERENCES branches (id),
      effective_on date NOT NULL,
      reason_code text NOT NULL CHECK (reason_code ~ '^[a-z][a-z0-9_]{1,40}$'),
      reason_note text CHECK (length(reason_note) <= 300),
      status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'accepted', 'rejected', 'expired', 'cancelled', 'applied')),
      requested_by uuid NOT NULL REFERENCES users (id),
      decided_by uuid REFERENCES users (id),
      decided_at timestamptz,
      kept_assignment_ids uuid[] NOT NULL DEFAULT '{}',
      expires_at timestamptz NOT NULL DEFAULT now() + interval '14 days',
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT branch_transfers_distinct CHECK (to_branch_id <> from_branch_id)
    );
    CREATE UNIQUE INDEX branch_transfers_one_pending ON branch_transfers (student_id) WHERE status = 'pending';
    CREATE TRIGGER branch_transfers_touch BEFORE UPDATE ON branch_transfers FOR EACH ROW EXECUTE FUNCTION app_touch_updated_at();

    CREATE TABLE student_assignments (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      student_id uuid NOT NULL REFERENCES students (id),
      membership_id uuid NOT NULL REFERENCES memberships (id),
      care_role care_role NOT NULL,
      starts_on date NOT NULL DEFAULT current_date,
      ends_on date CHECK (ends_on >= starts_on),
      assigned_by uuid REFERENCES users (id),
      ended_by uuid REFERENCES users (id),
      end_reason_code text CHECK (end_reason_code IN
        ('manual', 'membership_deactivated', 'role_revoked', 'transferred', 'withdrawn')),
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT student_assignments_end CHECK ((ends_on IS NULL) = (end_reason_code IS NULL))
    );
    CREATE UNIQUE INDEX student_assignments_one_lead_specialist ON student_assignments (student_id)
      WHERE care_role = 'lead_specialist' AND ends_on IS NULL;
    CREATE UNIQUE INDEX student_assignments_one_lead_teacher ON student_assignments (student_id)
      WHERE care_role = 'lead_teacher' AND ends_on IS NULL;
    CREATE UNIQUE INDEX student_assignments_no_duplicate ON student_assignments (student_id, membership_id, care_role)
      WHERE ends_on IS NULL;
    CREATE INDEX student_assignments_member ON student_assignments (membership_id) WHERE ends_on IS NULL;

    -- FR-069 / R2-17: real-data lock enforced in the database for EVERY writer (trigger, not only a policy).
    -- Synthetic organization → is_synthetic forced true. Otherwise allowed only when the platform enabled real data;
    -- no org_data_controls row = locked (fail closed).
    CREATE FUNCTION students_real_data_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    DECLARE v_org_synthetic boolean; v_enabled boolean;
    BEGIN
      SELECT is_synthetic INTO v_org_synthetic FROM organizations WHERE id = NEW.organization_id;
      IF v_org_synthetic IS NULL THEN RAISE EXCEPTION 'unknown organization'; END IF;
      IF v_org_synthetic THEN
        NEW.is_synthetic := true;
        RETURN NEW;
      END IF;
      IF TG_OP = 'UPDATE' AND NEW.organization_id = OLD.organization_id AND NEW.is_synthetic = OLD.is_synthetic THEN
        RETURN NEW;
      END IF;
      IF to_regclass('public.org_data_controls') IS NOT NULL THEN
        SELECT real_data_enabled INTO v_enabled FROM org_data_controls WHERE organization_id = NEW.organization_id;
      END IF;
      IF coalesce(v_enabled, false) THEN RETURN NEW; END IF;
      RAISE EXCEPTION 'real_data_locked' USING ERRCODE = 'P0021',
        HINT = 'Organization is not synthetic and real data is not enabled by the platform (FR-069)';
    END $$;
    REVOKE ALL ON FUNCTION students_real_data_guard() FROM PUBLIC;
    CREATE TRIGGER students_real_data_guard BEFORE INSERT OR UPDATE OF is_synthetic, organization_id ON students
      FOR EACH ROW EXECUTE FUNCTION students_real_data_guard();

    -- R2-13: allocates the next student code under a row lock. Only roles that may create children
    -- (owner, branch manager, admin staff — student.create) can allocate; settings row is created on first use.
    CREATE FUNCTION students_allocate_code() RETURNS text
    LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    DECLARE v_org uuid := app_current_org(); v_row student_org_settings;
    BEGIN
      IF session_user NOT IN ('app_user', 'app_job') THEN RAISE EXCEPTION 'not allowed'; END IF;
      IF v_org IS NULL OR app_current_user() IS NULL THEN RAISE EXCEPTION 'tenant context required'; END IF;
      IF app_current_role() IS NULL OR app_current_role() NOT IN ('owner', 'branch_manager', 'admin_staff')
         OR NOT EXISTS (
           SELECT 1 FROM role_assignments ra JOIN memberships m ON m.id = ra.membership_id
           WHERE m.organization_id = v_org AND m.user_id = app_current_user() AND m.status = 'active'
             AND ra.role = app_current_role() AND ra.revoked_at IS NULL) THEN
        RAISE EXCEPTION 'not allowed';
      END IF;
      INSERT INTO student_org_settings (organization_id) VALUES (v_org) ON CONFLICT (organization_id) DO NOTHING;
      UPDATE student_org_settings SET next_code_seq = next_code_seq + 1
        WHERE organization_id = v_org RETURNING * INTO v_row;
      RETURN v_row.code_prefix || lpad((v_row.next_code_seq - 1)::text, v_row.code_padding, '0');
    END $$;
    REVOKE ALL ON FUNCTION students_allocate_code() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION students_allocate_code() TO app_user, app_job;

    -- FR-005 / R2-12: duplicate candidates across the WHOLE organization, minimal output (id, code, branch, in_scope).
    -- Matching: (a) normalized name + date of birth (or month/year when precision = month); (b) student code;
    -- (c) guardian phone (E.164) + birth year. Callers: roles that create/import children only.
    CREATE FUNCTION students_find_duplicates(p_name_search text, p_dob date, p_precision text, p_phone_e164 text,
      p_code text)
    RETURNS TABLE (student_id uuid, student_code text, branch_id uuid, in_scope boolean)
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    DECLARE v_org uuid := app_current_org();
    BEGIN
      IF session_user NOT IN ('app_user', 'app_job') OR v_org IS NULL OR app_current_user() IS NULL
         OR coalesce(app_current_role(), '') NOT IN ('owner', 'branch_manager', 'admin_staff') THEN
        RETURN;
      END IF;
      RETURN QUERY
        SELECT s.id, s.student_code, s.current_branch_id, 'S0' = ANY (app_student_levels(s.id))
        FROM students s
        LEFT JOIN student_details d ON d.student_id = s.id
        WHERE s.organization_id = v_org AND s.enrollment_status <> 'merged' AND (
          (p_name_search IS NOT NULL AND p_dob IS NOT NULL AND s.name_search = p_name_search AND (
            (coalesce(p_precision, 'day') = 'day' AND d.dob_precision = 'day' AND d.date_of_birth = p_dob)
            OR s.birth_month = date_trunc('month', p_dob)::date AND
               (coalesce(p_precision, 'day') = 'month' OR d.dob_precision = 'month')))
          OR (p_code IS NOT NULL AND s.student_code = p_code)
          OR (p_phone_e164 IS NOT NULL AND p_dob IS NOT NULL
              AND extract(year FROM s.birth_month) = extract(year FROM p_dob)
              AND EXISTS (SELECT 1 FROM guardian_relationships r JOIN guardians g ON g.id = r.guardian_id
                          WHERE r.student_id = s.id AND r.status <> 'ended' AND g.phone_e164 = p_phone_e164)));
    END $$;
    REVOKE ALL ON FUNCTION students_find_duplicates(text, date, text, text, text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION students_find_duplicates(text, date, text, text, text) TO app_user, app_job;

    GRANT SELECT ON development_domains, source_categories TO app_user, app_job;
  `.execute(db);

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
    DROP FUNCTION IF EXISTS students_find_duplicates(text, date, text, text, text);
    DROP FUNCTION IF EXISTS students_allocate_code();
    DROP TABLE IF EXISTS student_assignments, branch_transfers, enrollments, student_profile_drafts, student_details,
      students, student_org_settings, source_categories, development_domains;
    DROP FUNCTION IF EXISTS students_real_data_guard();
    DROP FUNCTION IF EXISTS students_draft_touch();
    DROP FUNCTION IF EXISTS students_new_pseudonym();
    DROP TYPE IF EXISTS care_role;
    DROP TYPE IF EXISTS enrollment_status;
  `.execute(db);
}
