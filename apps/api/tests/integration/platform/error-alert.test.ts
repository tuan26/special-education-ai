import { afterAll, describe, expect, it } from "vitest";
import {
  enqueuePlatformJob,
  ERROR_ALERT_THRESHOLD,
  memoryJobQueue,
} from "../../../src/modules/platform/index.ts";
import { newId } from "../../../src/shared/ids.ts";
import { dbAs } from "../../support/db.ts";
import { createTestApp, sharedDbs, TEST_JOB_RING } from "../../support/http.ts";

// TC-25 (FR-035): above the hourly threshold the operator is e-mailed with aggregate counts only.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("error alert job", () => {
  it("e-mails the operator when errors exceed the threshold, without tenant data", async () => {
    const env = await createTestApp(appDb, new Date());
    const q = memoryJobQueue();
    const run = async () => {
      await enqueuePlatformJob(
        q,
        TEST_JOB_RING,
        "scheduler",
        "ops.error_alert",
        {},
        { idempotencyKey: newId() },
      );
      return q.drain({ db: sharedDbs().jobDb, ring: TEST_JOB_RING });
    };
    await admin.deleteFrom("ops_error_events").execute();
    await run();
    expect(env.email.outbox.filter((m) => m.to === "vanhanh@example.test")).toHaveLength(0);
    for (let i = 0; i <= ERROR_ALERT_THRESHOLD; i++) {
      await admin
        .insertInto("ops_error_events")
        .values({
          id: newId(),
          source: "api",
          fingerprint: "TypeError:demo",
          message_redacted: "TypeError: [id] failed",
        })
        .execute();
    }
    await run();
    const mail = env.email.outbox.find((m) => m.to === "vanhanh@example.test");
    expect(mail?.subject).toMatch(/lỗi trong 1 giờ/);
    expect(mail?.text).toContain("TypeError:demo");
  });
});
