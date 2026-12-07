import { AccessLogPage } from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import {
  createStudentWorld,
  openSensitiveSession,
  type StudentWorld,
} from "../../support/students-fixtures.ts";
import { us1World, type Us1World } from "../../support/us1.ts";

// T142 (US9, TC-14, FR-077): "Lịch sử truy cập" per child. Owner sees every event (also denied ones); a branch
// manager sees only events whose branch AT THE TIME of the event is theirs; no child content in the log.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;
let childName: string;

const log = async (role: "owner" | "managerA" | "managerB", query = "") => {
  const res = await (await w.as(role)).get(`/api/v1/students/${world.studentId}/access-log${query}`);
  return res;
};

beforeAll(async () => {
  w = await us1World(admin, appDb, "LichSuTruyCap");
  world = await createStudentWorld(admin, w.org, w.staff);
  childName = (
    await admin
      .selectFrom("students")
      .select("full_name")
      .where("id", "=", world.studentId)
      .executeTakeFirstOrThrow()
  ).full_name;
  // Independent test of US9: the specialist opens the S3 record, the owner downloads a file, a teacher who is not
  // assigned is refused.
  await openSensitiveSession(admin, w.org, w.staff.consultSpecialistUserId, world.studentId, "specialist");
  const lead = await w.as("leadSpecialist");
  expect((await lead.get(`/api/v1/external-assessments/${world.assessmentId}`)).statusCode).toBe(200);
  const owner = await w.as("owner");
  expect((await owner.get(`/api/v1/student-documents/${world.s1DocumentId}/download`)).statusCode).toBe(302);
  const free = await w.as("freeTeacher");
  expect((await free.get(`/api/v1/students/${world.studentId}`)).statusCode).toBe(404);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("per-child access log", () => {
  it("owner sees the S3 view, the file download and the denied attempt — without child content", async () => {
    const res = await log("owner");
    expect(res.statusCode, res.body).toBe(200);
    const page = AccessLogPage.parse(res.json());
    const actions = page.items.map((i) => `${i.action}:${i.outcome}`);
    expect(actions).toContain("student.s3.content_viewed:success");
    expect(actions).toContain("student.document.downloaded:success");
    expect(actions).toContain("access.denied:denied");
    const denied = page.items.find((i) => i.action === "access.denied")!;
    expect(denied.reason).toBe("student_level:S0");
    expect(denied.branchName).toContain("chi nhánh A"); // derived from the enrollment period at that date
    expect(res.body).not.toContain(childName);
    expect(res.body).not.toContain("GIẢ LẬP");
    expect(Object.keys(page.items[0]!)).not.toContain("before");
  });

  it("filters by action prefix and pages with a cursor", async () => {
    const res = await log("owner", "?action=student.s3&limit=1");
    expect(res.statusCode).toBe(200);
    const page = AccessLogPage.parse(res.json());
    expect(page.items).toHaveLength(1);
    expect(page.items[0]!.action.startsWith("student.s3")).toBe(true);
  });

  it("branch manager of the child's branch sees it; another branch manager and staff get 404", async () => {
    const a = await log("managerA");
    expect(a.statusCode).toBe(200);
    expect(AccessLogPage.parse(a.json()).items.some((i) => i.action === "access.denied")).toBe(true);
    expect((await log("managerB")).statusCode).toBe(404);
    const t = await (await w.as("teacherA")).get(`/api/v1/students/${world.studentId}/access-log`);
    expect(t.statusCode).toBe(404);
    const sp = await (await w.as("leadSpecialist")).get(`/api/v1/students/${world.studentId}/access-log`);
    expect(sp.statusCode).toBe(404);
  });

  it("after a transfer, each branch manager sees only the events of their branch at the time", async () => {
    const beforeIds = AccessLogPage.parse((await log("owner")).json()).items.map((i) => i.id);
    // Synthetic transfer A → B effective tomorrow (the enrollment covering today stays branch A).
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    await admin
      .updateTable("enrollments")
      .set({ ends_on: tomorrow })
      .where("student_id", "=", world.studentId)
      .execute();
    await admin
      .insertInto("enrollments")
      .values({
        id: crypto.randomUUID(),
        organization_id: w.org.orgId,
        student_id: world.studentId,
        branch_id: w.org.branchB,
        status: "active",
        starts_on: tomorrow,
        created_by: w.org.ownerUserId,
      })
      .execute();
    await admin
      .updateTable("students")
      .set({ current_branch_id: w.org.branchB })
      .where("id", "=", world.studentId)
      .execute();
    // A new event in branch B.
    expect((await (await w.as("owner")).get(`/api/v1/students/${world.studentId}`)).statusCode).toBe(200);
    expect((await log("managerA")).statusCode).toBe(404); // child no longer in their scope
    const b = AccessLogPage.parse((await log("managerB")).json());
    expect(b.items.length).toBeGreaterThanOrEqual(1);
    for (const i of b.items) {
      expect(beforeIds).not.toContain(i.id);
      expect(i.branchName).toContain("chi nhánh B");
    }
    const all = AccessLogPage.parse((await log("owner")).json());
    // + manager A's refused attempt above (audited, attributed to branch A where the child was on that date).
    expect(all.items.length).toBe(beforeIds.length + b.items.length + 1);
    expect(
      all.items.filter((i) => i.action === "access.denied" && i.branchName?.includes("chi nhánh A")),
    ).toHaveLength(3); // free teacher, manager B (earlier), manager A
  });
});
