import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EXPORT_CLEANUP_JOB, enqueuePlatformJob } from "../../../src/modules/platform/index.ts";
import { dbAs } from "../../support/db.ts";
import { createOrg, type OrgFixture } from "../../support/fixtures.ts";
import { createTestApp, TEST_JOB_RING } from "../../support/http.ts";

// Founder D-35 (2026-12-06): expired export files of 001 and 002 exports are deleted from storage by a daily
// platform job (narrow definer functions, migration 0026); exports become `expired`, file objects `deleted_at`.
// Not-yet-expired exports and other purposes are untouched. Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let env: Awaited<ReturnType<typeof createTestApp>>;
let a: OrgFixture;
let b: OrgFixture;

beforeAll(async () => {
  env = await createTestApp(appDb);
  a = await createOrg(admin, "DonXuat");
  b = await createOrg(admin, "DonXuatKhac");
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

async function exportFile(
  org: OrgFixture,
  purpose: "data_export" | "student_bundle_export",
  expiresInMs: number,
) {
  const fileId = uuidv7();
  const key = `org/${org.orgId}/${purpose}/${fileId}`;
  await env.storage.put(key, Buffer.from("tệp xuất (GIẢ LẬP)"));
  await admin
    .insertInto("file_objects")
    .values({
      id: fileId,
      organization_id: org.orgId,
      storage_key: key,
      purpose,
      content_type: purpose === "data_export" ? "text/csv" : "application/zip",
      size_bytes: 10,
      sha256: Buffer.alloc(32, 2),
      created_by: org.ownerUserId,
    })
    .execute();
  const exportId = uuidv7();
  await admin
    .insertInto("data_exports")
    .values({
      id: exportId,
      organization_id: org.orgId,
      requested_by: org.ownerUserId,
      export_key: purpose === "data_export" ? "org_admin" : "students.bundle",
      format: purpose === "data_export" ? "csv" : "zip",
      status: "ready",
      file_object_id: fileId,
      completed_at: new Date(),
      expires_at: new Date(Date.now() + expiresInMs),
    })
    .execute();
  return { fileId, key, exportId };
}

describe("expired export cleanup (platform job)", () => {
  it("deletes expired files of every organization, keeps valid ones, audits a count only", async () => {
    const old1 = await exportFile(a, "data_export", -60_000);
    const old2 = await exportFile(b, "student_bundle_export", -3600_000);
    const fresh = await exportFile(a, "data_export", 3600_000);
    await enqueuePlatformJob(
      env.queue,
      TEST_JOB_RING,
      "scheduler",
      EXPORT_CLEANUP_JOB,
      {},
      {
        idempotencyKey: `${EXPORT_CLEANUP_JOB}:2026-12-10`,
      },
    );
    expect(await env.drain()).toEqual([{ status: "done" }]);
    expect(env.storage.files.has(old1.key)).toBe(false);
    expect(env.storage.files.has(old2.key)).toBe(false);
    expect(env.storage.files.has(fresh.key)).toBe(true);
    const exports = await admin
      .selectFrom("data_exports")
      .select(["id", "status"])
      .where("id", "in", [old1.exportId, old2.exportId, fresh.exportId])
      .execute();
    const st = Object.fromEntries(exports.map((e) => [e.id, e.status]));
    expect(st).toEqual({ [old1.exportId]: "expired", [old2.exportId]: "expired", [fresh.exportId]: "ready" });
    const files = await admin
      .selectFrom("file_objects")
      .select(["id", "deleted_at"])
      .where("id", "in", [old1.fileId, old2.fileId, fresh.fileId])
      .execute();
    for (const f of files) expect(f.deleted_at === null, f.id).toBe(f.id === fresh.fileId);
    const audit = await admin
      .selectFrom("audit_events")
      .select(["organization_id", "reason", "after"])
      .where("action", "=", "export.expired_cleanup")
      .execute();
    expect(audit.length).toBeGreaterThan(0);
    expect(audit.every((x) => x.organization_id === null && /^count:\d+$/.test(x.reason ?? ""))).toBe(true);

    // Second run: nothing left to do, storage content of the valid export still there.
    await enqueuePlatformJob(
      env.queue,
      TEST_JOB_RING,
      "scheduler",
      EXPORT_CLEANUP_JOB,
      {},
      {
        idempotencyKey: `${EXPORT_CLEANUP_JOB}:2026-12-11`,
      },
    );
    expect(await env.drain()).toEqual([{ status: "done" }]);
    expect(env.storage.files.has(fresh.key)).toBe(true);
  });
});
