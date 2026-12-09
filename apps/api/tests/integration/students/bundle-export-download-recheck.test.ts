import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerBundleJobs } from "../../../src/modules/platform/index.ts";
import { registerStudentExporters } from "../../../src/modules/students/index.ts";
import { insertConsent } from "../../support/consent-fixtures.ts";
import { dbAs } from "../../support/db.ts";
import type { Browser } from "../../support/http.ts";
import { createStudentWorld, insertStudent } from "../../support/students-fixtures.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";

// T155 (US11, FR-066; founder rule "kiểm quyền lúc tạo VÀ lúc tải"): the export row of a single-child bundle names the
// child (migration 0028) and the levels it was built with; at download (link issue AND file read) the requester's
// CURRENT level for THAT child is re-checked. Child moved out of the manager's branch, consent withdrawn (levels the
// bundle holds no longer granted), missing child reference → refused, audited, no file. Since T193 (FR-065a, D-39)
// the refusal is 409 export_scope_changed ("Quyền đã thay đổi — hãy tạo lại bản xuất") audited `export.scope_changed`.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;

async function requestBundle(b: Browser, studentId: string) {
  const res = await b.post(`/api/v1/students/${studentId}/full-export`, {
    reasonCode: "guardian_access_request",
  });
  expect(res.statusCode, res.body).toBe(201);
  await w.env.drain();
  const id = res.json().id as string;
  const row = await admin
    .selectFrom("data_exports")
    .select(["status", "student_id", "student_levels"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  expect(row.status).toBe("ready");
  return { id, row };
}
const deniedAudits = async (exportId: string) =>
  (await auditRows(admin, w.org.orgId, "export.scope_changed", exportId)).filter(
    (r) => r.target_type === "export",
  );

beforeAll(async () => {
  w = await us1World(admin, appDb, "TaiLaiKiemQuyen");
  registerBundleJobs({ storage: w.env.storage, now: () => w.env.clock.now() });
  registerStudentExporters({ storage: w.env.storage, now: () => w.env.clock.now() });
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("full bundle download re-checks access to that child", () => {
  it("records the child and the built-with levels; list exports keep NULL", async () => {
    const sid = await insertStudent(admin, w.org);
    const m = await w.as("managerA");
    const { row } = await requestBundle(m, sid);
    expect(row.student_id).toBe(sid);
    expect(row.student_levels).toEqual(["S1", "S2", "S2F", "S3M"]);
    const link = await m.get(`/api/v1/exports/${(await requestBundle(m, sid)).id}/download`);
    expect(link.statusCode, link.body).toBe(302);
    expect((await m.get(link.headers.location as string)).statusCode).toBe(200);

    const list = await m.post("/api/v1/exports", { exportKey: "students.list", format: "csv" });
    expect(list.statusCode, list.body).toBe(201);
    const listRow = await admin
      .selectFrom("data_exports")
      .select(["student_id", "student_levels"])
      .where("id", "=", list.json().id)
      .executeTakeFirstOrThrow();
    expect(listRow).toEqual({ student_id: null, student_levels: null });
  });

  it("child moved to another branch → the branch manager can no longer get a link nor read an issued link", async () => {
    const sid = await insertStudent(admin, w.org);
    const m = await w.as("managerA");
    const first = await requestBundle(m, sid);
    const second = await requestBundle(m, sid);
    const issued = await m.get(`/api/v1/exports/${second.id}/download`);
    expect(issued.statusCode).toBe(302);
    await admin
      .updateTable("students")
      .set({ current_branch_id: w.org.branchB })
      .where("id", "=", sid)
      .execute();

    const link = await m.get(`/api/v1/exports/${first.id}/download`);
    expect(link.statusCode).toBe(409);
    expect(link.json().code).toBe("export_scope_changed");
    expect(await deniedAudits(first.id)).toHaveLength(1);
    const blob = await m.get(issued.headers.location as string);
    expect(blob.statusCode).toBe(409);
    expect(blob.body).not.toContain("PK");
    expect(await deniedAudits(second.id)).toHaveLength(1);
    expect(await auditRows(admin, w.org.orgId, "export.downloaded", first.id)).toHaveLength(0);
    // The owner (org-wide) is unaffected by the move.
    const o = await w.as("owner");
    const own = await requestBundle(o, sid);
    expect((await o.get(`/api/v1/exports/${own.id}/download`)).statusCode).toBe(302);
  });

  it("consent withdrawn after creation → manager refused (S2 / S3M no longer granted); owner keeps access", async () => {
    const world = await createStudentWorld(admin, w.org, w.staff);
    const m = await w.as("managerA");
    const o = await w.as("owner");
    const mExport = await requestBundle(m, world.studentId);
    const oExport = await requestBundle(o, world.studentId);
    await insertConsent(
      admin,
      w.org.orgId,
      world.studentId,
      world.relationshipId,
      world.formVersionId,
      w.org.ownerUserId,
      { M1_EDUCATION_RECORD: "withdrawn" },
    );
    expect((await m.get(`/api/v1/exports/${mExport.id}/download`)).statusCode).toBe(409);
    expect(await deniedAudits(mExport.id)).toHaveLength(1);
    // FR-018c: the owner keeps S2 after a withdrawal.
    expect((await o.get(`/api/v1/exports/${oExport.id}/download`)).statusCode).toBe(302);
    // A bundle requested AFTER the withdrawal is built without S2 and stays downloadable for the manager.
    const after = await requestBundle(m, world.studentId);
    expect(after.row.student_levels).toEqual(["S1", "S3M"]);
    expect((await m.get(`/api/v1/exports/${after.id}/download`)).statusCode).toBe(302);
    // M2 withdrawn too → S3M lost → refused.
    await insertConsent(
      admin,
      w.org.orgId,
      world.studentId,
      world.relationshipId,
      world.formVersionId,
      w.org.ownerUserId,
      { M2_HEALTH_RECORD: "withdrawn" },
    );
    expect((await m.get(`/api/v1/exports/${after.id}/download`)).statusCode).toBe(409);
  });

  it("a single-child bundle without a child reference is refused (fail closed)", async () => {
    const sid = await insertStudent(admin, w.org);
    const o = await w.as("owner");
    const e = await requestBundle(o, sid);
    await admin.updateTable("data_exports").set({ student_id: null }).where("id", "=", e.id).execute();
    expect((await o.get(`/api/v1/exports/${e.id}/download`)).statusCode).toBe(409);
    expect(await deniedAudits(e.id)).toHaveLength(1);
  });
});
