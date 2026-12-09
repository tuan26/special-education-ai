import { type Kysely, sql } from "kysely";

/**
 * Feature 002 US3 (T078, FR-018a) — daily scheduling of `consent.dsr_due_reminders`. The reminder job is a SYSTEM
 * tenant job per organization; the worker needs to know which organizations to enqueue it for, but app_job in a
 * platform context sees no organization rows under RLS. This narrow SECURITY DEFINER function returns only the IDs
 * of organizations that have an open data request due within their warning window (or overdue) — no request IDs,
 * no child or guardian data. Same guards as `students_platform_purge_drafts()` (migration 0022): app_job only, no
 * organization context. New migration (0014–0022 are not edited in place).
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE FUNCTION consent_platform_orgs_with_due_requests() RETURNS SETOF uuid
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    BEGIN
      IF session_user <> 'app_job' THEN RAISE EXCEPTION 'not allowed'; END IF;
      IF app_current_org() IS NOT NULL THEN RAISE EXCEPTION 'platform context required'; END IF;
      RETURN QUERY
        SELECT DISTINCT d.organization_id FROM data_subject_requests d
          LEFT JOIN consent_org_settings c ON c.organization_id = d.organization_id
          WHERE d.status NOT IN ('completed', 'rejected')
            AND d.due_on <= current_date + coalesce(c.dsr_warning_days, 7)
          ORDER BY d.organization_id;
    END $$;
    REVOKE ALL ON FUNCTION consent_platform_orgs_with_due_requests() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION consent_platform_orgs_with_due_requests() TO app_job;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP FUNCTION IF EXISTS consent_platform_orgs_with_due_requests();`.execute(db);
}
