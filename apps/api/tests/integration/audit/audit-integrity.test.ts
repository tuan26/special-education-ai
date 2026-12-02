import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { recordAuditDetached } from "../../../src/modules/audit/index.ts";
import { enqueuePlatformJob, memoryJobQueue } from "../../../src/modules/platform/index.ts";
import { dbAs } from "../../support/db.ts";
import { createOrg, type OrgFixture } from "../../support/fixtures.ts";
import { createTestApp, sharedDbs, TEST_JOB_RING } from "../../support/http.ts";

// TC-54 (FR-028a): an operator who edits a row directly (bypassing triggers) is detected by the daily job,
// which records an alert. Anchors detect a rewritten past even if later hashes were recomputed.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let org: OrgFixture;

beforeAll(async () => {
  org = await createOrg(admin, "Integrity");
  await createTestApp(appDb); // registers jobs
  for (let i = 0; i < 3; i++)
    await recordAuditDetached(appDb, {
      organizationId: org.orgId,
      actorType: "user",
      actorUserId: org.ownerUserId,
      action: "branch.updated",
      outcome: "success",
      reason: `lần ${i}`,
    });
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

async function runVerify() {
  const q = memoryJobQueue();
  await enqueuePlatformJob(
    q,
    TEST_JOB_RING,
    "scheduler",
    "audit.verify_chain",
    {},
    { idempotencyKey: `v:${Math.random()}` },
  );
  return q.drain({ db: sharedDbs().jobDb, ring: TEST_JOB_RING });
}
const alerts = async () =>
  (
    await admin
      .selectFrom("ops_error_events")
      .select("message_redacted")
      .where("fingerprint", "=", "audit_chain_broken")
      .execute()
  ).filter((a) => a.message_redacted.includes(org.orgId));

describe("audit integrity job", () => {
  it("verifies, anchors, then detects a direct modification and raises an alert", async () => {
    expect(await runVerify()).toEqual([{ status: "done" }]);
    expect(await alerts()).toHaveLength(0);
    const anchors = await admin
      .selectFrom("audit_anchors")
      .selectAll()
      .where("organization_id", "=", org.orgId)
      .execute();
    expect(anchors).toHaveLength(1);

    // Privileged operator edits a row, bypassing the append-only trigger.
    await admin.transaction().execute(async (trx) => {
      await sql`set local session_replication_role = replica`.execute(trx);
      await sql`update audit_events set reason = 'đã bị sửa' where organization_id = ${org.orgId} and seq = 2`.execute(
        trx,
      );
    });
    await runVerify();
    expect((await alerts()).length).toBeGreaterThan(0);
  });

  it("the application roles cannot modify or delete audit events at all", async () => {
    await expect(
      sql`update audit_events set reason = 'x' where organization_id = ${org.orgId}`.execute(appDb),
    ).rejects.toThrow();
    await expect(
      sql`delete from audit_events where organization_id = ${org.orgId}`.execute(sharedDbs().jobDb),
    ).rejects.toThrow();
  });
});
