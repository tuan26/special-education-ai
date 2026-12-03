import { type Kysely, sql } from "kysely";
import { getConstructionPlans, getRollbackPlans } from "pg-boss";

/**
 * Platform tables (data-model.md §2.15–§2.17) and the pg-boss queue schema.
 * The queue schema is created here (as app_owner) so workers never need DDL rights.
 */
export const QUEUE_SCHEMA = "pgboss";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE file_objects (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      storage_key text NOT NULL UNIQUE CHECK (storage_key ~ '^org/[0-9a-f-]{36}/[a-z_]+/[0-9a-f-]{36}$'),
      purpose text NOT NULL CHECK (purpose IN ('org_logo', 'data_export')),
      content_type text NOT NULL,
      size_bytes bigint NOT NULL CHECK (size_bytes >= 0),
      sha256 bytea NOT NULL,
      created_by uuid REFERENCES users (id),
      created_at timestamptz NOT NULL DEFAULT now(),
      deleted_at timestamptz
    );
    CREATE TABLE data_exports (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      requested_by uuid NOT NULL REFERENCES users (id),
      export_key text NOT NULL,
      format text NOT NULL CHECK (format IN ('csv', 'xlsx')),
      status text NOT NULL CHECK (status IN ('queued', 'running', 'ready', 'failed', 'expired')),
      file_object_id uuid REFERENCES file_objects (id),
      error_code text,
      created_at timestamptz NOT NULL DEFAULT now(),
      completed_at timestamptz,
      expires_at timestamptz
    );
    CREATE TABLE ops_error_events (
      id uuid PRIMARY KEY,
      occurred_at timestamptz NOT NULL DEFAULT now(),
      source text NOT NULL CHECK (source IN ('api', 'worker', 'web')),
      fingerprint text NOT NULL,
      message_redacted text NOT NULL,
      count integer NOT NULL DEFAULT 1
    );
    ALTER TABLE organizations ADD CONSTRAINT organizations_logo_fk FOREIGN KEY (logo_file_id) REFERENCES file_objects (id);
  `.execute(db);

  for (const t of ["file_objects", "data_exports"]) {
    await sql
      .raw(
        `
      ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY;
      ALTER TABLE ${t} FORCE ROW LEVEL SECURITY;
      CREATE POLICY owner_access ON ${t} FOR ALL TO app_owner USING (true) WITH CHECK (true);
      CREATE POLICY tenant_isolation ON ${t} FOR ALL TO app_user, app_job
        USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
      GRANT SELECT, INSERT, UPDATE ON ${t} TO app_user, app_job;
    `,
      )
      .execute(db);
  }
  await sql`
    ALTER TABLE ops_error_events ENABLE ROW LEVEL SECURITY;
    ALTER TABLE ops_error_events FORCE ROW LEVEL SECURITY;
    CREATE POLICY owner_access ON ops_error_events FOR ALL TO app_owner USING (true) WITH CHECK (true);
    CREATE POLICY report ON ops_error_events FOR INSERT TO app_user, app_job, app_platform WITH CHECK (true);
    CREATE POLICY monitor ON ops_error_events FOR SELECT TO app_job USING (true);
    GRANT INSERT ON ops_error_events TO app_user, app_job, app_platform;
    GRANT SELECT ON ops_error_events TO app_job;

    -- Aggregate-only view for platform administrators (FR-025): no tenant business data.
    CREATE VIEW v_org_admin_stats WITH (security_barrier = true) AS
      SELECT o.id AS organization_id,
             (SELECT count(*) FROM branches b WHERE b.organization_id = o.id) AS branch_count,
             (SELECT count(*) FROM memberships m WHERE m.organization_id = o.id AND m.status = 'active') AS member_count
      FROM organizations o;
    REVOKE ALL ON v_org_admin_stats FROM PUBLIC;
    GRANT SELECT ON v_org_admin_stats TO app_platform;
  `.execute(db);

  await sql.raw(getConstructionPlans(QUEUE_SCHEMA)).execute(db);
  await sql
    .raw(
      `
    GRANT USAGE ON SCHEMA ${QUEUE_SCHEMA} TO app_user, app_job;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${QUEUE_SCHEMA} TO app_user, app_job;
    GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA ${QUEUE_SCHEMA} TO app_user, app_job;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA ${QUEUE_SCHEMA} TO app_user, app_job;
  `,
    )
    .execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql.raw(`DROP SCHEMA IF EXISTS ${QUEUE_SCHEMA} CASCADE`).execute(db);
  void getRollbackPlans;
  await sql`
    DROP VIEW IF EXISTS v_org_admin_stats;
    ALTER TABLE organizations DROP CONSTRAINT IF EXISTS organizations_logo_fk;
    DROP TABLE IF EXISTS ops_error_events, data_exports, file_objects;
  `.execute(db);
}
