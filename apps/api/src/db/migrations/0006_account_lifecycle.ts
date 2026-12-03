import { type Kysely, sql } from "kysely";

/**
 * US1/US2/US4 support (activation, MFA, context switch, platform onboarding, password reset).
 * Pre-authentication lookups stay in narrow SECURITY DEFINER functions; everything else goes through RLS.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    -- A factor is usable only once confirmed with a valid code (R-06).
    ALTER TABLE mfa_factors ADD COLUMN confirmed_at timestamptz;

    -- Users can be created (a) by themselves at activation (id = current user) or (b) by an organization
    -- manager as a username account WITHOUT email/password, which the person sets at activation (FR-011).
    CREATE POLICY create_user ON users FOR INSERT TO app_user WITH CHECK (
      id = app_current_user()
      OR (app_current_org() IS NOT NULL AND email IS NULL AND password_hash IS NULL)
    );
    GRANT INSERT (id, email, username, display_name, password_hash, password_changed_at, email_verified_at) ON users TO app_user;
    GRANT UPDATE (email_verified_at) ON users TO app_user;

    -- Roles across organizations with names, for the organization/role picker (FR-019).
    DROP FUNCTION auth_user_roles(uuid);
    CREATE FUNCTION auth_user_roles(p_user uuid)
      RETURNS TABLE (organization_id uuid, organization_name text, role text, branch_id uuid, branch_name text)
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
      AS $$ SELECT ra.organization_id, o.display_name, ra.role, ra.branch_id, b.name
            FROM role_assignments ra
            JOIN memberships m ON m.id = ra.membership_id AND m.status = 'active'
            JOIN organizations o ON o.id = ra.organization_id AND o.status = 'active'
            LEFT JOIN branches b ON b.id = ra.branch_id
            WHERE m.user_id = p_user AND ra.revoked_at IS NULL
              AND (b.id IS NULL OR b.status = 'active')
            ORDER BY o.display_name, ra.role $$;
    REVOKE ALL ON FUNCTION auth_user_roles(uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION auth_user_roles(uuid) TO app_user;

    -- Invitation lookup by token hash before the person has an account or context (FR-011).
    CREATE FUNCTION auth_invitation_by_token(p_hash bytea)
      RETURNS TABLE (id uuid, organization_id uuid, organization_name text, kind text, email text, user_id uuid,
                     intended_roles jsonb, expires_at timestamptz, used_at timestamptz, revoked_at timestamptz)
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
      AS $$ SELECT i.id, i.organization_id, o.display_name, i.kind, i.email, i.user_id, i.intended_roles,
                   i.expires_at, i.used_at, i.revoked_at
            FROM invitations i JOIN organizations o ON o.id = i.organization_id
            WHERE i.token_hash = p_hash AND o.status = 'active' LIMIT 1 $$;

    -- Username activation lookup: by username, then the newest open activation of that user (R-07).
    CREATE FUNCTION auth_username_activation(p_username text)
      RETURNS TABLE (invitation_id uuid, organization_id uuid, user_id uuid, token_hash bytea, intended_roles jsonb,
                     expires_at timestamptz)
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
      AS $$ SELECT i.id, i.organization_id, i.user_id, i.token_hash, i.intended_roles, i.expires_at
            FROM users u
            JOIN invitations i ON i.user_id = u.id AND i.kind = 'username_activation'
              AND i.used_at IS NULL AND i.revoked_at IS NULL
            JOIN organizations o ON o.id = i.organization_id AND o.status = 'active'
            WHERE u.username = lower(p_username)
            ORDER BY i.created_at DESC LIMIT 1 $$;

    -- Existing account check by email (activation of an invite for someone who already has an account).
    CREATE FUNCTION auth_user_by_email(p_email text)
      RETURNS TABLE (id uuid, has_password boolean)
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
      AS $$ SELECT u.id, u.password_hash IS NOT NULL FROM users u WHERE u.email = lower(p_email) LIMIT 1 $$;

    -- One-time credential token lookup (password reset, unlock).
    CREATE FUNCTION auth_credential_token(p_hash bytea, p_kind text)
      RETURNS TABLE (id uuid, user_id uuid, expires_at timestamptz, used_at timestamptz)
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
      AS $$ SELECT t.id, t.user_id, t.expires_at, t.used_at FROM credential_tokens t
            WHERE t.token_hash = p_hash AND t.kind = p_kind LIMIT 1 $$;

    REVOKE ALL ON FUNCTION auth_invitation_by_token(bytea), auth_username_activation(text), auth_user_by_email(text),
      auth_credential_token(bytea, text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION auth_invitation_by_token(bytea), auth_username_activation(text), auth_user_by_email(text),
      auth_credential_token(bytea, text) TO app_user;

    -- Platform administrators may create ONLY the owner invitation of an organization, never read invitations.
    CREATE POLICY platform_owner_invite ON invitations FOR INSERT TO app_platform WITH CHECK (
      kind = 'email_invite' AND user_id IS NULL AND intended_roles = '[{"role": "owner", "branchId": null}]'::jsonb
    );
    GRANT INSERT ON invitations TO app_platform;

    -- Suspending an organization revokes the sessions working in it (contracts §2).
    CREATE FUNCTION platform_revoke_org_sessions(p_org uuid) RETURNS integer
      LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
      DECLARE n integer;
      BEGIN
        IF session_user <> 'app_platform' THEN RAISE EXCEPTION 'not allowed'; END IF;
        UPDATE sessions SET revoked_at = now(), revoked_reason = 'org_suspended'
          WHERE active_organization_id = p_org AND revoked_at IS NULL;
        GET DIAGNOSTICS n = ROW_COUNT;
        RETURN n;
      END $$;
    REVOKE ALL ON FUNCTION platform_revoke_org_sessions(uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION platform_revoke_org_sessions(uuid) TO app_platform;

    -- Revoking sessions of ANOTHER user (deactivation, role revocation) from an organization context:
    -- only sessions currently working in that organization are touched (FR-015).
    CREATE FUNCTION tenancy_revoke_member_sessions(p_user uuid, p_reason text) RETURNS integer
      LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
      DECLARE n integer; v_org uuid := app_current_org();
      BEGIN
        IF v_org IS NULL THEN RAISE EXCEPTION 'tenant context required'; END IF;
        IF NOT EXISTS (SELECT 1 FROM memberships WHERE organization_id = v_org AND user_id = p_user) THEN
          RAISE EXCEPTION 'not a member';
        END IF;
        UPDATE sessions SET revoked_at = now(), revoked_reason = p_reason
          WHERE user_id = p_user AND revoked_at IS NULL
            AND (active_organization_id = v_org OR active_organization_id IS NULL);
        GET DIAGNOSTICS n = ROW_COUNT;
        RETURN n;
      END $$;
    REVOKE ALL ON FUNCTION tenancy_revoke_member_sessions(uuid, text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION tenancy_revoke_member_sessions(uuid, text) TO app_user;

    -- Security notification for ANOTHER user of the same organization (e.g. C2 recovery, role change).
    CREATE FUNCTION tenancy_notify_member(p_id uuid, p_user uuid, p_event text) RETURNS void
      LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
      BEGIN
        IF app_current_org() IS NULL OR NOT EXISTS (
          SELECT 1 FROM memberships WHERE organization_id = app_current_org() AND user_id = p_user) THEN
          RAISE EXCEPTION 'not a member';
        END IF;
        INSERT INTO security_notifications (id, user_id, event_type) VALUES (p_id, p_user, p_event);
      END $$;
    REVOKE ALL ON FUNCTION tenancy_notify_member(uuid, uuid, text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION tenancy_notify_member(uuid, uuid, text) TO app_user;

    -- Platform admin listing of organizations with aggregate counts only.
    GRANT SELECT ON platform_admins TO app_platform;
    CREATE POLICY platform_read ON platform_admins FOR SELECT TO app_platform USING (true);
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP POLICY IF EXISTS platform_read ON platform_admins;
    REVOKE SELECT ON platform_admins FROM app_platform;
    DROP FUNCTION IF EXISTS tenancy_notify_member(uuid, uuid, text);
    DROP FUNCTION IF EXISTS tenancy_revoke_member_sessions(uuid, text);
    DROP FUNCTION IF EXISTS platform_revoke_org_sessions(uuid);
    REVOKE INSERT ON invitations FROM app_platform;
    DROP POLICY IF EXISTS platform_owner_invite ON invitations;
    DROP FUNCTION IF EXISTS auth_credential_token(bytea, text);
    DROP FUNCTION IF EXISTS auth_user_by_email(text);
    DROP FUNCTION IF EXISTS auth_username_activation(text);
    DROP FUNCTION IF EXISTS auth_invitation_by_token(bytea);
    DROP FUNCTION auth_user_roles(uuid);
    CREATE FUNCTION auth_user_roles(p_user uuid)
      RETURNS TABLE (organization_id uuid, role text, branch_id uuid)
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
      AS $$ SELECT ra.organization_id, ra.role, ra.branch_id FROM role_assignments ra
            JOIN memberships m ON m.id = ra.membership_id AND m.status = 'active'
            JOIN organizations o ON o.id = ra.organization_id AND o.status = 'active'
            WHERE m.user_id = p_user AND ra.revoked_at IS NULL $$;
    REVOKE ALL ON FUNCTION auth_user_roles(uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION auth_user_roles(uuid) TO app_user;
    REVOKE UPDATE (email_verified_at) ON users FROM app_user;
    REVOKE INSERT ON users FROM app_user;
    DROP POLICY IF EXISTS create_user ON users;
    ALTER TABLE mfa_factors DROP COLUMN IF EXISTS confirmed_at;
  `.execute(db);
}
