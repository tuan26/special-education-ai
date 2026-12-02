import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
