import { uuidv7 } from "uuidv7";
import yauzl from "yauzl";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerBundleJobs } from "../../../src/modules/platform/index.ts";
import { registerStudentExporters } from "../../../src/modules/students/index.ts";
import { dbAs } from "../../support/db.ts";
import type { Browser } from "../../support/http.ts";
import { createStudentWorld, type StudentWorld } from "../../support/students-fixtures.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";

// T152 (US11, FR-066, TC-13): full bundle of one child — JSON + CSV + PDF + clean original files; S3 only with an open
// sensitive-access session whose reason is `full_export` (reason 5); reason required; audited; no child data in logs.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;
let s3Text: string;

function unzip(buf: Buffer): Promise<Record<string, Buffer>> {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(buf, { lazyEntries: true }, (err, zip) => {
      if (err || !zip) return reject(err);
      const out: Record<string, Buffer> = {};
      zip.on("entry", (e: yauzl.Entry) => {
        zip.openReadStream(e, (e2, s) => {
          if (e2 || !s) return reject(e2);
          const parts: Buffer[] = [];
          s.on("data", (d: Buffer) => parts.push(d));
          s.on("end", () => {
            out[e.fileName] = Buffer.concat(parts);
            zip.readEntry();
          });
        });
      });
      zip.on("end", () => resolve(out));
      zip.readEntry();
    });
  });
}

async function bundle(b: Browser, body: Record<string, unknown>) {
  const res = await b.post(`/api/v1/students/${world.studentId}/full-export`, body);
  expect(res.statusCode, res.body).toBe(201);
  await w.env.drain();
  const id = res.json().id as string;
  const link = await b.get(`/api/v1/exports/${id}/download`);
  expect(link.statusCode, link.body).toBe(302);
  const blob = await b.get(link.headers.location as string);
  expect(blob.statusCode).toBe(200);
  return { created: res.json() as { includesS3: boolean }, entries: await unzip(blob.rawPayload) };
}

async function fullExportSession(userId: string, role: "owner" | "branch_manager", reason: string) {
  await admin
    .updateTable("sensitive_access_sessions")
    .set({ ended_at: new Date(), end_reason: "switched_student" })
    .where("user_id", "=", userId)
    .where("ended_at", "is", null)
    .execute();
  const started = new Date();
  await admin
    .insertInto("sensitive_access_sessions")
    .values({
      id: uuidv7(),
      organization_id: w.org.orgId,
      user_id: userId,
      student_id: world.studentId,
      active_role: role,
      reason_code: reason,
      note: "Xuất trọn bộ theo yêu cầu giả lập",
      started_at: started,
      expires_at: new Date(started.getTime() + 30 * 60_000),
    })
    .execute();
}

