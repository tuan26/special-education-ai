import { type Kysely, sql } from "kysely";

/**
 * Baseline helpers shared by every RLS policy (research R-08).
 * Roles themselves are created by db/bootstrap.ts with an administrative connection.
 * `NULLIF(..., '')` makes a missing or reset context resolve to NULL so policies fail closed.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE FUNCTION app_current_org() RETURNS uuid
      LANGUAGE sql STABLE PARALLEL SAFE
      AS $$ SELECT NULLIF(current_setting('app.org_id', true), '')::uuid $$;
    CREATE FUNCTION app_current_user() RETURNS uuid
      LANGUAGE sql STABLE PARALLEL SAFE
      AS $$ SELECT NULLIF(current_setting('app.user_id', true), '')::uuid $$;
    REVOKE ALL ON FUNCTION app_current_org(), app_current_user() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION app_current_org(), app_current_user() TO app_user, app_job, app_platform;

    CREATE FUNCTION app_touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION IF EXISTS app_touch_updated_at();
    DROP FUNCTION IF EXISTS app_current_user();
    DROP FUNCTION IF EXISTS app_current_org();
  `.execute(db);
}
