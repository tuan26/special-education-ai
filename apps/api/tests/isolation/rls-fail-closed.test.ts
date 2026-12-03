import { sql } from "kysely";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../src/db/context.ts";
import { dbAs } from "../support/db.ts";
import { createOrg, type OrgFixture } from "../support/fixtures.ts";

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
