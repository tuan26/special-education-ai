import { type Kysely, sql } from "kysely";

/**
 * Feature 002 T193 (FR-065a, founder D-39) — scope stamp of an export. Every export row records, at request time, who
 * asked, with which active role, the scope of that role (org-wide or the branch IDs), the optional branch filter and
 * the export key; the job adds the children whose data went into the file with the levels used for each (levels
 * encode the consent basis: S2/S2F need M1, S3M/S3 need M2). The SAME check (`assertExportStillAllowed`) compares the
 * stamp with the requester's CURRENT permission at the 4 stages (request, job, link issue, actual download).
 *
 * Data layer: the stamp is write-once — the request part never changes after insert and `subjects` may be added once
 * (by the job), never altered afterwards, so nobody can widen a stamp to pass the check. Nullable: exports created
 * before this migration have no stamp and are refused at download (fail closed; they expire within 24 h anyway).
 * New migration: earlier ones are never edited.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE data_exports ADD COLUMN scope_stamp jsonb
      CHECK (scope_stamp IS NULL OR (jsonb_typeof(scope_stamp) = 'object' AND scope_stamp ? 'requestedBy'));

    CREATE FUNCTION data_exports_stamp_write_once() RETURNS trigger
    LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
    BEGIN
      IF OLD.scope_stamp IS NOT NULL AND (
           NEW.scope_stamp IS NULL
           OR (NEW.scope_stamp - 'subjects') IS DISTINCT FROM (OLD.scope_stamp - 'subjects')
           OR (OLD.scope_stamp ? 'subjects' AND NEW.scope_stamp -> 'subjects' IS DISTINCT FROM OLD.scope_stamp -> 'subjects'))
      THEN
        RAISE EXCEPTION 'export scope stamp is write-once' USING ERRCODE = 'check_violation';
      END IF;
      IF OLD.scope_stamp IS NULL AND NEW.scope_stamp IS NOT NULL THEN
        RAISE EXCEPTION 'export scope stamp is set at creation only' USING ERRCODE = 'check_violation';
      END IF;
      RETURN NEW;
    END $$;
    REVOKE ALL ON FUNCTION data_exports_stamp_write_once() FROM PUBLIC;
    CREATE TRIGGER data_exports_stamp_write_once BEFORE UPDATE OF scope_stamp ON data_exports
      FOR EACH ROW EXECUTE FUNCTION data_exports_stamp_write_once();
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP TRIGGER IF EXISTS data_exports_stamp_write_once ON data_exports;
    DROP FUNCTION IF EXISTS data_exports_stamp_write_once();
    ALTER TABLE data_exports DROP COLUMN IF EXISTS scope_stamp;
  `.execute(db);
}
