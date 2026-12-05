import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../src/db/context.ts";
import { resolveTenantContext, TenantContextError } from "../../src/modules/tenancy/index.ts";
import { dbAs } from "../support/db.ts";
import { addMember, createOrg, createUser, type OrgFixture } from "../support/fixtures.ts";

// TC-42, TC-43 (API part), FR-022b.
const admin = dbAs("admin");
const appUser = dbAs("app_user");
let a: OrgFixture;
let b: OrgFixture;
const base = { mfaVerifiedAt: null, lastAuthAt: new Date() };

beforeAll(async () => {
  a = await createOrg(admin, "CtxA");
  b = await createOrg(admin, "CtxB");
});
afterAll(async () => Promise.all([admin.destroy(), appUser.destroy()]));

const expectReject = async (p: Promise<unknown>, reason: string) => {
  await expect(p).rejects.toBeInstanceOf(TenantContextError);
  await expect(p).rejects.toMatchObject({ reason });
};

describe("resolveTenantContext", () => {
  it("builds the context with the union of the active role's scopes", async () => {
    const user = await createUser(admin, "multi");
    await addMember(admin, a.orgId, user, [
      { role: "specialist", branchId: a.branchA },
      { role: "specialist", branchId: a.branchB },
      { role: "teacher", branchId: a.branchA },
    ]);
    const ctx = await resolveTenantContext(
      appUser,
      { ...base, userId: user, activeOrganizationId: a.orgId, activeRole: "specialist" },
      "r1",
    );
    expect(ctx.scopes).toHaveLength(2);
    expect(ctx.activeRole).toBe("specialist");
    expect(ctx.mfaVerified).toBe(false);
  });

  it("missing context is rejected (TC-42)", async () => {
    await expectReject(
      resolveTenantContext(
        appUser,
        { ...base, userId: a.ownerUserId, activeOrganizationId: null, activeRole: null },
        "r",
      ),
      "missing",
    );
  });

  it("an organization the user is not a member of is rejected (TC-43)", async () => {
    await expectReject(
      resolveTenantContext(
        appUser,
        { ...base, userId: a.ownerUserId, activeOrganizationId: b.orgId, activeRole: "owner" },
        "r",
      ),
      "membership_inactive",
    );
  });

  it("a role the user does not (or no longer) hold is rejected (TC-43)", async () => {
    await expectReject(
      resolveTenantContext(
        appUser,
        { ...base, userId: a.teacherAUserId, activeOrganizationId: a.orgId, activeRole: "owner" },
        "r",
      ),
      "role_revoked",
    );
    await admin
      .updateTable("role_assignments")
      .set({ revoked_at: new Date() })
      .where("role", "=", "branch_manager")
      .where("organization_id", "=", a.orgId)
      .execute();
    await expectReject(
      resolveTenantContext(
        appUser,
        { ...base, userId: a.managerAUserId, activeOrganizationId: a.orgId, activeRole: "branch_manager" },
        "r",
      ),
      "role_revoked",
    );
  });

  it("a deactivated membership is rejected (TC-43)", async () => {
    await admin
      .updateTable("memberships")
      .set({ status: "deactivated" })
      .where("user_id", "=", a.teacherAUserId)
      .execute();
    await expectReject(
      resolveTenantContext(
        appUser,
        { ...base, userId: a.teacherAUserId, activeOrganizationId: a.orgId, activeRole: "teacher" },
        "r",
      ),
      "membership_inactive",
    );
  });

  it("a suspended organization is rejected (TC-43)", async () => {
    await admin.updateTable("organizations").set({ status: "suspended" }).where("id", "=", b.orgId).execute();
    await expectReject(
      resolveTenantContext(
        appUser,
        { ...base, userId: b.ownerUserId, activeOrganizationId: b.orgId, activeRole: "owner" },
        "r",
      ),
      "org_suspended",
    );
  });
});

// 002 T016 / R2-03: the active role travels into the database as a transaction-local setting.
describe("withDbContext activeRole (002 R2-03)", () => {
  const read = (trx: Parameters<Parameters<typeof withDbContext>[2]>[0]) =>
    sql<{ role: string | null; raw: string | null }>`
      select app_current_role() as role, current_setting('app.active_role', true) as raw`
      .execute(trx)
      .then((r) => r.rows[0]!);

  it("sets app.active_role inside the transaction and app_current_role() reads it", async () => {
    const got = await withDbContext(
      appUser,
      { organizationId: a.orgId, userId: a.ownerUserId, activeRole: "owner" },
      read,
    );
    expect(got.role).toBe("owner");
  });

  it("omitting activeRole (001 callers) yields NULL — never a leftover value", async () => {
    await withDbContext(
      appUser,
      { organizationId: a.orgId, userId: a.ownerUserId, activeRole: "owner" },
      read,
    );
    for (let i = 0; i < 6; i++) {
      const got = await withDbContext(appUser, { organizationId: a.orgId, userId: a.ownerUserId }, read);
      expect(got.role).toBeNull();
    }
  });

  it("the setting is cleared at commit and at rollback (pooled connections never inherit it)", async () => {
    await withDbContext(
      appUser,
      { organizationId: a.orgId, userId: a.ownerUserId, activeRole: "owner" },
      read,
    );
    await expect(
      withDbContext(
        appUser,
        { organizationId: a.orgId, userId: a.ownerUserId, activeRole: "owner" },
        async () => {
          throw new Error("rollback");
        },
      ),
    ).rejects.toThrow("rollback");
    for (let i = 0; i < 6; i++) {
      const outside = await appUser.transaction().execute(read);
      expect(outside.role).toBeNull();
    }
  });
});