beforeAll(async () => {
  w = await us1World(admin, appDb, "XuatTronBo");
  registerBundleJobs({ storage: w.env.storage, now: () => w.env.clock.now() });
  registerStudentExporters({ storage: w.env.storage, now: () => w.env.clock.now() });
  world = await createStudentWorld(admin, w.org, w.staff);
  for (const fid of [world.fileS1Id, world.fileS3Id]) {
    const f = await admin
      .selectFrom("file_objects")
      .select("storage_key")
      .where("id", "=", fid)
      .executeTakeFirstOrThrow();
    await w.env.storage.put(f.storage_key, Buffer.from(`%PDF-1.4 tệp gốc giả lập ${fid}`));
  }
  s3Text = (
    await admin
      .selectFrom("external_assessment_contents")
      .select("verbatim_result")
      .where("student_id", "=", world.studentId)
      .executeTakeFirstOrThrow()
  ).verbatim_result;
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("full bundle of one child", () => {
  it("without a full_export session: JSON + CSV + PDF + clean S1 file, no S3", async () => {
    const o = await w.as("owner");
    const { created, entries } = await bundle(o, { reasonCode: "guardian_access_request" });
    expect(created.includesS3).toBe(false);
    const names = Object.keys(entries);
    expect(names).toEqual(
      expect.arrayContaining([
        "student.json",
        "tom-tat.pdf",
        "bang/nguoi-giam-ho.csv",
        "bang/theo-hoc.csv",
        "bang/phan-cong.csv",
        "bang/dong-y.csv",
        "bang/ho-so-phat-trien.csv",
        "bang/ho-so-kham.csv",
      ]),
    );
    expect(entries["tom-tat.pdf"]!.subarray(0, 5).toString()).toBe("%PDF-");
    expect(names.filter((n) => n.startsWith("tep-goc/"))).toEqual([`tep-goc/${world.s1DocumentId}.pdf`]);
    const json = JSON.parse(entries["student.json"]!.toString("utf8"));
    expect(json.label).toBe("GIẢ LẬP");
    expect(json.includesS3).toBe(false);
    const all = Object.values(entries)
      .map((b) => b.toString("utf8"))
      .join("\n");
    expect(all).not.toContain(s3Text);
    const audit = await auditRows(admin, w.org.orgId, "export.student_bundle_requested", world.studentId);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ reason: "guardian_access_request", branch_id: w.org.branchA });
  });

  it("a session opened for another reason does not add S3; reason full_export does", async () => {
    const o = await w.as("owner");
    await fullExportSession(w.org.ownerUserId, "owner", "verify_record");
    const other = await bundle(o, { reasonCode: "school_transfer" });
    expect(other.created.includesS3).toBe(false);
    expect(
      Object.values(other.entries)
        .map((b) => b.toString("utf8"))
        .join("\n"),
    ).not.toContain(s3Text);

    await fullExportSession(w.org.ownerUserId, "owner", "full_export");
    const full = await bundle(o, { reasonCode: "school_transfer" });
    expect(full.created.includesS3).toBe(true);
    expect(full.entries["student.json"]!.toString("utf8")).toContain(s3Text);
    expect(Object.keys(full.entries)).toContain(`tep-goc/${world.s3DocumentId}.pdf`);
  });

  it("a non-clean file is never included", async () => {
    await admin
      .updateTable("file_objects")
      .set({ scan_status: "pending" })
      .where("id", "=", world.fileS1Id)
      .execute();
    const { entries } = await bundle(await w.as("owner"), { reasonCode: "other_legal_basis" });
    expect(Object.keys(entries)).not.toContain(`tep-goc/${world.s1DocumentId}.pdf`);
    const json = JSON.parse(entries["student.json"]!.toString("utf8"));
    expect(json.files).toContainEqual({ documentId: world.s1DocumentId, path: null });
    await admin
      .updateTable("file_objects")
      .set({ scan_status: "clean" })
      .where("id", "=", world.fileS1Id)
      .execute();
  });

  it("reason is required; teacher, specialist, other branch manager → 404; stale auth → 403", async () => {
    const o = await w.as("owner");
    expect((await o.post(`/api/v1/students/${world.studentId}/full-export`, {})).statusCode).toBe(400);
    for (const role of ["teacherA", "leadSpecialist", "managerB", "adminStaff"] as const) {
      const res = await (
        await w.as(role)
      ).post(`/api/v1/students/${world.studentId}/full-export`, {
        reasonCode: "guardian_access_request",
      });
      expect(res.statusCode, role).toBe(404);
    }
    w.env.clock.advance(16 * 60 * 1000);
    const stale = await o.post(`/api/v1/students/${world.studentId}/full-export`, {
      reasonCode: "guardian_access_request",
    });
    expect(stale.statusCode).toBe(403);
    expect(stale.json().code).toBe("reauth_required");
  });

  it("export audit events carry no child content", async () => {
    const name = (
      await admin
        .selectFrom("students")
        .select("full_name")
        .where("id", "=", world.studentId)
        .executeTakeFirstOrThrow()
    ).full_name;
    const rows = await admin
      .selectFrom("audit_events")
      .select(["action", "reason", "before", "after"])
      .where("organization_id", "=", w.org.orgId)
      .where("action", "like", "export.%")
      .execute();
    expect(rows.length).toBeGreaterThanOrEqual(4);
    const text = JSON.stringify(rows);
    expect(text).not.toContain(name);
    expect(text).not.toContain(s3Text);
  });
});
