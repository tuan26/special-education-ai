import { sql, type Kysely } from "kysely";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { withDbContext } from "../../src/db/context.ts";
import { createMigratorDb } from "../../src/db/migrator.ts";
import {
  BRANCH_NAMES,
  planStudentsSynthetic,
  REFERENCE_DATE,
  seedStudentsSynthetic,
  type StudentsSeedResult,
} from "../../src/db/seed/students-synthetic.ts";
import type { DB } from "../../src/db/types.ts";
import { TEST_PASSWORDS } from "../support/db-info.ts";
import { dbAs } from "../support/db.ts";

// T037 (SC-013, R2-17, FR-070): deterministic synthetic children — ≥ 140 children in 7 branches (15–25 each),
// 18 months – 12 years, every FR-070 situation, refused in production, idempotent, consistent with the RLS rules.
const info = inject("db");
const owner = createMigratorDb({
  host: info.host,
  port: info.port,
  database: info.database,
  user: "app_migrator",
  password: TEST_PASSWORDS.migrator,
}) as unknown as Kysely<DB>;
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let r: StudentsSeedResult;
afterAll(async () => Promise.all([owner.destroy(), admin.destroy(), appDb.destroy()]));

const count = async (q: ReturnType<typeof sql<{ n: string }>>) => Number((await q.execute(admin)).rows[0]!.n);

beforeAll(async () => {
  r = await seedStudentsSynthetic(owner, { appEnv: "test" });
});

describe("plan (pure, deterministic)", () => {
  it("same seed → identical plan; another seed → a different one", () => {
    expect(JSON.stringify(planStudentsSynthetic(7))).toBe(JSON.stringify(planStudentsSynthetic(7)));
    expect(JSON.stringify(planStudentsSynthetic(7))).not.toBe(JSON.stringify(planStudentsSynthetic(8)));
  });

  it("7 branches of 15–25 children, ≥ 140 in total, aged 18 months – 12 years, every situation present", () => {
    for (const seed of [1, 2026, 99]) {
      const p = planStudentsSynthetic(seed);
      expect(p.branchCounts).toHaveLength(7);
      for (const n of p.branchCounts)
        (expect(n).toBeGreaterThanOrEqual(15), expect(n).toBeLessThanOrEqual(25));
      expect(p.children.length).toBeGreaterThanOrEqual(140);
      for (const c of p.children) {
        expect(c.ageMonths).toBeGreaterThanOrEqual(18);
        expect(c.ageMonths).toBeLessThan(144);
        expect(c.fullName).toMatch(/\(GIẢ LẬP\)$/);
      }
      const some = (f: (c: (typeof p.children)[number]) => boolean) => p.children.filter(f).length;
      expect(some((c) => c.guardians.some((g) => g.sharedWith))).toBeGreaterThan(0); // siblings
      expect(some((c) => c.guardians.length >= 2)).toBeGreaterThan(0);
      expect(some((c) => c.guardians.some((g) => g.status === "restricted"))).toBeGreaterThan(0);
      for (const s of ["none", "withdrawn_m1", "granted"] as const)
        expect(some((c) => c.consent === s)).toBeGreaterThan(0);
      for (const s of ["verified", "unverified", "conflicting", "none"] as const)
        expect(some((c) => c.assessment === s)).toBeGreaterThan(0);
      expect(some((c) => c.transferredFrom !== null)).toBeGreaterThan(0);
      expect(some((c) => c.returned)).toBeGreaterThan(0);
      expect(some((c) => !c.assigned)).toBeGreaterThan(0);
      for (const s of ["intake", "active", "paused", "withdrawn"] as const)
        expect(some((c) => c.status === s)).toBeGreaterThan(0);
    }
  });
});

