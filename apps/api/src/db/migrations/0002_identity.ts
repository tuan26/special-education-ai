import { type Kysely, sql } from "kysely";

/**
 * Identity tables (data-model.md §2.3–§2.12, class "user" in §2a).
 * All have ENABLE + FORCE RLS. app_user/app_job only see rows of the current user;
 * pre-authentication lookups go through narrow SECURITY DEFINER functions.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE users (
      id uuid PRIMARY KEY,
      email text CHECK (email IS NULL OR (email = lower(email) AND length(email) BETWEEN 3 AND 254)),
      username text CHECK (username IS NULL OR username ~ '^[a-z0-9._-]{4,32}$'),
      display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
      password_hash text,
      password_changed_at timestamptz,
      email_verified_at timestamptz,
      mfa_enabled boolean NOT NULL DEFAULT false,
      status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled_global')),
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT users_identifier_required CHECK (email IS NOT NULL OR username IS NOT NULL)
    );
    CREATE UNIQUE INDEX users_email_unique ON users (email) WHERE email IS NOT NULL;
    CREATE UNIQUE INDEX users_username_unique ON users (username) WHERE username IS NOT NULL;
    CREATE TRIGGER users_touch BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION app_touch_updated_at();

    CREATE TABLE platform_admins (
      user_id uuid PRIMARY KEY REFERENCES users (id),
      created_by uuid REFERENCES users (id),
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE credential_tokens (
      id uuid PRIMARY KEY,
      user_id uuid NOT NULL REFERENCES users (id),
      kind text NOT NULL CHECK (kind IN ('email_reset', 'email_unlock', 'email_verify')),
      token_hash bytea NOT NULL UNIQUE,
      issued_in_organization_id uuid,
      created_by uuid REFERENCES users (id),
      expires_at timestamptz NOT NULL,
      used_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX credential_tokens_user ON credential_tokens (user_id);

    CREATE TABLE mfa_factors (
      id uuid PRIMARY KEY,
      user_id uuid NOT NULL REFERENCES users (id),
      label text NOT NULL CHECK (length(label) BETWEEN 1 AND 40),
      secret_enc bytea NOT NULL,
      key_version smallint NOT NULL,
      last_used_step bigint,
      created_at timestamptz NOT NULL DEFAULT now(),
      last_used_at timestamptz,
      deleted_at timestamptz
    );
    CREATE INDEX mfa_factors_user ON mfa_factors (user_id) WHERE deleted_at IS NULL;

    CREATE TABLE mfa_recovery_codes (
      id uuid PRIMARY KEY,
      user_id uuid NOT NULL REFERENCES users (id),
      code_hash text NOT NULL,
      used_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE account_recovery_codes (
      id uuid PRIMARY KEY,
      user_id uuid NOT NULL REFERENCES users (id),
      batch_id uuid NOT NULL,
      code_hash text NOT NULL,
      used_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE sessions (
      id uuid PRIMARY KEY,
      user_id uuid NOT NULL REFERENCES users (id),
      access_token_hash bytea NOT NULL UNIQUE,
      access_expires_at timestamptz NOT NULL,
      refresh_family_id uuid NOT NULL,
      active_organization_id uuid,
      active_role text,
      platform_context boolean NOT NULL DEFAULT false,
      mfa_verified_at timestamptz,
      last_auth_at timestamptz NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      last_seen_at timestamptz NOT NULL,
      idle_timeout_seconds integer NOT NULL CHECK (idle_timeout_seconds > 0),
      absolute_expires_at timestamptz NOT NULL,
      remember_device boolean NOT NULL DEFAULT false,
      device_id_hash bytea,
      user_agent_summary text,
      ip_address inet,
      revoked_at timestamptz,
      revoked_reason text CHECK (revoked_reason IN (
        'logout', 'user_revoked', 'password_changed', 'password_reset', 'deactivated', 'role_revoked',
        'mfa_reset', 'mfa_factor_removed', 'risk_lockout', 'org_suspended', 'token_reuse', 'device_lost', 'incident'))
    );
    CREATE INDEX sessions_user ON sessions (user_id) WHERE revoked_at IS NULL;

    CREATE TABLE refresh_tokens (
      id uuid PRIMARY KEY,
      session_id uuid NOT NULL REFERENCES sessions (id),
      family_id uuid NOT NULL,
      token_hash bytea NOT NULL UNIQUE,
      parent_id uuid REFERENCES refresh_tokens (id),
      issued_at timestamptz NOT NULL DEFAULT now(),
      expires_at timestamptz NOT NULL,
      used_at timestamptz,
      replaced_by_id uuid REFERENCES refresh_tokens (id)
    );
    CREATE INDEX refresh_tokens_session ON refresh_tokens (session_id);

    CREATE TABLE known_devices (
      user_id uuid NOT NULL REFERENCES users (id),
      device_id_hash bytea NOT NULL,
      first_seen_at timestamptz NOT NULL DEFAULT now(),
      last_seen_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, device_id_hash)
    );

    CREATE TABLE auth_throttles (
      key_hash bytea PRIMARY KEY,
      key_kind text NOT NULL CHECK (key_kind IN ('account', 'source', 'pair', 'code', 'spray')),
      failure_count integer NOT NULL DEFAULT 0,
      target_hashes bytea[] NOT NULL DEFAULT '{}',
      window_started_at timestamptz NOT NULL DEFAULT now(),
      locked_until timestamptz,
      lock_level smallint NOT NULL DEFAULT 0
    );

    CREATE TABLE recovery_requests (
      id uuid PRIMARY KEY,
      subject_user_id uuid NOT NULL REFERENCES users (id),
      organization_id uuid NOT NULL,
      scope text NOT NULL CHECK (scope IN ('password', 'mfa', 'both')),
      status text NOT NULL CHECK (status IN ('verified', 'completed', 'expired')),
      reset_code_hash bytea NOT NULL,
      expires_at timestamptz NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      completed_at timestamptz
    );

    CREATE TABLE recovery_verifications (
      id uuid PRIMARY KEY,
      request_id uuid NOT NULL REFERENCES recovery_requests (id),
      verifier_user_id uuid NOT NULL REFERENCES users (id),
      method text NOT NULL CHECK (method = 'in_person'),
      id_document_type text NOT NULL CHECK (length(id_document_type) BETWEEN 1 AND 60),
      note text,
      verified_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (request_id, verifier_user_id)
    );
    CREATE FUNCTION recovery_verifier_not_subject() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF EXISTS (SELECT 1 FROM recovery_requests r WHERE r.id = NEW.request_id AND r.subject_user_id = NEW.verifier_user_id) THEN
        RAISE EXCEPTION 'verifier must not be the account owner';
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER recovery_verifier_check BEFORE INSERT OR UPDATE ON recovery_verifications
      FOR EACH ROW EXECUTE FUNCTION recovery_verifier_not_subject();

    CREATE TABLE security_notifications (
      id uuid PRIMARY KEY,
      user_id uuid NOT NULL REFERENCES users (id),
      event_type text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      read_at timestamptz,
      email_sent_at timestamptz
    );
    CREATE INDEX security_notifications_user ON security_notifications (user_id, created_at DESC);
  `.execute(db);

  // RLS: owner access is only reachable through SECURITY DEFINER functions (app_owner is NOLOGIN).
  const userTables = [
    "users",
    "platform_admins",
    "credential_tokens",
    "mfa_factors",
    "mfa_recovery_codes",
    "account_recovery_codes",
    "sessions",
    "refresh_tokens",
    "known_devices",
    "auth_throttles",
    "recovery_requests",
    "recovery_verifications",
    "security_notifications",
  ];
  for (const t of userTables) {
    await sql
      .raw(
        `
      ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY;
      ALTER TABLE ${t} FORCE ROW LEVEL SECURITY;
      CREATE POLICY owner_access ON ${t} FOR ALL TO app_owner USING (true) WITH CHECK (true);
    `,
      )
      .execute(db);
  }
  const ownRows = [
    "credential_tokens",
    "mfa_factors",
    "mfa_recovery_codes",
    "account_recovery_codes",
    "sessions",
    "known_devices",
    "security_notifications",
  ];
  for (const t of ownRows) {
    await sql
      .raw(
        `
      CREATE POLICY own_rows ON ${t} FOR ALL TO app_user, app_job
        USING (user_id = app_current_user()) WITH CHECK (user_id = app_current_user());
      GRANT SELECT, INSERT, UPDATE ON ${t} TO app_user, app_job;
    `,
      )
      .execute(db);
  }
  await sql`
    CREATE POLICY own_session_tokens ON refresh_tokens FOR ALL TO app_user, app_job
      USING (EXISTS (SELECT 1 FROM sessions s WHERE s.id = session_id AND s.user_id = app_current_user()))
      WITH CHECK (EXISTS (SELECT 1 FROM sessions s WHERE s.id = session_id AND s.user_id = app_current_user()));
    GRANT SELECT, INSERT, UPDATE ON refresh_tokens TO app_user, app_job;

    CREATE POLICY self_update ON users FOR UPDATE TO app_user
      USING (id = app_current_user()) WITH CHECK (id = app_current_user());
    GRANT SELECT ON users TO app_user, app_job;
    GRANT UPDATE (display_name, password_hash, password_changed_at, mfa_enabled, updated_at) ON users TO app_user;

    -- Pre-authentication credential lookup: returns only what authentication needs (R-08).
    CREATE FUNCTION auth_lookup_credentials(p_identifier text)
      RETURNS TABLE (id uuid, password_hash text, status text, mfa_enabled boolean)
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
      AS $$ SELECT u.id, u.password_hash, u.status, u.mfa_enabled FROM users u
            WHERE u.email = lower(p_identifier) OR u.username = lower(p_identifier) LIMIT 1 $$;

    -- Session lookup by access token hash (every authenticated request).
    CREATE FUNCTION auth_session_by_access(p_hash bytea)
      RETURNS SETOF sessions
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
      AS $$ SELECT * FROM sessions WHERE access_token_hash = p_hash LIMIT 1 $$;

    -- Refresh token lookup (refresh endpoint is unauthenticated by access token).
    CREATE FUNCTION auth_refresh_lookup(p_hash bytea)
      RETURNS TABLE (token_id uuid, session_id uuid, family_id uuid, expires_at timestamptz,
                     used_at timestamptz, user_id uuid)
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
      AS $$ SELECT r.id, r.session_id, r.family_id, r.expires_at, r.used_at, s.user_id
            FROM refresh_tokens r JOIN sessions s ON s.id = r.session_id
            WHERE r.token_hash = p_hash LIMIT 1 $$;

    -- Throttle state is keyed by hashes only; accessed exclusively through these functions.
    CREATE FUNCTION throttle_get(p_keys bytea[])
      RETURNS SETOF auth_throttles
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
      AS $$ SELECT * FROM auth_throttles WHERE key_hash = ANY (p_keys) $$;
    CREATE FUNCTION throttle_put(p_key bytea, p_kind text, p_count integer, p_targets bytea[],
                                 p_window timestamptz, p_locked timestamptz, p_level smallint)
      RETURNS void
      LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
      AS $$ INSERT INTO auth_throttles (key_hash, key_kind, failure_count, target_hashes, window_started_at, locked_until, lock_level)
            VALUES (p_key, p_kind, p_count, p_targets, p_window, p_locked, p_level)
            ON CONFLICT (key_hash) DO UPDATE SET failure_count = EXCLUDED.failure_count,
              target_hashes = EXCLUDED.target_hashes, window_started_at = EXCLUDED.window_started_at,
              locked_until = EXCLUDED.locked_until, lock_level = EXCLUDED.lock_level $$;
    CREATE FUNCTION throttle_clear(p_key bytea) RETURNS void
      LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
      AS $$ DELETE FROM auth_throttles WHERE key_hash = p_key $$;

    CREATE FUNCTION auth_is_platform_admin(p_user uuid) RETURNS boolean
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
      AS $$ SELECT EXISTS (SELECT 1 FROM platform_admins WHERE user_id = p_user) $$;

    REVOKE ALL ON FUNCTION auth_lookup_credentials(text), auth_session_by_access(bytea), auth_refresh_lookup(bytea),
      throttle_get(bytea[]), throttle_put(bytea, text, integer, bytea[], timestamptz, timestamptz, smallint),
      throttle_clear(bytea), auth_is_platform_admin(uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION auth_lookup_credentials(text), auth_session_by_access(bytea), auth_refresh_lookup(bytea),
      throttle_get(bytea[]), throttle_put(bytea, text, integer, bytea[], timestamptz, timestamptz, smallint),
      throttle_clear(bytea), auth_is_platform_admin(uuid) TO app_user;
    GRANT EXECUTE ON FUNCTION auth_is_platform_admin(uuid) TO app_platform;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION IF EXISTS auth_is_platform_admin(uuid);
    DROP FUNCTION IF EXISTS throttle_clear(bytea);
    DROP FUNCTION IF EXISTS throttle_put(bytea, text, integer, bytea[], timestamptz, timestamptz, smallint);
    DROP FUNCTION IF EXISTS throttle_get(bytea[]);
    DROP FUNCTION IF EXISTS auth_refresh_lookup(bytea);
    DROP FUNCTION IF EXISTS auth_session_by_access(bytea);
    DROP FUNCTION IF EXISTS auth_lookup_credentials(text);
    DROP TABLE IF EXISTS security_notifications, recovery_verifications, recovery_requests, auth_throttles,
      known_devices, refresh_tokens, sessions, account_recovery_codes, mfa_recovery_codes, mfa_factors,
      credential_tokens, platform_admins, users CASCADE;
    DROP FUNCTION IF EXISTS recovery_verifier_not_subject();
  `.execute(db);
}
