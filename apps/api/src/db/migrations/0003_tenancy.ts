import { type Kysely, sql } from "kysely";

/**
 * Tenancy tables (data-model.md §2.1, §2.2, §2.5–§2.7, §2.10f, §2.13).
 * Tenant tables: ENABLE + FORCE RLS, policy organization_id = app_current_org() for USING and WITH CHECK.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE organizations (
      id uuid PRIMARY KEY,
      name text NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
      display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 200),
      contact_email text,
      contact_phone text,
      address text,
      timezone text NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
      logo_file_id uuid,
      status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
      is_synthetic boolean NOT NULL DEFAULT false,
      session_policy jsonb NOT NULL DEFAULT '{}'::jsonb,
      settings jsonb NOT NULL DEFAULT '{}'::jsonb,
      version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TRIGGER organizations_touch BEFORE UPDATE ON organizations FOR EACH ROW EXECUTE FUNCTION app_touch_updated_at();

    CREATE TABLE branches (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      name text NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
      address text,
      phone text,
      status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
      version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX branches_name_per_org ON branches (organization_id, lower(name));
    CREATE TRIGGER branches_touch BEFORE UPDATE ON branches FOR EACH ROW EXECUTE FUNCTION app_touch_updated_at();

    CREATE TABLE memberships (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      user_id uuid NOT NULL REFERENCES users (id),
      status text NOT NULL CHECK (status IN ('invited', 'active', 'deactivated')),
      invited_by uuid REFERENCES users (id),
      activated_at timestamptz,
      deactivated_at timestamptz,
      deactivated_by uuid REFERENCES users (id),
      deactivation_reason text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (organization_id, user_id)
    );
    CREATE INDEX memberships_org ON memberships (organization_id, status);
    CREATE TRIGGER memberships_touch BEFORE UPDATE ON memberships FOR EACH ROW EXECUTE FUNCTION app_touch_updated_at();

    CREATE TABLE role_assignments (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      membership_id uuid NOT NULL REFERENCES memberships (id),
      role text NOT NULL CHECK (role IN ('owner', 'branch_manager', 'specialist', 'teacher', 'parent', 'admin_staff')),
      branch_id uuid REFERENCES branches (id),
      granted_by uuid REFERENCES users (id),
      granted_at timestamptz NOT NULL DEFAULT now(),
      revoked_at timestamptz,
      revoked_by uuid REFERENCES users (id),
      CONSTRAINT role_scope_valid CHECK (
        (role = 'owner' AND branch_id IS NULL) OR
        (role IN ('branch_manager', 'teacher') AND branch_id IS NOT NULL) OR
        (role IN ('specialist', 'admin_staff', 'parent'))
      )
    );
    CREATE UNIQUE INDEX role_assignments_active_unique
      ON role_assignments (membership_id, role, coalesce(branch_id, '00000000-0000-0000-0000-000000000000'::uuid))
      WHERE revoked_at IS NULL;
    CREATE INDEX role_assignments_org ON role_assignments (organization_id) WHERE revoked_at IS NULL;

    CREATE TABLE invitations (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      kind text NOT NULL CHECK (kind IN ('email_invite', 'username_activation')),
      email text,
      user_id uuid REFERENCES users (id),
      intended_roles jsonb NOT NULL DEFAULT '[]'::jsonb,
      token_hash bytea NOT NULL UNIQUE,
      expires_at timestamptz NOT NULL,
      used_at timestamptz,
      revoked_at timestamptz,
      created_by uuid REFERENCES users (id),
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT invitation_target CHECK (
        (kind = 'email_invite' AND email IS NOT NULL) OR (kind = 'username_activation' AND user_id IS NOT NULL))
    );

    CREATE TABLE module_settings (
      organization_id uuid NOT NULL REFERENCES organizations (id),
      module_key text NOT NULL CHECK (module_key ~ '^[a-z][a-z0-9_]{1,40}$'),
      enabled boolean NOT NULL,
      updated_by uuid REFERENCES users (id),
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (organization_id, module_key)
    );

    CREATE TABLE account_replacements (
      id uuid PRIMARY KEY,
      organization_id uuid NOT NULL REFERENCES organizations (id),
      old_membership_id uuid NOT NULL REFERENCES memberships (id),
      new_membership_id uuid REFERENCES memberships (id),
      performed_by uuid NOT NULL REFERENCES users (id),
      reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 500),
      created_at timestamptz NOT NULL DEFAULT now()
    );

    ALTER TABLE sessions ADD CONSTRAINT sessions_org_fk FOREIGN KEY (active_organization_id) REFERENCES organizations (id);
    ALTER TABLE recovery_requests ADD CONSTRAINT recovery_requests_org_fk FOREIGN KEY (organization_id) REFERENCES organizations (id);
  `.execute(db);

  const tenantTables = [
    "branches",
    "memberships",
    "role_assignments",
    "invitations",
    "module_settings",
    "account_replacements",
  ];
  for (const t of tenantTables) {
    await sql
      .raw(
        `
      ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY;
      ALTER TABLE ${t} FORCE ROW LEVEL SECURITY;
      CREATE POLICY owner_access ON ${t} FOR ALL TO app_owner USING (true) WITH CHECK (true);
      CREATE POLICY tenant_isolation ON ${t} FOR ALL TO app_user, app_job
        USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
      GRANT SELECT, INSERT, UPDATE ON ${t} TO app_user, app_job;
    `,
      )
      .execute(db);
  }

  await sql`
    -- Platform administrators manage module switches for any organization (FR-003).
    CREATE POLICY platform_manage ON module_settings FOR ALL TO app_platform USING (true) WITH CHECK (true);
    GRANT SELECT, INSERT, UPDATE ON module_settings TO app_platform;

    ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
    ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
    CREATE POLICY owner_access ON organizations FOR ALL TO app_owner USING (true) WITH CHECK (true);
    CREATE POLICY tenant_read ON organizations FOR SELECT TO app_user, app_job USING (id = app_current_org());
    CREATE POLICY tenant_update ON organizations FOR UPDATE TO app_user
      USING (id = app_current_org()) WITH CHECK (id = app_current_org());
    CREATE POLICY platform_manage ON organizations FOR ALL TO app_platform USING (true) WITH CHECK (true);
    GRANT SELECT ON organizations TO app_user, app_job;
    GRANT UPDATE (display_name, contact_email, contact_phone, address, timezone, logo_file_id, version) ON organizations TO app_user;
    GRANT SELECT (id, name, display_name, status, is_synthetic, contact_email, created_at, updated_at, version),
          INSERT (id, name, display_name, contact_email, status, is_synthetic),
          UPDATE (status, version) ON organizations TO app_platform;

    -- Active roles of a user across organizations, used before an organization is selected (login session policy,
    -- organization picker). Only active memberships of active organizations with unrevoked roles (FR-017, FR-019).
    CREATE FUNCTION auth_user_roles(p_user uuid)
      RETURNS TABLE (organization_id uuid, role text, branch_id uuid)
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
      AS $$ SELECT ra.organization_id, ra.role, ra.branch_id
            FROM role_assignments ra
            JOIN memberships m ON m.id = ra.membership_id AND m.status = 'active'
            JOIN organizations o ON o.id = ra.organization_id AND o.status = 'active'
            WHERE m.user_id = p_user AND ra.revoked_at IS NULL $$;
    REVOKE ALL ON FUNCTION auth_user_roles(uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION auth_user_roles(uuid) TO app_user;

    -- Users are visible to themselves and to members of the current organization (data-model §2.3).
    CREATE POLICY self_or_same_org ON users FOR SELECT TO app_user, app_job USING (
      id = app_current_user()
      OR EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = users.id AND m.organization_id = app_current_org())
    );
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP POLICY IF EXISTS self_or_same_org ON users;
    DROP FUNCTION IF EXISTS auth_user_roles(uuid);
    ALTER TABLE recovery_requests DROP CONSTRAINT IF EXISTS recovery_requests_org_fk;
    ALTER TABLE sessions DROP CONSTRAINT IF EXISTS sessions_org_fk;
    DROP TABLE IF EXISTS account_replacements, module_settings, invitations, role_assignments, memberships, branches, organizations CASCADE;
  `.execute(db);
}
