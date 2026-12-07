import { StudentAccessResponse } from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { createStudentWorld, insertStudent, type StudentWorld } from "../../support/students-fixtures.ts";
import { us1World, type Us1World } from "../../support/us1.ts";

// T056 (FR-073, TC-18, R2-16): GET /me/student-access?since= returns IDs only — children reachable now with the active
// role, and children of the caller's OWN ended assignments / revoked parent links since `since` that are no longer
// reachable (migration 0029). Another person's ended assignment is never reported.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;
const SINCE = "2026-01-01T00:00:00Z";

const access = async (role: Parameters<Us1World["as"]>[0], since?: string) => {
  const res = await (await w.as(role)).get(`/api/v1/me/student-access${since ? `?since=${since}` : ""}`);
  expect(res.statusCode, res.body).toBe(200);
  return StudentAccessResponse.parse(res.json());
};

beforeAll(async () => {
  w = await us1World(admin, appDb, "QuyenTruyCap");
  world = await createStudentWorld(admin, w.org, w.staff);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("GET /me/student-access", () => {
  it("lists reachable children only (teacher: assigned; parent: verified link; owner: all)", async () => {
    const other = await insertStudent(admin, w.org);
    expect((await access("teacherA")).accessibleStudentIds).toEqual([world.studentId]);
    expect((await access("parent")).accessibleStudentIds).toEqual([world.studentId]);
    expect((await access("freeTeacher")).accessibleStudentIds).toEqual([]);
    expect((await access("owner")).accessibleStudentIds).toEqual(
      expect.arrayContaining([world.studentId, other]),
    );
    expect((await access("teacherA")).revokedSince).toEqual([]);
  });

  it("an ended assignment / revoked link → gone from the list and reported in revokedSince (IDs only)", async () => {
    await admin
      .updateTable("student_assignments")
      .set({ ends_on: new Date().toISOString().slice(0, 10), end_reason_code: "manual" })
      .where("student_id", "=", world.studentId)
      .where("membership_id", "=", w.staff.teacherAMembershipId)
      .execute();
    const t = await access("teacherA", SINCE);
    expect(t).toEqual({ accessibleStudentIds: [], revokedSince: [world.studentId] });
    // `since` after the end → not reported; another teacher's view is unaffected.
    expect((await access("teacherA", "2099-01-01T00:00:00Z")).revokedSince).toEqual([]);
    expect((await access("freeTeacher", SINCE)).revokedSince).toEqual([]);

    await admin
      .updateTable("guardian_account_links")
      .set({ status: "revoked", revoked_at: new Date(), revoke_reason_code: "manual" })
      .where("id", "=", world.linkId)
      .execute();
    expect(await access("parent", SINCE)).toEqual({
      accessibleStudentIds: [],
      revokedSince: [world.studentId],
    });
  });

  it("a still-reachable child is not reported as revoked; bad `since` → 400", async () => {
    // The owner keeps access whatever happened to assignments.
    expect((await access("owner", SINCE)).revokedSince).toEqual([]);
    const bad = await (await w.as("owner")).get("/api/v1/me/student-access?since=hom-qua");
    expect(bad.statusCode).toBe(400);
  });
});
