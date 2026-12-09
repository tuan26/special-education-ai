import { type Kysely, sql } from "kysely";

/**
 * Feature 002 T198 (FR-074, FR-064, FR-006; runbooks R3 and R6) — audit of the two manual operations that no product
 * screen offers: permanent erasure of personal data (`ops.manual_erasure`) and splitting a wrongly merged profile
 * (`ops.manual_split`). Both are run by an operations engineer with a reviewed SQL script and written founder approval,
 * through the CLI `ops:manual-erasure` / `ops:manual-split` (students/cli/manual-operation.ts), which runs, in ONE
 * transaction as the owner role: `ops_manual_begin` → the reviewed script → `ops_manual_record` → COMMIT. The audit
 * row therefore commits if and only if the change commits.
 *
 * - `ops_manual_begin(kind, org, student)` opens the maintenance window of the transaction (0026: the only way past
 *   the append-only / immutable guards, e.g. timeline events moved back to a split profile) and returns the child's
 *   branch at that moment (the child may no longer exist when the audit is written).
 * - `ops_manual_record(…)` requires the window of THIS transaction and the same kind, validates that the audit holds
 *   identifiers only (scope = allow-listed table → list of UUIDs, reason = code from a fixed list, approval reference
 *   = short ticket id, approver = user id of a platform administrator or the organization owner), appends the audit
 *   event through `audit_append` (actor `platform_admin`, target the child) and closes the window.
 *
 * Audit rows are append-only and have no foreign key to the child, so they stay after personal data is erased
 * (FR-074: "audit nghiệp vụ được giữ khi dữ liệu cá nhân bị xóa/hạn chế"). Neither function is granted to any
 * application role: only the owner role (CLI: app_migrator + SET ROLE app_owner) can run them.
 */
const OPS_SCOPE_TABLES = [
  "students",
  "student_details",
  "enrollments",
  "guardians",
  "guardian_relationships",
  "guardian_account_links",
  "consent_records",
  "data_subject_requests",
  "student_assignments",
  "student_documents",
  "external_assessments",
  "external_assessment_contents",
  "external_assessment_documents",
  "shared_recommendations",
  "prior_educational_assessments",
  "student_profile_items",
  "development_profile_domains",
  "student_profile_section_states",
  "record_revisions",
  "timeline_events",
  "sensitive_access_sessions",
  "branch_transfers",
  "file_objects",
];
const list = (xs: readonly string[]) => `ARRAY[${xs.map((x) => `'${x}'`).join(", ")}]::text[]`;

