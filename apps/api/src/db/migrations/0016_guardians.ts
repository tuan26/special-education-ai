import { type Kysely, sql } from "kysely";

/**
 * Feature 002 — guardians, relationships (with V1 verification) and parent account links
 * (data-model.md §2.3; FR-010 → FR-013, FR-026 → FR-030, FR-027a/b, FR-028; research R2-06).
 * Per-child RLS policies are created in 0019.
 */
const TENANT_TABLES = ["guardians", "guardian_relationships", "guardian_account_links"];
const EVIDENCE = `ARRAY['birth_certificate', 'guardianship_decision', 'guardian_id_document', 'other']::text[]`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(
      `
    CREATE TABLE guardians (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      full_name text NOT NULL CHECK (length(full_name) BETWEEN 1 AND 120 AND btrim(full_name) <> ''
        AND full_name IS NFC NORMALIZED),
      name_search text NOT NULL CHECK (length(name_search) BETWEEN 1 AND 160),
      phone_e164 text NOT NULL CHECK (phone_e164 ~ '^\\+84[0-9]{9,10}$'),
      email text CHECK (email = lower(email) AND length(email) <= 254 AND email ~ '^[^@\\s]+@[^@\\s]+$'),
      address text CHECK (length(address) <= 300),
      contact_note text CHECK (length(contact_note) <= 300),
      import_batch_id uuid,
      import_row_id uuid UNIQUE,
      created_by uuid REFERENCES users (id),
      version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX guardians_org_phone ON guardians (organization_id, phone_e164);
    CREATE INDEX guardians_org_email ON guardians (organization_id, email) WHERE email IS NOT NULL;
    CREATE TRIGGER guardians_touch BEFORE UPDATE ON guardians FOR EACH ROW EXECUTE FUNCTION app_touch_updated_at();

    CREATE TABLE guardian_relationships (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      student_id uuid NOT NULL REFERENCES students (id),
      guardian_id uuid NOT NULL REFERENCES guardians (id),
      relation_type text NOT NULL CHECK (relation_type IN
        ('mother', 'father', 'grandparent', 'sibling', 'legal_guardian', 'other_caregiver')),
      has_consent_authority boolean NOT NULL DEFAULT false,
      may_be_contacted boolean NOT NULL DEFAULT true,
      is_primary_contact boolean NOT NULL DEFAULT false,
      status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'restricted', 'ended')),
      restriction_reason_code text CHECK (restriction_reason_code ~ '^[a-z][a-z0-9_]{1,40}$'),
      restriction_note text CHECK (length(restriction_note) <= 200),
      starts_on date NOT NULL DEFAULT current_date,
      ends_on date CHECK (ends_on >= starts_on),
      verification_status text NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified', 'verified')),
      verified_by uuid REFERENCES users (id),
      verified_at timestamptz,
      verification_method text CHECK (verification_method IN ('V1_IN_PERSON_ORIGINALS', 'V2_PRIOR_ENROLLMENT_RECORDS')),
      evidence_types text[] NOT NULL DEFAULT '{}' CHECK (evidence_types <@ ${EVIDENCE}),
      verification_note text CHECK (length(verification_note) <= 300),
      recorded_by uuid REFERENCES users (id),
      import_batch_id uuid,
      import_row_id uuid UNIQUE,
      version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT guardian_relationships_restricted CHECK (status <> 'restricted' OR restriction_reason_code IS NOT NULL),
      CONSTRAINT guardian_relationships_verified CHECK (verification_status = 'unverified'
        OR (verified_by IS NOT NULL AND verified_at IS NOT NULL AND verification_method IS NOT NULL))
    );
    CREATE UNIQUE INDEX guardian_relationships_pair ON guardian_relationships (student_id, guardian_id)
      WHERE status <> 'ended';
    CREATE UNIQUE INDEX guardian_relationships_primary ON guardian_relationships (student_id)
      WHERE is_primary_contact AND status = 'active';
    CREATE INDEX guardian_relationships_guardian ON guardian_relationships (guardian_id);
    CREATE TRIGGER guardian_relationships_touch BEFORE UPDATE ON guardian_relationships
      FOR EACH ROW EXECUTE FUNCTION app_touch_updated_at();

    CREATE TABLE guardian_account_links (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      relationship_id uuid NOT NULL REFERENCES guardian_relationships (id),
      membership_id uuid NOT NULL REFERENCES memberships (id),
      status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected', 'revoked')),
      created_by uuid REFERENCES users (id),
      verified_by uuid REFERENCES users (id),
      verified_at timestamptz,
      verification_method text CHECK (verification_method IN ('V1_IN_PERSON_ORIGINALS', 'V2_PRIOR_ENROLLMENT_RECORDS')),
      evidence_types text[] NOT NULL DEFAULT '{}' CHECK (evidence_types <@ ${EVIDENCE}),
      decision_note text CHECK (length(decision_note) <= 300),
      revoked_at timestamptz,
      revoked_by uuid REFERENCES users (id),
      revoke_reason_code text CHECK (revoke_reason_code IN ('relationship_ended', 'relationship_restricted',
        'guardian_request', 'student_withdrawn', 'student_merged', 'account_deactivated', 'relationship_changed', 'manual')),
      version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT guardian_account_links_verified CHECK (status <> 'verified' OR (verified_by IS NOT NULL AND verified_at IS NOT NULL)),
      CONSTRAINT guardian_account_links_revoked CHECK (status <> 'revoked' OR (revoked_at IS NOT NULL AND revoke_reason_code IS NOT NULL))
    );
    CREATE UNIQUE INDEX guardian_account_links_open ON guardian_account_links (relationship_id, membership_id)
      WHERE status IN ('pending', 'verified');
    CREATE INDEX guardian_account_links_member ON guardian_account_links (membership_id) WHERE status = 'verified';
    CREATE TRIGGER guardian_account_links_touch BEFORE UPDATE ON guardian_account_links
      FOR EACH ROW EXECUTE FUNCTION app_touch_updated_at();

    -- FR-028: changing the relation type or the consent authority of a VERIFIED relationship voids the verification.
    CREATE FUNCTION guardian_relationship_reverify() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF OLD.verification_status = 'verified' AND NEW.verification_status = 'verified'
         AND (NEW.relation_type IS DISTINCT FROM OLD.relation_type
              OR NEW.has_consent_authority IS DISTINCT FROM OLD.has_consent_authority) THEN
        NEW.verification_status := 'unverified';
        NEW.verified_by := NULL;
        NEW.verified_at := NULL;
        NEW.verification_method := NULL;
        NEW.evidence_types := '{}';
        NEW.verification_note := NULL;
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER guardian_relationship_reverify BEFORE UPDATE ON guardian_relationships
      FOR EACH ROW EXECUTE FUNCTION guardian_relationship_reverify();

    -- FR-013, FR-028: links follow their relationship (definer: the editor may not see every link row).
    -- unverified → verified links back to pending; restricted/ended → open links revoked.
    CREATE FUNCTION guardian_relationship_cascade_links() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    BEGIN
      IF NEW.status IN ('restricted', 'ended') AND OLD.status IS DISTINCT FROM NEW.status THEN
        UPDATE guardian_account_links SET status = 'revoked', revoked_at = now(),
          revoke_reason_code = CASE NEW.status WHEN 'ended' THEN 'relationship_ended' ELSE 'relationship_restricted' END
          WHERE relationship_id = NEW.id AND organization_id = NEW.organization_id AND status IN ('pending', 'verified');
      ELSIF OLD.verification_status = 'verified' AND NEW.verification_status = 'unverified' THEN
        UPDATE guardian_account_links SET status = 'pending', verified_by = NULL, verified_at = NULL
          WHERE relationship_id = NEW.id AND organization_id = NEW.organization_id AND status = 'verified';
      END IF;
      RETURN NULL;
    END $$;
    REVOKE ALL ON FUNCTION guardian_relationship_cascade_links() FROM PUBLIC;
    CREATE TRIGGER guardian_relationship_cascade_links AFTER UPDATE ON guardian_relationships
      FOR EACH ROW EXECUTE FUNCTION guardian_relationship_cascade_links();

    -- D-32 / FR-027a: a link is verified only for a verified ACTIVE relationship of the same organization, to a member
    -- holding the parent role, and never by the account holder themself.
    CREATE FUNCTION guardian_link_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    DECLARE v_rel record; v_member record;
    BEGIN
      SELECT organization_id, status, verification_status INTO v_rel FROM guardian_relationships WHERE id = NEW.relationship_id;
      SELECT organization_id, user_id INTO v_member FROM memberships WHERE id = NEW.membership_id;
      IF v_rel.organization_id IS DISTINCT FROM NEW.organization_id
         OR v_member.organization_id IS DISTINCT FROM NEW.organization_id THEN
        RAISE EXCEPTION 'guardian link organization mismatch';
      END IF;
      IF NEW.status = 'verified' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'verified'
                                       OR NEW.verified_by IS DISTINCT FROM OLD.verified_by) THEN
        IF NEW.verified_by = v_member.user_id THEN
          RAISE EXCEPTION 'link_self_verification' USING ERRCODE = 'P0023';
        END IF;
        IF v_rel.status <> 'active' OR v_rel.verification_status <> 'verified' THEN
          RAISE EXCEPTION 'relationship_not_verified' USING ERRCODE = 'P0022';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM role_assignments WHERE membership_id = NEW.membership_id AND role = 'parent'
                       AND revoked_at IS NULL) THEN
          RAISE EXCEPTION 'link_requires_parent_role' USING ERRCODE = 'P0024';
        END IF;
      END IF;
      RETURN NEW;
    END $$;
    REVOKE ALL ON FUNCTION guardian_link_guard() FROM PUBLIC;
    CREATE TRIGGER guardian_link_guard BEFORE INSERT OR UPDATE ON guardian_account_links
      FOR EACH ROW EXECUTE FUNCTION guardian_link_guard();

    -- FR-011: "a guardian with this phone/e-mail exists somewhere in the organization" — boolean only.
    CREATE FUNCTION guardians_exist_in_org(p_phone_e164 text, p_email text) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    BEGIN
      IF session_user NOT IN ('app_user', 'app_job') OR app_current_org() IS NULL OR app_current_user() IS NULL
         OR coalesce(app_current_role(), '') NOT IN ('owner', 'branch_manager', 'admin_staff') THEN
        RETURN false;
      END IF;
      RETURN EXISTS (SELECT 1 FROM guardians g WHERE g.organization_id = app_current_org()
        AND ((p_phone_e164 IS NOT NULL AND g.phone_e164 = p_phone_e164)
             OR (p_email IS NOT NULL AND g.email = lower(p_email))));
    END $$;

    -- Permission matrix: teachers see only the primary contact name + whether a guardian is "restricted".
    -- Returned only when the caller acts as a teacher assigned to the child (base S2 level, data-model §3).
    CREATE FUNCTION students_teacher_contact(p_student uuid)
    RETURNS TABLE (primary_contact_name text, has_restricted_guardian boolean)
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    BEGIN
      IF session_user NOT IN ('app_user', 'app_job') OR app_current_role() IS DISTINCT FROM 'teacher'
         OR NOT ('S2' = ANY (app_student_base_levels(p_student))) THEN
        RETURN;
      END IF;
      RETURN QUERY SELECT
        (SELECT g.full_name FROM guardian_relationships r JOIN guardians g ON g.id = r.guardian_id
          WHERE r.student_id = p_student AND r.organization_id = app_current_org()
            AND r.is_primary_contact AND r.status = 'active' LIMIT 1),
        EXISTS (SELECT 1 FROM guardian_relationships r WHERE r.student_id = p_student
          AND r.organization_id = app_current_org() AND r.status = 'restricted');
    END $$;

    -- FR-016: the relationship may give consent (active + consent authority + verified). False when the caller has
    -- no level at all for the child (fail closed).
    CREATE FUNCTION students_relationship_can_consent(p_relationship uuid) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    DECLARE v_rel record;
    BEGIN
      IF session_user NOT IN ('app_user', 'app_job') OR app_current_org() IS NULL THEN RETURN false; END IF;
      SELECT student_id, status, has_consent_authority, verification_status INTO v_rel
        FROM guardian_relationships WHERE id = p_relationship AND organization_id = app_current_org();
      IF NOT FOUND OR cardinality(app_student_base_levels(v_rel.student_id)) = 0 THEN RETURN false; END IF;
      RETURN v_rel.status = 'active' AND v_rel.has_consent_authority AND v_rel.verification_status = 'verified';
    END $$;

    REVOKE ALL ON FUNCTION guardians_exist_in_org(text, text), students_teacher_contact(uuid),
      students_relationship_can_consent(uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION guardians_exist_in_org(text, text), students_teacher_contact(uuid),
      students_relationship_can_consent(uuid) TO app_user, app_job;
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
    DROP FUNCTION IF EXISTS students_relationship_can_consent(uuid);
    DROP FUNCTION IF EXISTS students_teacher_contact(uuid);
    DROP FUNCTION IF EXISTS guardians_exist_in_org(text, text);
    DROP TABLE IF EXISTS guardian_account_links, guardian_relationships, guardians;
    DROP FUNCTION IF EXISTS guardian_link_guard();
    DROP FUNCTION IF EXISTS guardian_relationship_cascade_links();
    DROP FUNCTION IF EXISTS guardian_relationship_reverify();
  `.execute(db);
}
