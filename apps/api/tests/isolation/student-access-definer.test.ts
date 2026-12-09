import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type DbContext, withDbContext } from "../../src/db/context.ts";
import { dbAs } from "../support/db.ts";
import { createOrg, type OrgFixture } from "../support/fixtures.ts";
import {
  createStaff,
  createStudentWorld,
  type StaffFixture,
  type StudentWorld,
} from "../support/students-fixtures.ts";

// T056 (FR-073, migration 0029): `students_my_access_revoked_since` returns child IDs of the CALLER's own ended
// assignments only, in the current organization, when no longer reachable. Another organization's context, another
// person's assignments, the job role (no grant) → nothing.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
const jobDb = dbAs("app_job");
let org: OrgFixture;
let other: OrgFixture;
let staff: StaffFixture;
let world: StudentWorld;

const revoked = (db: typeof appDb, ctx: DbContext) =>
  withDbContext(db, ctx, async (trx) =>
    (
      await sql<{
        student_id: string;
      }>`select student_id from students_my_access_revoked_since('2026-01-01T00:00:00Z')`.execute(trx)
    ).rows.map((r) => r.student_id),
  );

beforeAll(async () => {
  org = await createOrg(admin, "ThuHoiQuyen");
  other = await createOrg(admin, "ThuHoiQuyenKhac");
  staff = await createStaff(admin, org, "ThuHoiQuyen");
  world = await createStudentWorld(admin, org, staff);
  await admin
    .updateTable("student_assignments")
    .set({ ends_on: new Date().toISOString().slice(0, 10), end_reason_code: "manual" })
    .where("student_id", "=", world.studentId)
    .where("membership_id", "=", staff.teacherAMembershipId)
    .execute();
});
afterAll(async () => Promise.all([admin.destroy(), appDb.destroy(), jobDb.destroy()]));

describe("students_my_access_revoked_since (definer, own rows only)", () => {
  it("own ended assignment → the child ID; nothing else is returned", async () => {
    expect(
      await revoked(appDb, { organizationId: org.orgId, userId: org.teacherAUserId, activeRole: "teacher" }),
    ).toEqual([world.studentId]);
  });

  it("another person, another organization's context, the job role → nothing", async () => {
    expect(
      await revoked(appDb, {
        organizationId: org.orgId,
        userId: staff.unassignedTeacherUserId,
        activeRole: "teacher",
      }),
    ).toEqual([]);
    expect(
      await revoked(appDb, { organizationId: org.orgId, userId: org.ownerUserId, activeRole: "owner" }),
    ).toEqual([]);
    expect(
      await revoked(appDb, {
        organizationId: other.orgId,
        userId: org.teacherAUserId,
        activeRole: "teacher",
      }),
    ).toEqual([]);
    await expect(
      revoked(jobDb, { organizationId: org.orgId, userId: org.teacherAUserId, activeRole: "teacher" }),
    ).rejects.toThrow(/permission denied/);
  });
});