describe("seedStudentsSynthetic", () => {
  it("refuses to run in production", async () => {
    await expect(seedStudentsSynthetic(owner, { appEnv: "production" })).rejects.toThrow(/production/);
  });

  it("writes the plan into one synthetic organization with 7 branches", async () => {
    const plan = planStudentsSynthetic();
    const org = await admin
      .selectFrom("organizations")
      .selectAll()
      .where("id", "=", r.organizationId)
      .executeTakeFirstOrThrow();
    expect(org.is_synthetic).toBe(true);
    const branches = await admin
      .selectFrom("branches")
      .select(["id", "name"])
      .where("organization_id", "=", r.organizationId)
      .execute();
    expect(branches.map((b) => b.name).sort()).toEqual([...BRANCH_NAMES].sort());
    const students = await admin
      .selectFrom("students")
      .select(["id", "full_name", "is_synthetic", "current_branch_id"])
      .where("organization_id", "=", r.organizationId)
      .execute();
    expect(students).toHaveLength(plan.children.length);
    expect(r.students).toBe(plan.children.length);
    expect(students.every((s) => s.is_synthetic && s.full_name.endsWith("(GIẢ LẬP)"))).toBe(true);
    const perBranch = Object.values(
      students.reduce<Record<string, number>>(
        (acc, s) => ({ ...acc, [s.current_branch_id]: (acc[s.current_branch_id] ?? 0) + 1 }),
        {},
      ),
    );
    expect(perBranch).toHaveLength(7);
    for (const n of perBranch) (expect(n).toBeGreaterThanOrEqual(15), expect(n).toBeLessThanOrEqual(25));
    const ages = await sql<{ min: number; max: number }>`
      select min(age_months) as min, max(age_months) as max from (
        select (extract(year from age(${REFERENCE_DATE}::date, d.date_of_birth)) * 12
              + extract(month from age(${REFERENCE_DATE}::date, d.date_of_birth)))::int as age_months
        from student_details d where d.organization_id = ${r.organizationId}) x`.execute(admin);
    expect(ages.rows[0]!.min).toBeGreaterThanOrEqual(18);
    expect(ages.rows[0]!.max).toBeLessThan(144);
    const contacts = await admin
      .selectFrom("users")
      .select("email")
      .where("display_name", "like", "%(giả lập)")
      .execute();
    expect(contacts.every((u) => !u.email || u.email.endsWith("@example.test"))).toBe(true);
  });

  it("covers the FR-070 situations in the database", async () => {
    const org = r.organizationId;
    expect(
      await count(sql`select count(*) as n from (select guardian_id from guardian_relationships where organization_id = ${org}
        group by guardian_id having count(distinct student_id) >= 2) x`),
    ).toBeGreaterThan(0); // siblings
    expect(
      await count(sql`select count(*) as n from (select student_id from guardian_relationships where organization_id = ${org}
        group by student_id having count(*) >= 2) x`),
    ).toBeGreaterThan(0);
    expect(
      await count(
        sql`select count(*) as n from guardian_relationships where organization_id = ${org} and status = 'restricted'`,
      ),
    ).toBeGreaterThan(0);
    const consent = async (state: string) =>
      count(sql`select count(*) as n from students s where s.organization_id = ${org}
        and consent_state_internal(s.id, 'M1_EDUCATION_RECORD') = ${state}`);
    expect(await consent("none")).toBeGreaterThan(0);
    expect(await consent("withdrawn")).toBeGreaterThan(0);
    expect(await consent("granted")).toBeGreaterThan(100);
    expect(
      await count(
        sql`select count(*) as n from external_assessments where organization_id = ${org} and verification_status = 'verified'`,
      ),
    ).toBeGreaterThan(0);
    expect(
      await count(
        sql`select count(*) as n from external_assessments where organization_id = ${org} and verification_status = 'unverified'`,
      ),
    ).toBeGreaterThan(0);
    expect(
      await count(sql`select count(*) as n from (select student_id from external_assessment_contents where organization_id = ${org}
        group by student_id having count(distinct classification_code) >= 2) x`),
    ).toBeGreaterThan(0); // conflicting records
    expect(
      await count(
        sql`select count(*) as n from branch_transfers where organization_id = ${org} and status = 'applied'`,
      ),
    ).toBeGreaterThan(0);
    expect(
      await count(
        sql`select count(*) as n from enrollments where organization_id = ${org} and end_reason_code = 'withdrawn'`,
      ),
    ).toBeGreaterThan(0);
    expect(
      await count(sql`select count(*) as n from students s where s.organization_id = ${org}
        and not exists (select 1 from student_assignments a where a.student_id = s.id and a.ends_on is null)`),
    ).toBeGreaterThan(0);
    expect(
      await count(
        sql`select count(*) as n from guardian_account_links where organization_id = ${org} and status = 'verified'`,
      ),
    ).toBe(7);
  });

  it("is idempotent: a second run adds nothing", async () => {
    const snapshot = async () =>
      Promise.all(
        [
          "students",
          "guardians",
          "guardian_relationships",
          "enrollments",
          "consent_records",
          "consent_record_items",
          "external_assessments",
          "student_assignments",
          "branch_transfers",
          "memberships",
          "role_assignments",
        ].map((t) =>
          count(sql`select count(*) as n from ${sql.table(t)} where organization_id = ${r.organizationId}`),
        ),
      );
    const before = await snapshot();
    await seedStudentsSynthetic(owner, { appEnv: "test" });
    expect(await snapshot()).toEqual(before);
  });

  it("is consistent with RLS: each branch manager sees exactly the children of their branch", async () => {
    const managers = await admin
      .selectFrom("role_assignments as ra")
      .innerJoin("memberships as m", "m.id", "ra.membership_id")
      .select(["m.user_id", "ra.branch_id"])
      .where("ra.organization_id", "=", r.organizationId)
      .where("ra.role", "=", "branch_manager")
      .execute();
    expect(managers).toHaveLength(7);
    for (const mgr of managers) {
      const seen = await withDbContext(
        appDb,
        { organizationId: r.organizationId, userId: mgr.user_id, activeRole: "branch_manager" },
        (trx) => trx.selectFrom("students").select("current_branch_id").execute(),
      );
      expect(seen.length).toBeGreaterThanOrEqual(15);
      expect(seen.every((s) => s.current_branch_id === mgr.branch_id)).toBe(true);
    }
  });
});
