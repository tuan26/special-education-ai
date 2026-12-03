import pg from "pg";

/**
 * One-time, idempotent database bootstrap run with an administrative connection (T020, research R-08).
 * Creates the role model; all later migrations run as app_migrator with `SET ROLE app_owner`.
 *
 * - app_owner:   NOLOGIN, owns every object.
 * - app_migrator: LOGIN, may SET ROLE app_owner (no inherited privileges), used only by migrations.
 * - app_user / app_job / app_platform: LOGIN, NOBYPASSRLS, NOSUPERUSER, never own tables.
 */
export interface BootstrapPasswords {
  migrator: string;
  appUser: string;
  appJob: string;
  appPlatform: string;
}

export async function bootstrapRoles(
  admin: pg.ClientConfig,
  database: string,
  passwords: BootstrapPasswords,
) {
  const client = new pg.Client(admin);
  await client.connect();
  try {
    const lit = (v: string) => client.escapeLiteral(v);
    const ident = (v: string) => client.escapeIdentifier(v);
    const loginRole = (name: string, password: string) => `
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${name}') THEN
          CREATE ROLE ${name} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT;
        END IF;
      END $$;
      ALTER ROLE ${name} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT PASSWORD ${lit(password)};`;
    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_owner') THEN
          CREATE ROLE app_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
        END IF;
      END $$;
      ${loginRole("app_migrator", passwords.migrator)}
      ${loginRole("app_user", passwords.appUser)}
      ${loginRole("app_job", passwords.appJob)}
      ${loginRole("app_platform", passwords.appPlatform)}
      GRANT app_owner TO app_migrator WITH INHERIT FALSE, SET TRUE;
      REVOKE CREATE ON SCHEMA public FROM PUBLIC;
      GRANT USAGE, CREATE ON SCHEMA public TO app_owner;
      GRANT USAGE ON SCHEMA public TO app_user, app_job, app_platform;
      GRANT CONNECT ON DATABASE ${ident(database)} TO app_migrator, app_user, app_job, app_platform;
      GRANT CREATE ON DATABASE ${ident(database)} TO app_owner;
    `);
  } finally {
    await client.end();
  }
}
