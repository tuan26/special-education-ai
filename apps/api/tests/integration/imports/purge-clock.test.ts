import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildSpreadsheet } from "../../fixtures/imports/build.ts";
import { dbAs } from "../../support/db.ts";
import { us7World, uploadAndValidate, type Us7World } from "../../support/us7.ts";

// Regression (flaky "cancel in every state > ready_for_review → cancelled": mapping suggestion 400 "unreadable").
// Root cause: `purge_after` was computed from the APPLICATION clock while `imports_job_purge()` compares it with the
// DATABASE clock. Whenever the application clock lags the database clock by ≥ 7 days (the test clock starts at
// 2026-12-02T01:00Z and stands still; any skew in production), the daily purge enqueued by the upload itself erased
// the source of a batch that had just been inspected. The deadline must come from the same clock as the comparison.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us7World;

beforeAll(async () => {
  w = await us7World(admin, appDb, "DongHoDon");
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("import purge deadline and clocks (FR-061)", () => {
  it("an application clock 8 days behind the database never purges a fresh batch", async () => {
    const owner = await w.as("owner");
    w.env.clock.advance(-(Date.now() - w.env.clock.now().getTime()) - 8 * 24 * 3600_000);
    const { batchId } = await uploadAndValidate(w, owner, await buildSpreadsheet("A", 306));
    const b = await admin
      .selectFrom("import_batches")
      .select(["purged_at", "source_file_id", "status", "purge_after", "created_at"])
      .where("id", "=", batchId)
      .executeTakeFirstOrThrow();
    expect(b.purged_at).toBeNull();
    expect(b.source_file_id).not.toBeNull();
    expect(b.status).toBe("ready_for_review");
    // 7 days after the upload on the database clock (the clock the purge compares with).
    expect(new Date(b.purge_after).getTime() - new Date(b.created_at).getTime()).toBe(7 * 24 * 3600_000);
  });
});
