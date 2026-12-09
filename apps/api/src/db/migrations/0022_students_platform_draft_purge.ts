import { type Kysely, sql } from "kysely";

/**
 * Feature 002 US1 (Lane A, T050) — daily purge of expired server drafts (FR-082a) for EVERY organization.
 * The worker runs a PLATFORM job (app_job, no organization, actor "scheduler") once a day. System jobs see no child
 * rows, so it works only through this narrow SECURITY DEFINER function: it refuses any caller other than app_job in a
 * platform context (no organization), iterates organizations, deletes drafts whose `expires_at` has passed and returns
 * a count only (no IDs, no content). The per-organization tenant job `students_job_purge_drafts()` stays for on-demand
 * runs. New migration (0014–0021 are not edited in place).
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE FUNCTION students_platform_purge_drafts() RETURNS integer
    LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    DECLARE v_org uuid; n integer; total integer := 0;
    BEGIN
      IF session_user <> 'app_job' THEN RAISE EXCEPTION 'not allowed'; END IF;
      IF app_current_org() IS NOT NULL THEN RAISE EXCEPTION 'platform context required'; END IF;
      FOR v_org IN SELECT id FROM organizations ORDER BY id LOOP
        DELETE FROM student_profile_drafts WHERE organization_id = v_org AND expires_at < now();
        GET DIAGNOSTICS n = ROW_COUNT;
        total := total + n;
      END LOOP;
      RETURN total;
    END $$;
    REVOKE ALL ON FUNCTION students_platform_purge_drafts() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION students_platform_purge_drafts() TO app_job;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP FUNCTION IF EXISTS students_platform_purge_drafts();`.execute(db);
}
