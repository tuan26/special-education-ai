import { type Kysely, sql } from "kysely";

/**
 * FR-020 second line of defence (data-model §2.5): deferred constraint triggers reject any transaction that
 * removes the last active owner of an organization. The application checks first in a SERIALIZABLE
 * transaction and answers 409 last_owner; these triggers catch anything that slips through.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE FUNCTION tenancy_has_active_owner(p_org uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
      SELECT EXISTS (
        SELECT 1 FROM role_assignments ra JOIN memberships m ON m.id = ra.membership_id
        WHERE ra.organization_id = p_org AND ra.role = 'owner' AND ra.revoked_at IS NULL AND m.status = 'active') $$;

    CREATE FUNCTION tenancy_owner_role_revoked() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    BEGIN
      IF NOT tenancy_has_active_owner(NEW.organization_id) THEN
        RAISE EXCEPTION 'organization must keep at least one active owner' USING ERRCODE = 'P0020';
      END IF;
      RETURN NULL;
    END $$;

    CREATE FUNCTION tenancy_owner_membership_left() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    BEGIN
      IF EXISTS (SELECT 1 FROM role_assignments WHERE membership_id = NEW.id AND role = 'owner' AND revoked_at IS NULL)
         AND NOT tenancy_has_active_owner(NEW.organization_id) THEN
        RAISE EXCEPTION 'organization must keep at least one active owner' USING ERRCODE = 'P0020';
      END IF;
      RETURN NULL;
    END $$;

    REVOKE ALL ON FUNCTION tenancy_has_active_owner(uuid) FROM PUBLIC;

    CREATE CONSTRAINT TRIGGER role_assignments_owner_remains
      AFTER UPDATE OF revoked_at ON role_assignments DEFERRABLE INITIALLY DEFERRED
      FOR EACH ROW WHEN (OLD.role = 'owner' AND OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL)
      EXECUTE FUNCTION tenancy_owner_role_revoked();

    CREATE CONSTRAINT TRIGGER memberships_owner_remains
      AFTER UPDATE OF status ON memberships DEFERRABLE INITIALLY DEFERRED
      FOR EACH ROW WHEN (OLD.status = 'active' AND NEW.status <> 'active')
      EXECUTE FUNCTION tenancy_owner_membership_left();
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP TRIGGER IF EXISTS memberships_owner_remains ON memberships;
    DROP TRIGGER IF EXISTS role_assignments_owner_remains ON role_assignments;
    DROP FUNCTION IF EXISTS tenancy_owner_membership_left();
    DROP FUNCTION IF EXISTS tenancy_owner_role_revoked();
    DROP FUNCTION IF EXISTS tenancy_has_active_owner(uuid);
  `.execute(db);
}
