import { sql } from "kysely";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../../src/db/context.ts";
import { dbAs } from "../../support/db.ts";
import { addMember, createOrg, createUser, type OrgFixture } from "../../support/fixtures.ts";

// T014: TC-20, FR-069, research R2-17 — the "real data" lock is enforced by the database itself.
const admin = dbAs("admin");
const appUser = dbAs("app_user");
const platform = dbAs("app_platform");
let synthetic: OrgFixture;
let realOrgId: string;
let realBranch: string;
let realOwner: string;

const studentValues = (orgId: string, branchId: string, createdBy: string, isSynthetic: boolean) => ({
  id: uuidv7(),
  organization_id: orgId,
  student_code: `HS${uuidv7().slice(-8)}`,
  full_name: "Trẻ Kiểm Tra (GIẢ LẬP)",
  preferred_name: null,
  name_search: "tre kiem tra (gia lap)",
  birth_month: "2021-05-01",
  current_branch_id: branchId,
  is_synthetic: isSynthetic,
  created_by: createdBy,
});

beforeAll(async () => {
  synthetic = await createOrg(admin, "GuardSyn");
  // A NON-synthetic organization (as production will have). It holds no child data in this test.
  realOrgId = uuidv7();
  await admin
    .insertInto("organizations")
    .values({
      id: realOrgId,
      name: "Tổ chức không giả lập (kiểm thử)",
      display_name: "Tổ chức không giả lập (kiểm thử)",
      contact_email: null,
      contact_phone: null,
      address: null,
      logo_file_id: null,
      is_synthetic: false,
      session_policy: "{}",
      settings: "{}",
    })
    .execute();
  realBranch = uuidv7();
  await admin
    .insertInto("branches")
    .values({ id: realBranch, organization_id: realOrgId, name: "CN kiểm thử", address: null, phone: null })
    .execute();
  realOwner = await createUser(admin, "guard-real-owner");
  await addMember(admin, realOrgId, realOwner, [{ role: "owner" }]);
});
afterAll(async () => Promise.all([admin.destroy(), appUser.destroy(), platform.destroy()]));

const asOwner = (orgId: string, userId: string) => ({
  organizationId: orgId,
  userId,
  activeRole: "owner" as const,
});

describe("students_real_data_guard (TC-20, FR-069)", () => {
  it("rejects a child in a non-synthetic organization when there is no org_data_controls row (fail closed)", async () => {
    await expect(
      withDbContext(appUser, asOwner(realOrgId, realOwner), (trx) =>
        trx
          .insertInto("students")
          .values(studentValues(realOrgId, realBranch, realOwner, true))
          .execute(),
      ),
    ).rejects.toThrow(/real_data_locked/);
  });

  it("rejects it while real_data_enabled = false — even when the row claims is_synthetic", async () => {
    await sql`select platform_set_data_controls(${realOrgId}::uuid, false, false, false, ${"Khởi tạo (kiểm thử)"}, null)`.execute(
      platform,
    );
    for (const isSynthetic of [true, false]) {
      await expect(
        withDbContext(appUser, asOwner(realOrgId, realOwner), (trx) =>
          trx
            .insertInto("students")
            .values(studentValues(realOrgId, realBranch, realOwner, isSynthetic))
            .execute(),
        ),
      ).rejects.toThrow(/real_data_locked/);
    }
    const n = await admin
      .selectFrom("students")
      .select("id")
      .where("organization_id", "=", realOrgId)
      .execute();
    expect(n).toHaveLength(0);
  });

  it("a synthetic organization always stores is_synthetic = true, on insert and on update", async () => {
    const values = studentValues(synthetic.orgId, synthetic.branchA, synthetic.ownerUserId, false);
    await withDbContext(appUser, asOwner(synthetic.orgId, synthetic.ownerUserId), (trx) =>
      trx.insertInto("students").values(values).execute(),
    );
    const row = await admin
      .selectFrom("students")
      .select("is_synthetic")
      .where("id", "=", values.id)
      .executeTakeFirstOrThrow();
    expect(row.is_synthetic).toBe(true);
    await withDbContext(appUser, asOwner(synthetic.orgId, synthetic.ownerUserId), (trx) =>
      trx.updateTable("students").set({ is_synthetic: false }).where("id", "=", values.id).execute(),
    );
    const after = await admin
      .selectFrom("students")
      .select("is_synthetic")
      .where("id", "=", values.id)
      .executeTakeFirstOrThrow();
    expect(after.is_synthetic).toBe(true);
  });

  it("the guard also applies to privileged writers (it is a trigger, not only a policy)", async () => {
    await expect(
      admin
        .insertInto("students")
        .values(studentValues(realOrgId, realBranch, realOwner, false))
        .execute(),
    ).rejects.toThrow(/real_data_locked/);
  });

  it("tenant roles cannot change the lock; only the platform role can (with a reason)", async () => {
    await expect(
      withDbContext(appUser, asOwner(realOrgId, realOwner), (trx) =>
        trx.updateTable("org_data_controls").set({ real_data_enabled: true }).execute(),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      withDbContext(appUser, asOwner(realOrgId, realOwner), (trx) =>
        sql`select platform_set_data_controls(${realOrgId}::uuid, true, false, false, ${"x"}, null)`.execute(
          trx,
        ),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      sql`select platform_set_data_controls(${realOrgId}::uuid, true, false, false, ${""}, null)`.execute(
        platform,
      ),
    ).rejects.toThrow(/reason/);
    const visible = await withDbContext(appUser, asOwner(realOrgId, realOwner), (trx) =>
      trx.selectFrom("org_data_controls").select(["real_data_enabled", "organization_id"]).execute(),
    );
    expect(visible).toEqual([{ real_data_enabled: false, organization_id: realOrgId }]);
  });

  it("once the platform enables real data, a non-synthetic child can be created (not before)", async () => {
    await sql`select platform_set_data_controls(${realOrgId}::uuid, true, false, false, ${"Founder duyệt (kiểm thử)"}, null)`.execute(
      platform,
    );
    const values = studentValues(realOrgId, realBranch, realOwner, false);
    await withDbContext(appUser, asOwner(realOrgId, realOwner), (trx) =>
      trx.insertInto("students").values(values).execute(),
    );
    const row = await admin
      .selectFrom("students")
      .select("is_synthetic")
      .where("id", "=", values.id)
      .executeTakeFirstOrThrow();
    expect(row.is_synthetic).toBe(false);
    // Clean up: this test database must not keep a non-synthetic child row around for other suites.
    await admin.deleteFrom("students").where("id", "=", values.id).execute();
    await sql`select platform_set_data_controls(${realOrgId}::uuid, false, false, false, ${"Khóa lại (kiểm thử)"}, null)`.execute(
      platform,
    );
  });
});
