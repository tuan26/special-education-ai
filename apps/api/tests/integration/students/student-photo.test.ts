import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fakeScanner, registerFileJobs } from "../../../src/modules/platform/index.ts";
import { dbAs } from "../../support/db.ts";
import { TEST_JOB_RING, type Browser } from "../../support/http.ts";
import { createStudentWorld, insertStudent, type StudentWorld } from "../../support/students-fixtures.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";

// T094/T095 (photo part, FR-001, FR-051, FR-051a): PUT /students/{id}/photo needs student.update_basic + S1 + M3;
// the image is quarantined and scanned (student_photo purpose); it is unusable until `clean` (409 file_not_ready);
// audit `student.photo_set` with the file id only. Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;
let noConsent: string;

// 1×1 PNG (synthetic).
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);
function photo(b: Browser, sid: string, data = PNG, type = "image/png") {
  const boundary = "----lanecphoto" + Math.random().toString(16).slice(2);
  const payload = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="anh.png"\r\nContent-Type: ${type}\r\n\r\n`,
    ),
    data,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return b.request({
    method: "PUT",
    url: `/api/v1/students/${sid}/photo`,
    payload,
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
  });
}

beforeAll(async () => {
  w = await us1World(admin, appDb, "AnhTre");
  world = await createStudentWorld(admin, w.org, w.staff);
  noConsent = await insertStudent(admin, w.org, { label: "Ảnh chưa đồng ý" });
  registerFileJobs({
    storage: w.env.storage,
    scanner: fakeScanner(),
    queue: w.env.queue,
    ring: TEST_JOB_RING,
    appEnv: "test",
  });
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("student photo (T094/T095)", () => {
  it("manager sets the photo: file quarantined + pending, photo_file_id set, audited; unusable until clean", async () => {
    const m = await w.as("managerA");
    const res = await photo(m, world.studentId);
    expect(res.statusCode, res.body).toBe(201);
    const { fileId, scanStatus } = res.json();
    expect(scanStatus).toBe("pending");
    const s = await admin
      .selectFrom("students")
      .select("photo_file_id")
      .where("id", "=", world.studentId)
      .executeTakeFirstOrThrow();
    expect(s.photo_file_id).toBe(fileId);
    const f = await admin
      .selectFrom("file_objects")
      .select(["purpose", "scan_status", "quarantined"])
      .where("id", "=", fileId)
      .executeTakeFirstOrThrow();
    expect(f).toEqual({ purpose: "student_photo", scan_status: "pending", quarantined: true });
    const dl = await m.get(`/api/v1/files/${fileId}/download`);
    expect(dl.statusCode).toBe(409);
    expect(dl.json().code).toBe("file_not_ready");
    const audit = await auditRows(admin, w.org.orgId, "student.photo_set", world.studentId);
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit)).not.toMatch(/anh\.png/);
  });

  it("without M3 → 409 consent_required; teacher / specialist → 404; not multipart → 400", async () => {
    const res = await photo(await w.as("owner"), noConsent);
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe("consent_required");
    for (const role of ["teacherA", "leadSpecialist", "parent"] as const)
      expect((await photo(await w.as(role), world.studentId)).statusCode, role).toBe(404);
    expect(
      (await (await w.as("owner")).put(`/api/v1/students/${world.studentId}/photo`, { x: 1 })).statusCode,
    ).toBe(400);
  });

  it("a non-image file is refused", async () => {
    const res = await photo(
      await w.as("owner"),
      world.studentId,
      Buffer.from("%PDF-1.4\n%%EOF\n"),
      "application/pdf",
    );
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(res.statusCode).toBeLessThan(500);
  });
});
