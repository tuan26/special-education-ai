import { type Kysely, sql } from "kysely";

/**
 * Security review hardening:
 * - L5: platform administrators may insert an owner invitation only for an organization that has no active
 *   owner yet (new organization, or owner never activated) — not into any organization at will.
 * - L4: revoking a member's sessions for one organization no longer ends their platform-context session.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE FUNCTION platform_org_has_active_owner(p_org uuid) RETURNS boolean
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
      AS $$ SELECT EXISTS (
        SELECT 1 FROM role_assignments ra JOIN memberships m ON m.id = ra.membership_id
        WHERE ra.organization_id = p_org AND ra.role = 'owner' AND ra.revoked_at IS NULL AND m.status = 'active') $$;
    REVOKE ALL ON FUNCTION platform_org_has_active_owner(uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION platform_org_has_active_owner(uuid) TO app_platform;

    DROP POLICY platform_owner_invite ON invitations;
    CREATE POLICY platform_owner_invite ON invitations FOR INSERT TO app_platform WITH CHECK (
      kind = 'email_invite' AND user_id IS NULL AND intended_roles = '[{"role": "owner", "branchId": null}]'::jsonb
      AND NOT platform_org_has_active_owner(organization_id)
    );

    CREATE OR REPLACE FUNCTION tenancy_revoke_member_sessions(p_user uuid, p_reason text) RETURNS integer
      LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
      DECLARE n integer; v_org uuid := app_current_org();
      BEGIN
        IF v_org IS NULL THEN RAISE EXCEPTION 'tenant context required'; END IF;
        IF NOT EXISTS (SELECT 1 FROM memberships WHERE organization_id = v_org AND user_id = p_user) THEN
          RAISE EXCEPTION 'not a member';
        END IF;
        UPDATE sessions SET revoked_at = now(), revoked_reason = p_reason
          WHERE user_id = p_user AND revoked_at IS NULL
            AND (active_organization_id = v_org OR (active_organization_id IS NULL AND NOT platform_context));
        GET DIAGNOSTICS n = ROW_COUNT;
        RETURN n;
      END $$;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE OR REPLACE FUNCTION tenancy_revoke_member_sessions(p_user uuid, p_reason text) RETURNS integer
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
    DROP POLICY platform_owner_invite ON invitations;
    CREATE POLICY platform_owner_invite ON invitations FOR INSERT TO app_platform WITH CHECK (
      kind = 'email_invite' AND user_id IS NULL AND intended_roles = '[{"role": "owner", "branchId": null}]'::jsonb
    );
    DROP FUNCTION IF EXISTS platform_org_has_active_owner(uuid);
  `.execute(db);
}
