import { type Kysely, sql } from "kysely";

/** Adding/changing the account e-mail (contracts POST /me/email, FR-016b): the new address is verified first. */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE credential_tokens ADD COLUMN target_email text CHECK (target_email IS NULL OR target_email = lower(target_email));
    GRANT UPDATE (email) ON users TO app_user;
    -- E-mail uniqueness must be checked across all accounts without exposing them.
    CREATE FUNCTION auth_email_taken(p_email text) RETURNS boolean
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
      AS $$ SELECT EXISTS (SELECT 1 FROM users WHERE email = lower(p_email)) $$;
    REVOKE ALL ON FUNCTION auth_email_taken(text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION auth_email_taken(text) TO app_user, app_job;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION IF EXISTS auth_email_taken(text);
    REVOKE UPDATE (email) ON users FROM app_user;
    ALTER TABLE credential_tokens DROP COLUMN IF EXISTS target_email;
  `.execute(db);
}
