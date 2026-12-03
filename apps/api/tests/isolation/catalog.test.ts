import { sql } from "kysely";
import { afterAll, describe, expect, it } from "vitest";
import { APP_LOGIN_ROLES, INFRA_SCHEMAS, TABLE_REGISTRY } from "../../src/db/table-registry.ts";
import { dbAs } from "../support/db.ts";

// TC-45 / FR-022a: catalog checks driven by the table classification registry.
const admin = dbAs("admin");
afterAll(() => admin.destroy());

describe("database catalog (TC-45)", () => {
  it("every public table is classified in the registry", async () => {
    const { rows } = await sql<{ relname: string }>`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p')`.execute(admin);
    const unclassified = rows.map((r) => r.relname).filter((t) => !(t in TABLE_REGISTRY));
    expect(unclassified).toEqual([]);
  });

  it("every tenant/user/platform table has RLS enabled AND forced, with at least one policy", async () => {
    const { rows } = await sql<{ relname: string; rls: boolean; force: boolean; policies: number }>`
      select c.relname, c.relrowsecurity as rls, c.relforcerowsecurity as force,
             (select count(*)::int from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as policies
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'`.execute(admin);
    const failures = rows
      .filter((r) => TABLE_REGISTRY[r.relname] !== "global")
      .filter((r) => !r.rls || !r.force || r.policies === 0)
      .map((r) => r.relname);
    expect(failures).toEqual([]);
  });

  it("tenant tables restrict app roles by organization_id in USING and WITH CHECK", async () => {
    const tenant = Object.entries(TABLE_REGISTRY)
      .filter(([, c]) => c === "tenant")
      .map(([t]) => t);
    const { rows } = await sql<{
      tablename: string;
      qual: string | null;
      with_check: string | null;
      roles: string[];
      cmd: string;
    }>`
      select tablename, qual, with_check, roles::text[] as roles, cmd from pg_policies where schemaname = 'public'`.execute(
      admin,
    );
    for (const t of tenant) {
      const appPolicies = rows.filter(
        (r) => r.tablename === t && r.roles.some((x) => x === "app_user" || x === "app_job"),
      );
      expect(appPolicies.length, `${t} has a policy for app roles`).toBeGreaterThan(0);
      for (const p of appPolicies) {
        expect(p.qual ?? "", `${t} USING`).toContain("app_current_org()");
        if (p.cmd !== "SELECT") expect(p.with_check ?? "", `${t} WITH CHECK`).toContain("app_current_org()");
      }
    }
  });

  it("application login roles cannot bypass RLS, are not superusers, and own no objects", async () => {
    const { rows } = await sql<{
      rolname: string;
      rolbypassrls: boolean;
      rolsuper: boolean;
      owned: number;
      in_owner: boolean;
    }>`
      select r.rolname, r.rolbypassrls, r.rolsuper,
             (select count(*)::int from pg_class c where c.relowner = r.oid) as owned,
             pg_has_role(r.rolname, 'app_owner', 'MEMBER') as in_owner
      from pg_roles r where r.rolname = any(${[...APP_LOGIN_ROLES]})`.execute(admin);
    expect(rows).toHaveLength(APP_LOGIN_ROLES.length);
    for (const r of rows) {
      expect(r, r.rolname).toMatchObject({ rolbypassrls: false, rolsuper: false, owned: 0, in_owner: false });
    }
  });

  it("all public and infra tables are owned by the NOLOGIN owner role", async () => {
    const { rows } = await sql<{ relname: string; owner: string }>`
      select c.relname, pg_get_userbyid(c.relowner) as owner
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = any(${["public", ...INFRA_SCHEMAS]}) and c.relkind in ('r', 'v', 'p')`.execute(admin);
    expect(rows.filter((r) => r.owner !== "app_owner").map((r) => r.relname)).toEqual([]);
    const { rows: owner } = await sql<{
      rolcanlogin: boolean;
    }>`select rolcanlogin from pg_roles where rolname = 'app_owner'`.execute(admin);
    expect(owner[0]?.rolcanlogin).toBe(false);
  });
});
