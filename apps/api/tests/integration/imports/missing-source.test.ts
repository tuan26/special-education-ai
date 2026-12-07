import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { us7World, type Us7World } from "../../support/us7.ts";

// Lane H (g): a batch whose source file is gone (purged, or a fixture without a blob) never answers 500; the sheet,
// mapping-suggestion and mapping routes answer a controlled 4xx with a Vietnamese message.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us7World;
let noSource: string;
let missingBlob: string;

async function batch(sourceFileId: string | null) {
  const id = uuidv7();
  await admin
    .insertInto("import_batches")
    .values({
      id,
      organization_id: w.org.orgId,
      created_by: w.org.ownerUserId,
      file_sha256: Buffer.alloc(32, id.charCodeAt(35)),
      file_format: "xlsx",
      status: "ready_for_review",
      row_count: 1,
      source_file_id: sourceFileId,
    })
    .execute();
  return id;
}

beforeAll(async () => {
  w = await us7World(admin, appDb, "NhapMatTep");
  noSource = await batch(null);
  // A file row whose stored blob does not exist.
  const fileId = uuidv7();
  await admin
    .insertInto("file_objects")
    .values({
      id: fileId,
      organization_id: w.org.orgId,
      purpose: "import_source",
      storage_key: `org/${w.org.orgId}/import_source/${fileId}`,
      content_type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      size_bytes: 10,
      sha256: Buffer.alloc(32, 7),
      scan_status: "clean",
      created_by: w.org.ownerUserId,
    })
    .execute();
  missingBlob = await batch(fileId);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("import batch without its source file", () => {
  it.each([
    ["GET", "sheets"],
    ["GET", "mapping-suggestion"],
  ])("%s /imports/:id/%s → 4xx, never 500", async (method, path) => {
    const o = await w.as("owner");
    for (const id of [noSource, missingBlob]) {
      const res = await o.request({ method: method as "GET", url: `/api/v1/imports/${id}/${path}` });
      expect(res.statusCode, `${id} ${res.body}`).toBeGreaterThanOrEqual(400);
      expect(res.statusCode, res.body).toBeLessThan(500);
      expect(res.json().code).toBe("invalid_transition");
      expect(res.json().title).toContain("tệp gốc");
    }
  });
});
