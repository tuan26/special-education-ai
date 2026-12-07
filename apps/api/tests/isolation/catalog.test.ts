import { sql } from "kysely";
import { afterAll, describe, expect, it } from "vitest";
import { APP_LOGIN_ROLES, INFRA_SCHEMAS, TABLE_REGISTRY } from "../../src/db/table-registry.ts";
import { dbAs } from "../support/db.ts";
import { GLOBAL_TABLES_002, PLATFORM_TABLES_002, TENANT_TABLES_002 } from "../support/students-fixtures.ts";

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
        // An INSERT-only policy has no USING clause (002 data-model §3.2, §2.11): its WITH CHECK must restrict.
        if (p.cmd !== "INSERT") expect(p.qual ?? "", `${t} USING`).toContain("app_current_org()");
        // SELECT and DELETE policies cannot have a WITH CHECK clause (PostgreSQL); their USING restricts.
        if (p.cmd !== "SELECT" && p.cmd !== "DELETE")
          expect(p.with_check ?? "", `${t} WITH CHECK`).toContain("app_current_org()");
      }
    }
  });

  it("every tenant table has policies covering BOTH app_user and app_job (002 T007)", async () => {
    const { rows } = await sql<{ tablename: string; roles: string[] }>`
      select tablename, roles::text[] as roles from pg_policies where schemaname = 'public'`.execute(admin);
    const tenant = Object.entries(TABLE_REGISTRY).filter(([, c]) => c === "tenant");
    const missing: string[] = [];
    for (const [t] of tenant) {
      const roles = new Set(rows.filter((r) => r.tablename === t).flatMap((r) => r.roles));
      for (const role of ["app_user", "app_job"]) if (!roles.has(role)) missing.push(`${t}:${role}`);
    }
    expect(missing).toEqual([]);
  });

  it("every 002 table (data-model.md §2a) is classified as documented and exists", async () => {
    const expected: Record<string, string> = {
      ...Object.fromEntries(TENANT_TABLES_002.map((t) => [t, "tenant"])),
      ...Object.fromEntries(PLATFORM_TABLES_002.map((t) => [t, "platform"])),
      ...Object.fromEntries(GLOBAL_TABLES_002.map((t) => [t, "global"])),
    };
    expect(Object.keys(expected)).toHaveLength(37);
    for (const [t, cls] of Object.entries(expected)) expect(TABLE_REGISTRY[t], t).toBe(cls);
    const { rows } = await sql<{ relname: string }>`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and c.relname = any(${Object.keys(expected)})`.execute(
      admin,
    );
    expect(rows.map((r) => r.relname).sort()).toEqual(Object.keys(expected).sort());
  });

  it("002 child-data tables filter by app_student_levels; global catalogs are read-only for app roles", async () => {
    const { rows } = await sql<{ tablename: string; qual: string | null; with_check: string | null }>`
      select tablename, qual, with_check from pg_policies
      where schemaname = 'public' and roles::text[] && array['app_user', 'app_job']::text[]`.execute(admin);
    const childTables = [
      "student_details",
      "enrollments",
      "student_assignments",
      "development_profile_domains",
      "student_profile_items",
      "external_assessments",
      "external_assessment_contents",
      "student_documents",
      "timeline_events",
    ];
    for (const t of childTables) {
      const ps = rows.filter((r) => r.tablename === t);
      expect(ps.length, t).toBeGreaterThan(0);
      for (const p of ps) expect(`${p.qual ?? ""} ${p.with_check ?? ""}`, t).toContain("app_student_levels");
    }
    for (const t of GLOBAL_TABLES_002) {
      for (const priv of ["INSERT", "UPDATE", "DELETE"]) {
        for (const role of ["app_user", "app_job", "app_platform"]) {
          const { rows: r } = await sql<{
            ok: boolean;
          }>`select has_table_privilege(${role}, ${t}, ${priv}) as ok`.execute(admin);
          expect(r[0]?.ok, `${role} ${priv} ${t}`).toBe(false);
        }
      }
    }
  });

  it("org_data_controls: only app_platform writes; tenant roles may only read their own row (R2-17)", async () => {
    const priv = async (role: string, p: string) =>
      (
        await sql<{
          ok: boolean;
        }>`select has_table_privilege(${role}, 'org_data_controls', ${p}) as ok`.execute(admin)
      ).rows[0]?.ok;
    for (const role of ["app_user", "app_job"]) {
      expect(await priv(role, "SELECT"), `${role} select`).toBe(true);
      for (const p of ["INSERT", "UPDATE", "DELETE"]) expect(await priv(role, p), `${role} ${p}`).toBe(false);
    }
    expect(await priv("app_platform", "INSERT")).toBe(true);
    expect(await priv("app_platform", "UPDATE")).toBe(true);
    const { rows } = await sql<{ cmd: string; roles: string[]; qual: string | null }>`
      select cmd, roles::text[] as roles, qual from pg_policies
      where schemaname = 'public' and tablename = 'org_data_controls'`.execute(admin);
    const tenantPolicies = rows.filter((r) => r.roles.some((x) => x === "app_user" || x === "app_job"));
    expect(tenantPolicies.length).toBeGreaterThan(0);
    for (const p of tenantPolicies) {
      expect(p.cmd).toBe("SELECT");
      expect(p.qual ?? "").toContain("app_current_org()");
    }
    const { rows: fn } = await sql<{ role: string; ok: boolean }>`
      select r as role, has_function_privilege(r, 'platform_set_data_controls(uuid, boolean, boolean, boolean, text, uuid)', 'EXECUTE') as ok
      from unnest(array['app_user', 'app_job', 'app_platform']) r`.execute(admin);
    expect(Object.fromEntries(fn.map((f) => [f.role, f.ok]))).toEqual({
      app_user: false,
      app_job: false,
      app_platform: true,
    });
  });

  it("every SECURITY DEFINER function pins search_path and is not executable by PUBLIC", async () => {
    const { rows } = await sql<{ proname: string; config: string[] | null; public_exec: boolean }>`
      select p.proname, p.proconfig as config,
             has_function_privilege('public', p.oid, 'EXECUTE') as public_exec
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prosecdef`.execute(admin);
    expect(rows.length).toBeGreaterThan(0);
    const unpinned = rows
      .filter((r) => !(r.config ?? []).some((c) => c.startsWith("search_path=")))
      .map((r) => r.proname);
    expect(unpinned).toEqual([]);
    const studentFns = rows.filter((r) =>
      /^(app_student|students_|consent_|imports_|guardians_|platform_set)/.test(r.proname),
    );
    expect(studentFns.length).toBeGreaterThan(5);
    expect(studentFns.filter((r) => r.public_exec).map((r) => r.proname)).toEqual([]);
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
