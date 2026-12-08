import { type Kysely, sql } from "kysely";

/**
 * Feature 002 T191 (FR-078a, founder D-38) — branch code. Additive change to the 001 `branches` table (plan 002
 * "Đợt hoàn thiện 2026-12-08"): `code` unique per organization case-insensitively (UNIQUE `(organization_id,
 * lower(code))`), 2–20 characters `[A-Za-z0-9-]`. Stored as `text` with that index instead of the `citext` type: same
 * guarantee without installing a database extension (no extension exists yet; `citext` aggregates would also break
 * the catalog comparison of migrations-upgrade.test.ts). Recorded in plan.md. Existing branches get `CN001`, `CN002`,
 * … per organization in creation order. A BEFORE INSERT trigger gives a new branch without a code the next free
 * `CNnnn` (max numeric `CN` code of the organization + 1, at least 3 digits), serialized per organization with a transaction advisory lock. The code is never a primary or foreign key:
 * nothing references it, so changing it changes nothing else. New migration: earlier ones are never edited.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE branches ADD COLUMN code text;
    UPDATE branches b SET code = 'CN' || lpad(x.n::text, 3, '0')
      FROM (SELECT id, row_number() OVER (PARTITION BY organization_id ORDER BY created_at, id) AS n FROM branches) x
      WHERE x.id = b.id;
    ALTER TABLE branches
      ALTER COLUMN code SET NOT NULL,
      ADD CONSTRAINT branches_code_format CHECK (code ~ '^[A-Za-z0-9-]{2,20}$');
    CREATE UNIQUE INDEX branches_code_per_org ON branches (organization_id, lower(code));

    -- Only fills NEW.code: reads the organization's codes (all branches, whatever the caller's RLS) and returns nothing.
    CREATE FUNCTION branches_assign_code() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    DECLARE v_next integer;
    BEGIN
      IF NEW.code IS NOT NULL AND btrim(NEW.code) <> '' THEN
        RETURN NEW;
      END IF;
      PERFORM pg_advisory_xact_lock(hashtext('branches_code:' || NEW.organization_id::text));
      SELECT coalesce(max(substring(code FROM 3)::integer), 0) + 1 INTO v_next
        FROM branches WHERE organization_id = NEW.organization_id AND code ~* '^CN[0-9]{1,9}$';
      NEW.code := 'CN' || lpad(v_next::text, 3, '0');
      RETURN NEW;
    END $$;
    REVOKE ALL ON FUNCTION branches_assign_code() FROM PUBLIC;
    CREATE TRIGGER branches_assign_code BEFORE INSERT ON branches
      FOR EACH ROW EXECUTE FUNCTION branches_assign_code();
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP TRIGGER IF EXISTS branches_assign_code ON branches;
    DROP FUNCTION IF EXISTS branches_assign_code();
    DROP INDEX IF EXISTS branches_code_per_org;
    ALTER TABLE branches DROP CONSTRAINT IF EXISTS branches_code_format, DROP COLUMN IF EXISTS code;
  `.execute(db);
}
