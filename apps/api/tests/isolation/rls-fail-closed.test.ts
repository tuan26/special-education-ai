import { type Kysely, sql } from "kysely";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../src/db/context.ts";
import { dbAs } from "../support/db.ts";
import { createOrg, type OrgFixture } from "../support/fixtures.ts";
import type { DB } from "../../src/db/types.ts";
import {
  createStaff,
  createStudentWorld,
  PLATFORM_TABLES_002,
  S3_TABLES,
  type StaffFixture,
  STUDENT_SCOPED_TABLES,
  type StudentWorld,
  TENANT_TABLES_002,
} from "../support/students-fixtures.ts";

// TC-05, TC-42 (DB part), FR-022, FR-022b.
const admin = dbAs("admin");
const appUser = dbAs("app_user");
const appJob = dbAs("app_job");
let a: OrgFixture;
let b: OrgFixture;

beforeAll(async () => {
  a = await createOrg(admin, "RlsA");
  b = await createOrg(admin, "RlsB");
});
afterAll(async () => {
  await Promise.all([admin.destroy(), appUser.destroy(), appJob.destroy()]);
});

describe("RLS fail-closed (TC-05, TC-42)", () => {
  it("a query without tenant context returns zero tenant rows", async () => {
    const rows = await appUser.selectFrom("branches").selectAll().execute();
    expect(rows).toHaveLength(0);
    const orgs = await appUser.selectFrom("organizations").selectAll().execute();
    expect(orgs).toHaveLength(0);
  });

  it("a query that 'forgets' the organization filter still only sees the current tenant", async () => {
    const rows = await withDbContext(appUser, { organizationId: a.orgId, userId: a.ownerUserId }, (trx) =>
      trx.selectFrom("branches").select(["organization_id"]).execute(),
    );
    expect(rows.length).toBe(2);
    expect(new Set(rows.map((r) => r.organization_id))).toEqual(new Set([a.orgId]));
  });

  it("tenant context does not leak to the next transaction on a pooled connection", async () => {
    await withDbContext(appUser, { organizationId: a.orgId, userId: a.ownerUserId }, async () => undefined);
    for (let i = 0; i < 8; i++) {
      const rows = await appUser.selectFrom("memberships").selectAll().execute();
      expect(rows).toHaveLength(0);
    }
  });

  it("WITH CHECK blocks writing a row into another organization", async () => {
    await expect(
      withDbContext(appUser, { organizationId: a.orgId, userId: a.ownerUserId }, (trx) =>
        trx
          .insertInto("branches")
          .values({
            id: uuidv7(),
            organization_id: b.orgId,
            name: "Chi nhánh lạ",
            address: null,
            phone: null,
          })
          .execute(),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("an update targeting another organization's row affects nothing", async () => {
    const result = await withDbContext(appUser, { organizationId: a.orgId, userId: a.ownerUserId }, (trx) =>
      trx
        .updateTable("branches")
        .set({ name: "Đã bị sửa" })
        .where("organization_id", "=", b.orgId)
        .executeTakeFirst(),
    );
    expect(Number(result.numUpdatedRows)).toBe(0);
    const still = await admin
      .selectFrom("branches")
      .select("name")
      .where("organization_id", "=", b.orgId)
      .execute();
    expect(still.every((r) => r.name !== "Đã bị sửa")).toBe(true);
  });

  it("background job role is subject to the same isolation", async () => {
    const none = await appJob.selectFrom("memberships").selectAll().execute();
    expect(none).toHaveLength(0);
    const own = await withDbContext(appJob, { organizationId: b.orgId, userId: null }, (trx) =>
      trx.selectFrom("memberships").select("organization_id").execute(),
    );
    expect(own.length).toBe(3);
    expect(own.every((r) => r.organization_id === b.orgId)).toBe(true);
  });

  it("platform role cannot read tenant business tables", async () => {
    const platform = dbAs("app_platform");
    try {
      await expect(platform.selectFrom("memberships").selectAll().execute()).rejects.toThrow(
        /permission denied/,
      );
      await expect(platform.selectFrom("branches").selectAll().execute()).rejects.toThrow(
        /permission denied/,
      );
      const stats = await sql<{
        organization_id: string;
        member_count: string;
      }>`select * from v_org_admin_stats where organization_id = ${a.orgId}`.execute(platform);
      expect(Number(stats.rows[0]?.member_count)).toBe(3);
    } finally {
      await platform.destroy();
    }
  });

  it("an empty or malformed context value never widens access", async () => {
    await expect(
      appUser.transaction().execute(async (trx) => {
        await sql`select set_config('app.org_id', ${"' or 1=1 --"}, true)`.execute(trx);
        return trx.selectFrom("branches").selectAll().execute();
      }),
    ).rejects.toThrow(/invalid input syntax for type uuid/);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Feature 002 (T008, TC-06, FR-033b, data-model.md §3.3): every 002 table fails closed.
describe("002 tables fail closed (T008)", () => {
  let sa: StaffFixture;
  let wa: StudentWorld;
  let wb: StudentWorld;
  let sb: StaffFixture;

  beforeAll(async () => {
    sa = await createStaff(admin, a, "RlsA");
    sb = await createStaff(admin, b, "RlsB");
    wa = await createStudentWorld(admin, a, sa);
    wb = await createStudentWorld(admin, b, sb);
  });

  const countAll = async (db: Kysely<DB>, table: string) =>
    Number(
      (await sql<{ n: string }>`select count(*)::text as n from ${sql.table(table)}`.execute(db)).rows[0]!.n,
    );

  it("without any context, app_user and app_job see zero rows of every 002 table", async () => {
    for (const t of [...TENANT_TABLES_002, ...PLATFORM_TABLES_002]) {
      expect(await countAll(appUser, t), `app_user ${t}`).toBe(0);
      expect(await countAll(appJob, t), `app_job ${t}`).toBe(0);
    }
  });

  it("organization context without app.active_role → zero child rows (fail closed)", async () => {
    await withDbContext(appUser, { organizationId: a.orgId, userId: a.ownerUserId }, async (trx) => {
      for (const t of STUDENT_SCOPED_TABLES) expect(await countAll(trx, t), t).toBe(0);
    });
  });

  it("a role the user does not hold (or an unknown role) → zero child rows", async () => {
    for (const role of ["teacher", "specialist", "parent"] as const) {
      await withDbContext(
        appUser,
        { organizationId: a.orgId, userId: a.ownerUserId, activeRole: role },
        async (trx) => {
          for (const t of STUDENT_SCOPED_TABLES) expect(await countAll(trx, t), `${role} ${t}`).toBe(0);
        },
      );
    }
    await expect(
      appUser.transaction().execute(async (trx) => {
        await sql`select set_config('app.org_id', ${a.orgId}, true), set_config('app.user_id', ${a.ownerUserId}, true),
                         set_config('app.active_role', 'superuser', true)`.execute(trx);
        return countAll(trx, "students");
      }),
    ).resolves.toBe(0);
  });

  it("the real owner context sees the child (non-vacuous check), but never S3 content without a reason session", async () => {
    await withDbContext(
      appUser,
      { organizationId: a.orgId, userId: a.ownerUserId, activeRole: "owner" },
      async (trx) => {
        for (const t of STUDENT_SCOPED_TABLES) {
          const n = await countAll(trx, t);
          if ((S3_TABLES as readonly string[]).includes(t)) expect(n, t).toBe(0);
          else expect(n, t).toBeGreaterThan(0);
        }
      },
    );
  });

  it("forged context: an organization the user is not a member of → zero child rows", async () => {
    await withDbContext(
      appUser,
      { organizationId: b.orgId, userId: a.ownerUserId, activeRole: "owner" },
      async (trx) => {
        for (const t of STUDENT_SCOPED_TABLES) expect(await countAll(trx, t), t).toBe(0);
      },
    );
    // A deactivated membership is the same as no membership.
    await withDbContext(
      appUser,
      { organizationId: b.orgId, userId: sb.adminStaffUserId, activeRole: "admin_staff" },
      async (trx) => expect(await countAll(trx, "students")).toBeGreaterThan(0),
    );
    await admin
      .updateTable("memberships")
      .set({ status: "deactivated" })
      .where("user_id", "=", sb.adminStaffUserId)
      .execute();
    await withDbContext(
      appUser,
      { organizationId: b.orgId, userId: sb.adminStaffUserId, activeRole: "admin_staff" },
      async (trx) => expect(await countAll(trx, "students")).toBe(0),
    );
  });

  it("WITH CHECK blocks writing 002 rows into another organization", async () => {
    const ctx = { organizationId: a.orgId, userId: a.ownerUserId, activeRole: "owner" as const };
    await expect(
      withDbContext(appUser, ctx, (trx) =>
        trx
          .insertInto("student_details")
          .values({
            student_id: wb.studentId,
            organization_id: b.orgId,
            date_of_birth: "2020-01-01",
            dob_precision: "day",
            updated_by: a.ownerUserId,
          })
          .execute(),
      ),
    ).rejects.toThrow(/row-level security|duplicate key/);
    await expect(
      withDbContext(appUser, ctx, (trx) =>
        trx
          .insertInto("guardians")
          .values({
            id: uuidv7(),
            organization_id: b.orgId,
            full_name: "Người lạ (GIẢ LẬP)",
            name_search: "nguoi la",
            phone_e164: "+84900099999",
            created_by: a.ownerUserId,
          })
          .execute(),
      ),
    ).rejects.toThrow(/row-level security/);
    await expect(
      withDbContext(appUser, ctx, (trx) =>
        trx
          .insertInto("student_profile_items")
          .values({
            id: uuidv7(),
            organization_id: a.orgId,
            student_id: wb.studentId,
            kind: "strength",
            content: "Không được ghi (GIẢ LẬP)",
            source_code: "N3_TEACHER_OBSERVATION",
            created_by: a.ownerUserId,
          })
          .execute(),
      ),
    ).rejects.toThrow(/row-level security|foreign key/);
    const r = await withDbContext(appUser, ctx, (trx) =>
      trx
        .updateTable("students")
        .set({ preferred_name: "Đã sửa" })
        .where("id", "=", wb.studentId)
        .executeTakeFirst(),
    );
    expect(Number(r.numUpdatedRows)).toBe(0);
  });

  it("system jobs (app_job, no user, no role) read zero child rows directly", async () => {
    await withDbContext(appJob, { organizationId: a.orgId, userId: null }, async (trx) => {
      for (const t of [
        ...STUDENT_SCOPED_TABLES,
        "student_profile_drafts",
        "sensitive_access_sessions",
        "student_view_marks",
        "import_batches",
        "import_rows",
        "in_app_notifications",
      ])
        expect(await countAll(trx, t), t).toBe(0);
    });
  });

  it("system jobs do their work only through narrow definer functions that app_user cannot call", async () => {
    const calls = [
      sql`select students_job_purge_drafts() as r`,
      sql`select students_job_expire_transfers() as r`,
      sql`select students_job_end_invalid_assignments() as r`,
      sql`select students_job_apply_transfer(${uuidv7()}::uuid) as r`,
      sql`select count(*) as r from imports_job_purge()`,
      sql`select count(*) as r from consent_job_due_requests()`,
    ];
    for (const q of calls) {
      await expect(
        withDbContext(appJob, { organizationId: a.orgId, userId: null }, (trx) => q.execute(trx)),
      ).resolves.toBeDefined();
      await expect(
        withDbContext(
          appUser,
          { organizationId: a.orgId, userId: a.ownerUserId, activeRole: "owner" },
          (trx) => q.execute(trx),
        ),
      ).rejects.toThrow(/permission denied/);
    }
    // Without an organization context the job functions refuse to run.
    await expect(
      appJob.transaction().execute((trx) => sql`select students_job_purge_drafts()`.execute(trx)),
    ).rejects.toThrow(/tenant context required/);
  });

  it("T050: the platform draft purge runs only as app_job WITHOUT an organization context", async () => {
    await expect(
      appJob.transaction().execute((trx) => sql`select students_platform_purge_drafts() as r`.execute(trx)),
    ).resolves.toBeDefined();
    await expect(
      withDbContext(appJob, { organizationId: a.orgId, userId: null }, (trx) =>
        sql`select students_platform_purge_drafts()`.execute(trx),
      ),
    ).rejects.toThrow(/platform context required/);
    await expect(
      withDbContext(appUser, { organizationId: a.orgId, userId: a.ownerUserId, activeRole: "owner" }, (trx) =>
        sql`select students_platform_purge_drafts()`.execute(trx),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("T078: the platform list of organizations with due data requests runs only as app_job WITHOUT an organization context and returns IDs only", async () => {
    const res = await appJob
      .transaction()
      .execute((trx) =>
        sql<Record<string, unknown>>`select * from consent_platform_orgs_with_due_requests() as o`.execute(
          trx,
        ),
      );
    for (const row of res.rows) expect(Object.keys(row)).toEqual(["o"]);
    await expect(
      withDbContext(appJob, { organizationId: a.orgId, userId: null }, (trx) =>
        sql`select consent_platform_orgs_with_due_requests()`.execute(trx),
      ),
    ).rejects.toThrow(/platform context required/);
    await expect(
      withDbContext(appUser, { organizationId: a.orgId, userId: a.ownerUserId, activeRole: "owner" }, (trx) =>
        sql`select consent_platform_orgs_with_due_requests()`.execute(trx),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("a user-initiated job (app_job + signed activeRole) is subject to the same per-child RLS as the user", async () => {
    const asTeacher = { organizationId: a.orgId, userId: a.teacherAUserId, activeRole: "teacher" as const };
    const viaJob = await withDbContext(appJob, asTeacher, (trx) => countAll(trx, "student_profile_items"));
    const viaUser = await withDbContext(appUser, asTeacher, (trx) => countAll(trx, "student_profile_items"));
    expect(viaJob).toBe(viaUser);
    expect(viaJob).toBeGreaterThan(0);
    await withDbContext(appJob, asTeacher, async (trx) => {
      expect(await countAll(trx, "student_details")).toBe(0);
      expect(await countAll(trx, "external_assessments")).toBe(0);
    });
    void wa;
  });
});
