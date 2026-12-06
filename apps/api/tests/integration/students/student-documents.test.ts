import { StudentDocument, UploadDocumentsResponse } from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fakeScanner, registerFileJobs } from "../../../src/modules/platform/index.ts";
import { TEST_JOB_RING, type Browser } from "../../support/http.ts";
import { dbAs } from "../../support/db.ts";
import {
  createStudentWorld,
  openSensitiveSession,
  type StudentWorld,
} from "../../support/students-fixtures.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";

// T090 (TC-12, FR-050 → FR-053, FR-051a): upload by type (quarantine + scan), list by level, download link ≤ 5 minutes
// with an audit event each time, content other than `clean` → 409 file_not_ready, soft delete with reason, refused while
// the document is the basis of a verified record. Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
function multipart(fields: Record<string, string>, files: { name: string; data: Buffer; type: string }[]) {
  const boundary = "----lanecboundary" + Math.random().toString(16).slice(2);
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields))
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  for (const f of files)
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${f.name}"\r\nContent-Type: ${f.type}\r\n\r\n`,
      ),
      f.data,
      Buffer.from("\r\n"),
    );
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    payload: Buffer.concat(parts),
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
  };
}
const upload = (b: Browser, sid: string, docType: string, n = 1) => {
  const m = multipart(
    { docType },
    Array.from({ length: n }, (_, i) => ({ name: `phieu-${i}.pdf`, data: PDF, type: "application/pdf" })),
  );
  return b.request({
    method: "POST",
    url: `/api/v1/students/${sid}/documents`,
    payload: m.payload,
    headers: m.headers,
  });
};

