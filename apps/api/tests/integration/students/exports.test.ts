import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerBundleJobs } from "../../../src/modules/platform/index.ts";
import { registerStudentExporters } from "../../../src/modules/students/index.ts";
import { dbAs } from "../../support/db.ts";
import { createStudentWorld, insertStudent, type StudentWorld } from "../../support/students-fixtures.ts";
import { signIn } from "../../support/auth.ts";
import { Browser } from "../../support/http.ts";
import { us1World, type Us1World } from "../../support/us1.ts";

// T150 (US11, TC-13, FR-065): list exports — branch manager only their branch, re-authentication + MFA, 24 h,
// requester-only download, no S3, teacher has no export, formula injection neutralized; each exported child is in its
// access log.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;
let childB: string;
let formula: string;

async function exportCsv(b: Browser, exportKey: string): Promise<{ id: string; csv: string }> {
  const res = await b.post("/api/v1/exports", { exportKey, format: "csv" });
  expect(res.statusCode, res.body).toBe(201);
  const id = res.json().id as string;
  await w.env.drain();
  const st = await b.get(`/api/v1/exports/${id}`);
  expect(st.json().status, st.body).toBe("ready");
  const link = await b.get(`/api/v1/exports/${id}/download`);
  expect(link.statusCode, link.body).toBe(302);
  const blob = await b.get(link.headers.location as string);
  expect(blob.statusCode).toBe(200);
  return { id, csv: blob.rawPayload.toString("utf8") };
}

beforeAll(async () => {
  w = await us1World(admin, appDb, "XuatDS");
  registerBundleJobs({ storage: w.env.storage, now: () => w.env.clock.now() });
  registerStudentExporters({ storage: w.env.storage, now: () => w.env.clock.now() });
  world = await createStudentWorld(admin, w.org, w.staff);
  childB = await insertStudent(admin, w.org, { branchId: w.org.branchB, label: "Chi nhanh B" });
  formula = await insertStudent(admin, w.org, { label: "cong thuc" });
  await admin
    .updateTable("students")
    .set({ full_name: '=HYPERLINK("http://x.invalid","bam") (GIẢ LẬP)' })
    .where("id", "=", formula)
    .execute();
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const codeOf = async (id: string) =>
  (await admin.selectFrom("students").select("student_code").where("id", "=", id).executeTakeFirstOrThrow())
    .student_code;

describe("list exports (students.*)", () => {
  it("branch manager A gets only branch A children, with the GIẢ LẬP label and neutralized formulas", async () => {
    const m = await w.as("managerA");
    const { id, csv } = await exportCsv(m, "students.list");
    expect(csv).toContain(await codeOf(world.studentId));
    expect(csv).not.toContain(await codeOf(childB));
    expect(csv).toContain("GIẢ LẬP");
    expect(csv).toContain(`"'=HYPERLINK(`);
    expect(csv).not.toMatch(/(^|,)"?=HYPERLINK/m);
    // Each exported child gets an event in its own access log (US9).
    const ev = await admin
      .selectFrom("audit_events")
      .select(["target_id", "branch_id", "reason", "after"])
      .where("organization_id", "=", w.org.orgId)
      .where("action", "=", "export.requested")
      .where("target_type", "=", "student")
      .execute();
    expect(ev.map((e) => e.target_id)).toContain(world.studentId);
    expect(ev.map((e) => e.target_id)).not.toContain(childB);
    expect(ev.find((e) => e.target_id === world.studentId)).toMatchObject({
      branch_id: w.org.branchA,
      reason: "students.list",
      after: { exportId: id },
    });
  });

  it("owner exports the whole organization; every list key works; no S3 content appears", async () => {
    const o = await w.as("owner");
    const s3Text = (
      await admin
        .selectFrom("external_assessment_contents")
        .select("verbatim_result")
        .where("student_id", "=", world.studentId)
        .executeTakeFirstOrThrow()
    ).verbatim_result;
    const all: string[] = [];
    for (const key of [
      "students.list",
      "students.guardians",
      "students.enrollments",
      "students.assignments",
      "students.consents",
      "students.profile",
    ]) {
      const { csv } = await exportCsv(o, key);
      all.push(csv);
      expect(csv, key).not.toContain(s3Text);
    }
    expect(all[0]).toContain(await codeOf(childB));
    expect(all[1]).toContain("Người giám hộ");
    expect(all[4]).toContain("Hồ sơ giáo dục");
  });

  it("teachers, specialists and admin staff have no export (404); unknown keys are refused", async () => {
    for (const role of ["teacherA", "leadSpecialist", "adminStaff"] as const) {
      const res = await (
        await w.as(role)
      ).post("/api/v1/exports", { exportKey: "students.list", format: "csv" });
      expect(res.statusCode, role).toBe(404);
    }
    const bad = await (
      await w.as("owner")
    ).post("/api/v1/exports", { exportKey: "students.s3", format: "csv" });
    expect(bad.statusCode).toBe(400);
  });

  it("requires a recent re-authentication (403 reauth_required after 15 minutes)", async () => {
    const m = await w.as("managerA");
    w.env.clock.advance(16 * 60 * 1000);
    const res = await m.post("/api/v1/exports", { exportKey: "students.list", format: "xlsx" });
    expect(res.statusCode, res.body).toBe(403);
    expect(res.json().code).toBe("reauth_required");
  });
  it("only the requester downloads; the link expires after 24 hours", async () => {
    const fresh = () => signIn(admin, new Browser(w.env.app), w.env.clock, w.org.managerAUserId);
    const m = await fresh(); // new sign-in = recent authentication
    const { id } = await exportCsv(m, "students.enrollments");
    const o = await signIn(admin, new Browser(w.env.app), w.env.clock, w.org.ownerUserId);
    expect((await o.get(`/api/v1/exports/${id}/download`)).statusCode).toBe(404);
    w.env.clock.advance(24 * 3600 * 1000 + 1000);
    // FR-086a (002 T200): export expiry is written and checked with the DATABASE clock, so 24 h pass in database time.
    await admin
      .updateTable("data_exports")
      .set({ expires_at: sql<Date>`now() - interval '1 second'` })
      .where("id", "=", id)
      .execute();
    expect((await (await fresh()).get(`/api/v1/exports/${id}/download`)).statusCode).toBe(404);
  });
});
