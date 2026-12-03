import { type Kysely, sql } from "kysely";

/**
 * Feature 002 — bulk import staging (data-model.md §2.10, §3.3; FR-056 → FR-063a; research R2-07, R2-08).
 *
 * A batch is visible only to its creator or the owner (FR-058). Rows follow their batch. `raw` never contains a
 * rejected S2 value (FQ-3) and `rejected_fields` only carries {column, field, code}. Staged values are purged
 * after 7 days by `imports_job_purge()` (row numbers, statuses and error codes are kept).
 */
const TABLES = ["import_batches", "import_rows", "import_mapping_templates", "import_branch_locks"] as const;
const ORG = "organization_id = app_current_org()";
const BATCH_VISIBLE = `${ORG} AND (created_by = app_current_user() OR app_acting_as(ARRAY['owner']))`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE import_mapping_templates (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
      mapping jsonb NOT NULL CHECK (jsonb_typeof(mapping) = 'object'),
      created_by uuid NOT NULL REFERENCES users (id),
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT import_mapping_templates_name UNIQUE (organization_id, name)
    );

    CREATE TABLE import_batches (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      created_by uuid NOT NULL REFERENCES users (id),
      source_file_id uuid REFERENCES file_objects (id),
      file_sha256 bytea NOT NULL CHECK (length(file_sha256) = 32),
      file_format text NOT NULL CHECK (file_format IN ('xlsx', 'csv')),
      csv_encoding text CHECK (csv_encoding IN ('utf-8', 'windows-1258')),
      csv_delimiter text CHECK (csv_delimiter IN (',', ';', E'\t')),
      sheet_name text CHECK (length(sheet_name) <= 100),
      status text NOT NULL DEFAULT 'checking' CHECK (status IN ('checking', 'ready_for_review', 'importing', 'completed',
        'partially_completed', 'failed', 'cancelled', 'undone')),
      mapping jsonb CHECK (mapping IS NULL OR jsonb_typeof(mapping) = 'object'),
      mapping_template_id uuid REFERENCES import_mapping_templates (id) ON DELETE SET NULL,
      mapping_confirmed_at timestamptz,
      row_count integer NOT NULL DEFAULT 0 CHECK (row_count BETWEEN 0 AND 5000),
      counts jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(counts) = 'object'),
      failure_code text CHECK (failure_code ~ '^[a-z_]{1,50}$'),
      confirmed_at timestamptz,
      completed_at timestamptz,
      undo_deadline timestamptz,
      undone_at timestamptz,
      purge_after timestamptz NOT NULL DEFAULT now() + interval '7 days',
      purged_at timestamptz,
      version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT import_batches_csv CHECK (file_format = 'csv' OR (csv_encoding IS NULL AND csv_delimiter IS NULL))
    );
    -- undo_deadline = completed_at + 48h (FR-063); timestamptz arithmetic is not immutable, so a trigger keeps it.
    CREATE FUNCTION import_batches_deadline() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      NEW.undo_deadline := NEW.completed_at + interval '48 hours';
      NEW.updated_at := now();
      RETURN NEW;
    END $$;
    CREATE TRIGGER import_batches_deadline BEFORE INSERT OR UPDATE ON import_batches
      FOR EACH ROW EXECUTE FUNCTION import_batches_deadline();
    CREATE INDEX import_batches_owner ON import_batches (organization_id, created_by, created_at DESC);
    CREATE INDEX import_batches_purge ON import_batches (purge_after) WHERE purged_at IS NULL;
    CREATE INDEX import_batches_sha ON import_batches (organization_id, file_sha256);

    CREATE TABLE import_rows (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      batch_id uuid NOT NULL REFERENCES import_batches (id),
      row_number integer NOT NULL CHECK (row_number >= 1),
      raw jsonb CHECK (raw IS NULL OR jsonb_typeof(raw) = 'object'),
      rejected_fields jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(rejected_fields) = 'array'),
      normalized jsonb CHECK (normalized IS NULL OR jsonb_typeof(normalized) = 'object'),
      status text NOT NULL CHECK (status IN ('valid', 'warning', 'error', 'duplicate')),
      issues jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(issues) = 'array'),
      has_formula boolean NOT NULL DEFAULT false,
      duplicate_candidates jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(duplicate_candidates) = 'array'),
      decision text CHECK (decision IN ('skip', 'fill_empty', 'create_new')),
      applied_at timestamptz,
      result text CHECK (result IN ('created', 'filled', 'skipped', 'failed')),
      result_refs jsonb CHECK (result_refs IS NULL OR jsonb_typeof(result_refs) = 'object'),
      filled_fields jsonb CHECK (filled_fields IS NULL OR jsonb_typeof(filled_fields) = 'object'),
      edited_by uuid REFERENCES users (id),
      edited_at timestamptz,
      CONSTRAINT import_rows_number UNIQUE (batch_id, row_number),
      CONSTRAINT import_rows_duplicate_decision CHECK (status <> 'duplicate' OR decision IS NOT NULL)
    );
    CREATE INDEX import_rows_org ON import_rows (organization_id);

    CREATE TABLE import_branch_locks (
      branch_id uuid PRIMARY KEY REFERENCES branches (id),
      organization_id uuid NOT NULL REFERENCES organizations (id),
      batch_id uuid NOT NULL REFERENCES import_batches (id),
      locked_at timestamptz NOT NULL DEFAULT now()
    );

    ALTER TABLE students ADD CONSTRAINT students_import_batch_fk FOREIGN KEY (import_batch_id) REFERENCES import_batches (id);
    ALTER TABLE students ADD CONSTRAINT students_import_row_fk FOREIGN KEY (import_row_id) REFERENCES import_rows (id);
    ALTER TABLE guardians ADD CONSTRAINT guardians_import_batch_fk FOREIGN KEY (import_batch_id) REFERENCES import_batches (id);
    ALTER TABLE guardians ADD CONSTRAINT guardians_import_row_fk FOREIGN KEY (import_row_id) REFERENCES import_rows (id);
    ALTER TABLE guardian_relationships ADD CONSTRAINT guardian_relationships_import_batch_fk
      FOREIGN KEY (import_batch_id) REFERENCES import_batches (id);
    ALTER TABLE guardian_relationships ADD CONSTRAINT guardian_relationships_import_row_fk
      FOREIGN KEY (import_row_id) REFERENCES import_rows (id);
  `.execute(db);

  for (const t of TABLES) {
    await sql
      .raw(
        `ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY;
         ALTER TABLE ${t} FORCE ROW LEVEL SECURITY;
         CREATE POLICY owner_access ON ${t} FOR ALL TO app_owner USING (true) WITH CHECK (true);`,
      )
      .execute(db);
  }

  const rowsVisible = `${ORG} AND EXISTS (SELECT 1 FROM import_batches b WHERE b.id = batch_id)`;
  await sql
    .raw(
      `
    CREATE POLICY batch_access ON import_batches FOR ALL TO app_user, app_job
      USING (${BATCH_VISIBLE}) WITH CHECK (${BATCH_VISIBLE});
    GRANT SELECT, INSERT, UPDATE ON import_batches TO app_user, app_job;

    CREATE POLICY batch_rows ON import_rows FOR ALL TO app_user, app_job USING (${rowsVisible}) WITH CHECK (${rowsVisible});
    GRANT SELECT, INSERT, UPDATE ON import_rows TO app_user, app_job;

    CREATE POLICY tenant_read ON import_mapping_templates FOR SELECT TO app_user, app_job USING (${ORG});
    CREATE POLICY tenant_write ON import_mapping_templates FOR INSERT TO app_user, app_job
      WITH CHECK (${ORG} AND created_by = app_current_user());
    CREATE POLICY tenant_update ON import_mapping_templates FOR UPDATE TO app_user, app_job
      USING (${ORG} AND (created_by = app_current_user() OR app_acting_as(ARRAY['owner'])))
      WITH CHECK (${ORG});
    GRANT SELECT, INSERT, UPDATE ON import_mapping_templates TO app_user, app_job;

    -- FR-063a: one running import per branch; the lock is released (deleted) when the batch ends.
    CREATE POLICY tenant_locks ON import_branch_locks FOR ALL TO app_user, app_job USING (${ORG}) WITH CHECK (${ORG}
      AND EXISTS (SELECT 1 FROM import_batches b WHERE b.id = batch_id));
    GRANT SELECT, INSERT, DELETE ON import_branch_locks TO app_user, app_job;

    -- §3.3: clears staged values of batches past purge_after (keeps row numbers, statuses, error codes); returns the
    -- purged batch ids and their source files so the job deletes the stored content. IDs only.
    CREATE FUNCTION imports_job_purge() RETURNS TABLE (batch_id uuid, source_file_id uuid)
    LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    #variable_conflict use_column
    DECLARE v_org uuid := students_job_guard();
    BEGIN
      RETURN QUERY
      WITH due AS (
        UPDATE import_batches b SET purged_at = now(), source_file_id = NULL, mapping = NULL
        FROM (SELECT x.id, x.source_file_id FROM import_batches x
              WHERE x.organization_id = v_org AND x.purged_at IS NULL AND x.purge_after < now()
                AND x.status NOT IN ('checking', 'importing') FOR UPDATE) old
        WHERE b.id = old.id
        RETURNING b.id, old.source_file_id AS old_file
      ), rows_purged AS (
        UPDATE import_rows r SET raw = NULL, normalized = NULL, filled_fields = NULL, duplicate_candidates = '[]'
        FROM due WHERE r.batch_id = due.id
        RETURNING r.batch_id
      )
      SELECT due.id, due.old_file FROM due;
    END $$;
    REVOKE ALL ON FUNCTION imports_job_purge() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION imports_job_purge() TO app_job;
  `,
    )
    .execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION IF EXISTS imports_job_purge();
    ALTER TABLE guardian_relationships DROP CONSTRAINT IF EXISTS guardian_relationships_import_row_fk;
    ALTER TABLE guardian_relationships DROP CONSTRAINT IF EXISTS guardian_relationships_import_batch_fk;
    ALTER TABLE guardians DROP CONSTRAINT IF EXISTS guardians_import_row_fk;
    ALTER TABLE guardians DROP CONSTRAINT IF EXISTS guardians_import_batch_fk;
    ALTER TABLE students DROP CONSTRAINT IF EXISTS students_import_row_fk;
    ALTER TABLE students DROP CONSTRAINT IF EXISTS students_import_batch_fk;
    DROP TABLE IF EXISTS import_branch_locks, import_rows, import_batches, import_mapping_templates CASCADE;
    DROP FUNCTION IF EXISTS import_batches_deadline();
  `.execute(db);
}