beforeAll(async () => {
  w = await us1World(admin, appDb, "TaiLieu");
  world = await createStudentWorld(admin, w.org, w.staff);
  // Same file jobs as the API process (scan queue); the fake scanner is allowed in test only.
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

describe("student documents (T090)", () => {
  let uploaded: string;

  it("upload: pending scan, quarantined, audit + timeline by sensitivity group; teacher cannot upload", async () => {
    const res = await upload(await w.as("managerA"), world.studentId, "administrative", 2);
    expect(res.statusCode, res.body).toBe(201);
    const body = UploadDocumentsResponse.parse(res.json());
    expect(body.items).toHaveLength(2);
    uploaded = body.items[0]!.id;
    const f = await admin
      .selectFrom("file_objects")
      .select(["scan_status", "quarantined", "purpose"])
      .where("id", "=", body.items[0]!.fileId)
      .executeTakeFirstOrThrow();
    expect(f).toEqual({ scan_status: "pending", quarantined: true, purpose: "student_document" });
    expect(await auditRows(admin, w.org.orgId, "student.document.uploaded", world.studentId)).toHaveLength(2);
    const ev = await admin
      .selectFrom("timeline_events")
      .select(["event_type", "sensitivity"])
      .where("ref_id", "=", uploaded)
      .executeTakeFirstOrThrow();
    expect(ev).toEqual({ event_type: "student.document.added", sensitivity: "S1" });
    expect((await upload(await w.as("teacherA"), world.studentId, "child_work")).statusCode).toBe(404);
  });

  it("wrong content / unknown type / more than 10 files are refused with a clear message", async () => {
    const m = await w.as("managerA");
    expect((await upload(m, world.studentId, "passport")).statusCode).toBe(400);
    expect((await upload(m, world.studentId, "administrative", 11)).statusCode).toBe(400);
    const exe = multipart({ docType: "administrative" }, [
      { name: "a.pdf", data: Buffer.from("MZ\x90\x00binary"), type: "application/pdf" },
    ]);
    const bad = await m.request({
      method: "POST",
      url: `/api/v1/students/${world.studentId}/documents`,
      payload: exe.payload,
      headers: exe.headers,
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.body).not.toContain("a.pdf");
  });

  it("list by level: manager sees S1 docs with scan status; S3 docs only with S3; teacher sees no S1/S3", async () => {
    const m = (await (await w.as("managerA")).get(`/api/v1/students/${world.studentId}/documents`)).json();
    const items = m.items.map((i: unknown) => StudentDocument.parse(i));
    expect(items.some((i: StudentDocument) => i.id === uploaded && i.scanStatus === "pending")).toBe(true);
    expect(items.some((i: StudentDocument) => i.docType === "external_assessment")).toBe(false);
    const sp = (
      await (await w.as("leadSpecialist")).get(`/api/v1/students/${world.studentId}/documents`)
    ).json();
    const s3 = sp.items.find((i: StudentDocument) => i.id === world.s3DocumentId);
    expect(s3).toMatchObject({ docType: "external_assessment", inUse: true });
    const t = (await (await w.as("teacherA")).get(`/api/v1/students/${world.studentId}/documents`)).json();
    expect(
      t.items.every((i: StudentDocument) => ["prior_education_record", "child_work"].includes(i.docType)),
    ).toBe(true);
  });

  it("download: pending → 409 file_not_ready; clean → 302 link to the blob, audited every time", async () => {
    const m = await w.as("managerA");
    const pending = await m.get(`/api/v1/student-documents/${uploaded}/download`);
    expect(pending.statusCode).toBe(409);
    expect(pending.json().code).toBe("file_not_ready");
    for (const status of ["failed", "infected"] as const) {
      await admin
        .updateTable("file_objects")
        .set({ scan_status: status })
        .where("id", "=", await fileOf(uploaded))
        .execute();
      expect((await m.get(`/api/v1/student-documents/${uploaded}/download`)).statusCode).toBe(409);
    }
    await admin
      .updateTable("file_objects")
      .set({ scan_status: "clean", quarantined: false })
      .where("id", "=", await fileOf(uploaded))
      .execute();
    const before = (await auditRows(admin, w.org.orgId, "student.document.downloaded", world.studentId))
      .length;
    for (let i = 0; i < 2; i++) {
      const ok = await m.get(`/api/v1/student-documents/${uploaded}/download`);
      expect(ok.statusCode, ok.body).toBe(302);
      expect(ok.headers.location).toMatch(/^\/api\/v1\/files\/blob\?t=/);
    }
    expect((await auditRows(admin, w.org.orgId, "student.document.downloaded", world.studentId)).length).toBe(
      before + 2,
    );
    // An S3 document is not downloadable by someone without S3 (404, not even 409).
    expect((await m.get(`/api/v1/student-documents/${world.s3DocumentId}/download`)).statusCode).toBe(404);
  });

  it("soft delete with reason; refused while the basis of a verified record (409 document_in_use)", async () => {
    const owner = await w.as("owner");
    const res = await owner.request({
      method: "DELETE",
      url: `/api/v1/student-documents/${uploaded}`,
      payload: { reason: "Tải nhầm" },
    });
    expect(res.statusCode, res.body).toBe(204);
    const row = await admin
      .selectFrom("student_documents")
      .select(["deleted_at", "delete_reason"])
      .where("id", "=", uploaded)
      .executeTakeFirstOrThrow();
    expect(row.deleted_at).not.toBeNull();
    expect(row.delete_reason).toBe("Tải nhầm");
    expect((await owner.get(`/api/v1/student-documents/${uploaded}/download`)).statusCode).toBe(404);
    // Owner with a reason session (S3) tries to delete the S3 basis document of the verified record.
    await openSensitiveSession(admin, w.org, w.org.ownerUserId, world.studentId, "owner");
    const inUse = await owner.request({
      method: "DELETE",
      url: `/api/v1/student-documents/${world.s3DocumentId}`,
      payload: { reason: "Thử xóa" },
    });
    expect(inUse.statusCode).toBe(409);
    expect(inUse.json().code).toBe("document_in_use");
    // Teacher / specialist cannot delete (matrix).
    const sp = await w.as("leadSpecialist");
    expect(
      (
        await sp.request({
          method: "DELETE",
          url: `/api/v1/student-documents/${world.s1DocumentId}`,
          payload: { reason: "x" },
        })
      ).statusCode,
    ).toBe(404);
  });
});

async function fileOf(docId: string): Promise<string> {
  const r = await admin
    .selectFrom("student_documents")
    .select("file_object_id")
    .where("id", "=", docId)
    .executeTakeFirstOrThrow();
  return r.file_object_id;
}