const UP = `
  ALTER TABLE maintenance_windows DROP CONSTRAINT maintenance_windows_op_check;
  ALTER TABLE maintenance_windows ADD CONSTRAINT maintenance_windows_op_check
    CHECK (op IN ('merge', 'delete_mistaken', 'import_undo', 'manual_erasure', 'manual_split'));

  CREATE FUNCTION ops_manual_begin(p_kind text, p_org uuid, p_student uuid) RETURNS uuid
  LANGUAGE plpgsql VOLATILE SET search_path = public, pg_temp AS $$
  DECLARE v_branch uuid;
  BEGIN
    IF current_user <> 'app_owner' OR session_user IN ('app_user', 'app_job', 'app_platform') THEN
      RAISE EXCEPTION 'not permitted' USING ERRCODE = '42501';
    END IF;
    IF p_kind NOT IN ('erasure', 'split') THEN RAISE EXCEPTION 'unknown manual operation' USING ERRCODE = '22023'; END IF;
    SELECT current_branch_id INTO v_branch FROM students WHERE id = p_student AND organization_id = p_org FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'student not found in organization' USING ERRCODE = 'P0040'; END IF;
    IF p_kind = 'split' AND NOT EXISTS (SELECT 1 FROM students WHERE id = p_student AND enrollment_status = 'merged') THEN
      RAISE EXCEPTION 'split needs the merged (source) profile' USING ERRCODE = 'P0041';
    END IF;
    PERFORM app_maintenance_open('manual_' || p_kind);
    RETURN v_branch;
  END $$;
  REVOKE ALL ON FUNCTION ops_manual_begin(text, uuid, uuid) FROM PUBLIC;

  CREATE FUNCTION ops_manual_record(
    p_kind text, p_org uuid, p_student uuid, p_branch uuid, p_scope jsonb, p_reason text, p_approval_ref text,
    p_approver uuid, p_operator text, p_script_sha256 text, p_related_student uuid, p_id uuid
  ) RETURNS uuid
  LANGUAGE plpgsql VOLATILE SET search_path = public, pg_temp AS $$
  DECLARE
    -- The audit id comes from the caller (application UUID v7, like every other identifier — leak-scan test).
    v_id uuid := p_id;
    v_key text;
    v_ids jsonb;
    v_total integer := 0;
    v_after jsonb;
  BEGIN
    IF current_user <> 'app_owner' OR session_user IN ('app_user', 'app_job', 'app_platform') THEN
      RAISE EXCEPTION 'not permitted' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM maintenance_windows WHERE xact = pg_current_xact_id() AND op = 'manual_' || p_kind) THEN
      RAISE EXCEPTION 'ops_manual_begin was not called in this transaction' USING ERRCODE = 'P0042';
    END IF;
    IF p_id IS NULL OR substr(p_id::text, 15, 1) <> '7' THEN
      RAISE EXCEPTION 'audit id must be a UUID v7' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM organizations WHERE id = p_org) THEN
      RAISE EXCEPTION 'unknown organization' USING ERRCODE = '22023';
    END IF;
    -- Reason: a code only (never free text that could carry personal content).
    IF NOT ((p_kind = 'erasure' AND p_reason IN ('guardian_request', 'retention_expired', 'created_by_mistake',
                                                 'legal_obligation'))
            OR (p_kind = 'split' AND p_reason IN ('mistaken_merge'))) THEN
      RAISE EXCEPTION 'reason must be one of the allowed codes' USING ERRCODE = '22023';
    END IF;
    IF p_approval_ref IS NULL OR p_approval_ref !~ '^[A-Z0-9][A-Z0-9._/-]{2,39}$' THEN
      RAISE EXCEPTION 'approval reference must be a ticket id (A-Z, 0-9, . _ / -)' USING ERRCODE = '22023';
    END IF;
    IF p_approver IS NULL OR NOT (
         EXISTS (SELECT 1 FROM platform_admins WHERE user_id = p_approver)
         OR EXISTS (SELECT 1 FROM memberships m JOIN role_assignments ra ON ra.membership_id = m.id
                    WHERE m.organization_id = p_org AND m.user_id = p_approver AND ra.role = 'owner'
                      AND ra.revoked_at IS NULL)) THEN
      RAISE EXCEPTION 'approver must be a platform administrator or the organization owner' USING ERRCODE = '22023';
    END IF;
    IF p_operator IS NULL OR length(btrim(p_operator)) NOT BETWEEN 1 AND 120 THEN
      RAISE EXCEPTION 'operator required' USING ERRCODE = '22023';
    END IF;
    IF p_script_sha256 IS NULL OR p_script_sha256 !~ '^[0-9a-f]{64}$' THEN
      RAISE EXCEPTION 'script sha256 required' USING ERRCODE = '22023';
    END IF;
    IF p_kind = 'split' AND (p_related_student IS NULL OR p_related_student = p_student) THEN
      RAISE EXCEPTION 'split needs the kept profile id' USING ERRCODE = '22023';
    END IF;
    -- Scope: { "<allow-listed table>": ["<uuid>", …] } — identifiers only.
    IF p_scope IS NULL OR jsonb_typeof(p_scope) <> 'object' OR p_scope = '{}'::jsonb THEN
      RAISE EXCEPTION 'scope must list the affected records' USING ERRCODE = '22023';
    END IF;
    FOR v_key, v_ids IN SELECT key, value FROM jsonb_each(p_scope) LOOP
      IF NOT (v_key = ANY (${list(OPS_SCOPE_TABLES)})) THEN
        RAISE EXCEPTION 'scope table % is not allowed', v_key USING ERRCODE = '22023';
      END IF;
      IF jsonb_typeof(v_ids) <> 'array' OR jsonb_array_length(v_ids) = 0 OR EXISTS (
           SELECT 1 FROM jsonb_array_elements(v_ids) e
           WHERE jsonb_typeof(e) <> 'string'
              OR (e #>> '{}') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') THEN
        RAISE EXCEPTION 'scope % must be a non-empty list of ids', v_key USING ERRCODE = '22023';
      END IF;
      v_total := v_total + jsonb_array_length(v_ids);
    END LOOP;
    IF v_total > 20000 THEN RAISE EXCEPTION 'scope too large' USING ERRCODE = '22023'; END IF;

    v_after := jsonb_build_object('scope', p_scope, 'approvalRef', p_approval_ref, 'approvedBy', p_approver,
      'operator', btrim(p_operator), 'scriptSha256', p_script_sha256, 'count', v_total);
    IF p_kind = 'split' THEN v_after := v_after || jsonb_build_object('keptStudentId', p_related_student); END IF;
    PERFORM audit_append(v_id, p_org, p_branch, 'platform_admin', NULL, 'ops.manual_' || p_kind, 'student', p_student,
      'success', NULL, v_after, p_reason, NULL, 'cli', NULL);
    PERFORM app_maintenance_close();
    RETURN v_id;
  END $$;
  REVOKE ALL ON FUNCTION ops_manual_record(text, uuid, uuid, uuid, jsonb, text, text, uuid, text, text, uuid, uuid) FROM PUBLIC;
`;

const DOWN = `
  DROP FUNCTION ops_manual_record(text, uuid, uuid, uuid, jsonb, text, text, uuid, text, text, uuid, uuid);
  DROP FUNCTION ops_manual_begin(text, uuid, uuid);
  ALTER TABLE maintenance_windows DROP CONSTRAINT maintenance_windows_op_check;
  ALTER TABLE maintenance_windows ADD CONSTRAINT maintenance_windows_op_check
    CHECK (op IN ('merge', 'delete_mistaken', 'import_undo'));
`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql.raw(UP).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql.raw(DOWN).execute(db);
}
