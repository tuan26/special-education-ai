import { type Kysely, sql } from "kysely";

/**
 * Feature 002 — additive extensions of 001 platform contracts (plan.md "Thay đổi contract 001" rows 1, 3, 5, 6;
 * data-model.md §2.8 (file_objects), §2.11, §3; research R2-03, R2-09, R2-15, R2-18).
 * - app_current_role(): active role of the request/job (`app.active_role`); empty → NULL (fail closed).
 * - file_objects: malware-scan state + quarantine flag; new purposes. 001 purposes keep `not_required`.
 * - in_app_notifications: tenant + own-user rows; INSERT and SELECT policies are separate so a sender can notify
 *   another active member of the same organization without being able to read it back.
 * - audit_events index for the per-child access history (target_type, target_id).
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE FUNCTION app_current_role() RETURNS text
      LANGUAGE sql STABLE PARALLEL SAFE
      AS $$ SELECT NULLIF(current_setting('app.active_role', true), '') $$;
    REVOKE ALL ON FUNCTION app_current_role() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_current_role() TO app_user, app_job, app_platform;

    ALTER TABLE file_objects
      ADD COLUMN scan_status text NOT NULL DEFAULT 'not_required'
        CHECK (scan_status IN ('not_required', 'pending', 'clean', 'infected', 'failed')),
      ADD COLUMN scanned_at timestamptz,
      ADD COLUMN scan_attempts integer NOT NULL DEFAULT 0 CHECK (scan_attempts BETWEEN 0 AND 100),
      ADD COLUMN quarantined boolean NOT NULL DEFAULT false,
      -- A file leaves quarantine only when it is clean (FR-051a); clean files are never quarantined.
      ADD CONSTRAINT file_objects_quarantine_state CHECK (NOT (quarantined AND scan_status IN ('clean', 'not_required')));
    ALTER TABLE file_objects DROP CONSTRAINT file_objects_purpose_check;
    ALTER TABLE file_objects ADD CONSTRAINT file_objects_purpose_check CHECK (purpose IN (
      'org_logo', 'data_export',
      'student_document', 'student_photo', 'import_source', 'import_error_report', 'student_bundle_export'));
    -- ZIP bundle exports (contract change #4, T032): fix — 'student_bundle_export' needs a 'zip' export format.
    ALTER TABLE data_exports DROP CONSTRAINT data_exports_format_check;
    ALTER TABLE data_exports ADD CONSTRAINT data_exports_format_check CHECK (format IN ('csv', 'xlsx', 'zip'));

    CREATE TABLE in_app_notifications (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      user_id uuid NOT NULL REFERENCES users (id),
      kind text NOT NULL CHECK (kind ~ '^[a-z][a-z0-9_]*(\\.[a-z][a-z0-9_]*){1,3}$'),
      ref_type text CHECK (ref_type ~ '^[a-z][a-z0-9_]{1,40}$'),
      ref_id uuid,
      created_at timestamptz NOT NULL DEFAULT now(),
      read_at timestamptz
    );
    CREATE INDEX in_app_notifications_user ON in_app_notifications (organization_id, user_id, created_at DESC);

    ALTER TABLE in_app_notifications ENABLE ROW LEVEL SECURITY;
    ALTER TABLE in_app_notifications FORCE ROW LEVEL SECURITY;
    CREATE POLICY owner_access ON in_app_notifications FOR ALL TO app_owner USING (true) WITH CHECK (true);
    CREATE POLICY own_read ON in_app_notifications FOR SELECT TO app_user, app_job
      USING (organization_id = app_current_org() AND user_id = app_current_user());
    CREATE POLICY own_mark_read ON in_app_notifications FOR UPDATE TO app_user, app_job
      USING (organization_id = app_current_org() AND user_id = app_current_user())
      WITH CHECK (organization_id = app_current_org() AND user_id = app_current_user());
    CREATE POLICY notify_member ON in_app_notifications FOR INSERT TO app_user, app_job
      WITH CHECK (organization_id = app_current_org() AND EXISTS (
        SELECT 1 FROM memberships m
        WHERE m.organization_id = app_current_org() AND m.user_id = in_app_notifications.user_id AND m.status = 'active'));
    GRANT SELECT, INSERT ON in_app_notifications TO app_user, app_job;
    GRANT UPDATE (read_at) ON in_app_notifications TO app_user, app_job;

    CREATE INDEX audit_events_org_target ON audit_events (organization_id, target_type, target_id, created_at DESC);
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP INDEX IF EXISTS audit_events_org_target;
    DROP TABLE IF EXISTS in_app_notifications;
    ALTER TABLE data_exports DROP CONSTRAINT data_exports_format_check;
    ALTER TABLE data_exports ADD CONSTRAINT data_exports_format_check CHECK (format IN ('csv', 'xlsx'));
    ALTER TABLE file_objects DROP CONSTRAINT file_objects_purpose_check;
    ALTER TABLE file_objects ADD CONSTRAINT file_objects_purpose_check CHECK (purpose IN ('org_logo', 'data_export'));
    ALTER TABLE file_objects
      DROP CONSTRAINT IF EXISTS file_objects_quarantine_state,
      DROP COLUMN IF EXISTS quarantined,
      DROP COLUMN IF EXISTS scan_attempts,
      DROP COLUMN IF EXISTS scanned_at,
      DROP COLUMN IF EXISTS scan_status;
    DROP FUNCTION IF EXISTS app_current_role();
  `.execute(db);
}
