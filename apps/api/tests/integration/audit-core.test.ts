import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { recordAudit, recordAuditDetached, registerAuditRedaction } from "../../src/modules/audit/index.ts";
import { withDbContext } from "../../src/db/context.ts";
import { dbAs } from "../support/db.ts";
import { createOrg, type OrgFixture } from "../support/fixtures.ts";

// T018 / FR-026–FR-029, FR-028a.
const admin = dbAs("admin");
const appUser = dbAs("app_user");
let a: OrgFixture;
let b: OrgFixture;

beforeAll(async () => {
  a = await createOrg(admin, "AuditA");
  b = await createOrg(admin, "AuditB");
  registerAuditRedaction("branch", ["name", "status", "password_hash"]);
});
afterAll(async () => Promise.all([admin.destroy(), appUser.destroy()]));

const countFor = async (org: string, action: string) =>
  Number(
    (
      await admin
        .selectFrom("audit_events")
        .select((eb) => eb.fn.countAll().as("n"))
        .where("organization_id", "=", org)
        .where("action", "=", action)
        .executeTakeFirstOrThrow()
    ).n,
  );

describe("audit core", () => {
  it("is written in the same transaction as the action and rolls back with it", async () => {
    await withDbContext(appUser, { organizationId: a.orgId, userId: a.ownerUserId }, (trx) =>
      recordAudit(trx, {
        organizationId: a.orgId,
        actorType: "user",
        actorUserId: a.ownerUserId,
        action: "branch.updated",
        outcome: "success",
      }),
    );
    expect(await countFor(a.orgId, "branch.updated")).toBe(1);
    await expect(
      withDbContext(appUser, { organizationId: a.orgId, userId: a.ownerUserId }, async (trx) => {
        await recordAudit(trx, {
          organizationId: a.orgId,
          actorType: "user",
          actorUserId: a.ownerUserId,
          action: "branch.rolled_back",
          outcome: "success",
        });
        throw new Error("action failed");
      }),
    ).rejects.toThrow("action failed");
    expect(await countFor(a.orgId, "branch.rolled_back")).toBe(0);
  });

  it("detached events survive a rolled-back action (denied access)", async () => {
    await recordAuditDetached(appUser, {
      organizationId: a.orgId,
      actorType: "user",
      actorUserId: a.teacherAUserId,
      action: "access.denied",
      outcome: "denied",
    });
    expect(await countFor(a.orgId, "access.denied")).toBe(1);
  });

  it("cannot append an event for another organization than the tenant context", async () => {
    await expect(
      withDbContext(appUser, { organizationId: a.orgId, userId: a.ownerUserId }, (trx) =>
        recordAudit(trx, {
          organizationId: b.orgId,
          actorType: "user",
          actorUserId: a.ownerUserId,
          action: "forged.event",
          outcome: "success",
        }),
      ),
    ).rejects.toThrow(/does not match tenant context/);
  });

  it("keeps only allow-listed snapshot fields and never secrets", async () => {
    await withDbContext(appUser, { organizationId: a.orgId, userId: a.ownerUserId }, (trx) =>
      recordAudit(trx, {
        organizationId: a.orgId,
        actorType: "user",
        actorUserId: a.ownerUserId,
        action: "branch.renamed",
        targetType: "branch",
        outcome: "success",
        before: { name: "Cũ", internal_note: "x", password_hash: "SHOULD-NOT-APPEAR" },
        after: { name: "Mới" },
      }),
    );
    const row = await admin
      .selectFrom("audit_events")
      .select(["before", "after"])
      .where("action", "=", "branch.renamed")
      .executeTakeFirstOrThrow();
    expect(row.before).toEqual({ name: "Cũ" });
    expect(row.after).toEqual({ name: "Mới" });
    expect(JSON.stringify(row)).not.toContain("SHOULD-NOT-APPEAR");
  });

  it("is append-only: UPDATE, DELETE and TRUNCATE are rejected even for the superuser", async () => {
    await expect(
      sql`update audit_events set action = 'x.tampered' where organization_id = ${a.orgId}`.execute(admin),
    ).rejects.toThrow(/append-only/);
    await expect(
      sql`delete from audit_events where organization_id = ${a.orgId}`.execute(admin),
    ).rejects.toThrow(/append-only/);
    await expect(sql`truncate audit_events`.execute(admin)).rejects.toThrow(/append-only/);
    await expect(appUser.deleteFrom("audit_events").execute()).rejects.toThrow(/permission denied/);
  });

  it("users only read their own organization's events", async () => {
    await recordAuditDetached(appUser, {
      organizationId: b.orgId,
      actorType: "user",
      actorUserId: b.ownerUserId,
      action: "b.only",
      outcome: "success",
    });
    const seen = await withDbContext(appUser, { organizationId: a.orgId, userId: a.ownerUserId }, (trx) =>
      trx.selectFrom("audit_events").select("organization_id").execute(),
    );
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((r) => r.organization_id === a.orgId)).toBe(true);
  });

  it("hash chain verifies, and a direct tamper (triggers disabled) is detected (TC-54)", async () => {
    const verify = async (org: string) =>
      (await sql<{ broken: string | null }>`select audit_verify_chain(${org}::uuid) as broken`.execute(admin))
        .rows[0]!.broken;
    expect(await verify(a.orgId)).toBeNull();
    await sql`alter table audit_events disable trigger audit_events_append_only`.execute(admin);
    try {
      await sql`update audit_events set reason = 'tampered' where organization_id = ${a.orgId} and seq = 1`.execute(
        admin,
      );
    } finally {
      await sql`alter table audit_events enable trigger audit_events_append_only`.execute(admin);
    }
    expect(await verify(a.orgId)).toBe("1");
  });
});
