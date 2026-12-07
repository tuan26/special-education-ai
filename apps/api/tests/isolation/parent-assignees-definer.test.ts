import { sql } from "kysely";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type DbContext, withDbContext } from "../../src/db/context.ts";
import { getMyChildren } from "../../src/modules/students/index.ts";
import { fixedClock } from "../../src/shared/clock.ts";
import { dbAs } from "../support/db.ts";
import { createOrg, type OrgFixture } from "../support/fixtures.ts";
import {
  assign,
  createStaff,
  createStudentWorld,
  insertStudent,
  type StaffFixture,
  type StudentWorld,
} from "../support/students-fixtures.ts";

// T118 (US6, FR-029, migration 0027): `students_parent_child_assignees` gives a parent ONLY the display name + care
// role of the current effective assignees of a child reached by a VERIFIED link of a verified, active relationship.
// Pending / revoked links, a child without a link, a child of another organization, another acting role, the job
// role (no grant), ended / future / deactivated assignments → nothing. No other column is returned.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
const jobDb = dbAs("app_job");
let org: OrgFixture;
let other: OrgFixture;
let staff: StaffFixture;
let world: StudentWorld;

type Row = { display_name: string; care_role: string };
const call = (
  db: typeof appDb,
  ctx: DbContext,
  sid: string,
): Promise<Row[]> =>
  withDbContext(db, ctx, async (trx) => {
    const r = await sql<Row>`select * from students_parent_child_assignees(${sid}::uuid)`.execute(trx);
    return r.rows;
  });
const asParent = (sid: string, orgId = org.orgId) =>
  call(appDb, { organizationId: orgId, userId: staff.parentUserId, activeRole: "parent" }, sid);
const nameOf = async (userId: string) =>
  (await admin.selectFrom("users").select("display_name").where("id", "=", userId).executeTakeFirstOrThrow())
    .display_name;

/** A child of `org` (branch A) with a relationship and a parent link of the given status for the fixture parent. */
async function childWithLink(linkStatus: "pending" | "revoked" | "verified") {
  const sid = await insertStudent(admin, org);
  await assign(admin, org, sid, staff.leadSpecialistMembershipId, "lead_specialist");
  const gid = uuidv7();
  await admin
    .insertInto("guardians")
    .values({
      id: gid,
      organization_id: org.orgId,
      full_name: "Phụ huynh (GIẢ LẬP)",
      name_search: "phu huynh (gia lap)",
      phone_e164: `+849${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
      created_by: org.ownerUserId,
    })
    .execute();
  const rid = uuidv7();
  await admin
    .insertInto("guardian_relationships")
    .values({
      id: rid,
      organization_id: org.orgId,
      student_id: sid,
      guardian_id: gid,
      relation_type: "father",
      has_consent_authority: true,
      verification_status: "verified",
      verified_by: org.ownerUserId,
      verified_at: new Date(),
      verification_method: "V1_IN_PERSON_ORIGINALS",
      recorded_by: org.ownerUserId,
    })
    .execute();
  const verified = linkStatus !== "pending";
  await admin
    .insertInto("guardian_account_links")
    .values({
      id: uuidv7(),
      organization_id: org.orgId,
      relationship_id: rid,
      membership_id: staff.parentMembershipId,
      status: verified ? "verified" : "pending",
      verified_by: verified ? org.ownerUserId : null,
      verified_at: verified ? new Date() : null,
      created_by: org.ownerUserId,
    })
    .execute();
  if (linkStatus === "revoked")
    await admin
      .updateTable("guardian_account_links")
      .set({ status: "revoked", revoked_at: new Date(), revoke_reason_code: "manual" })
      .where("relationship_id", "=", rid)
      .execute();
  return sid;
}

beforeAll(async () => {
  org = await createOrg(admin, "NguoiPhuTrach");
  other = await createOrg(admin, "NguoiPhuTrachKhac");
  staff = await createStaff(admin, org, "NguoiPhuTrach");
  world = await createStudentWorld(admin, org, staff); // verified link for staff.parentMembershipId
});
afterAll(async () => Promise.all([admin.destroy(), appDb.destroy(), jobDb.destroy()]));

describe("students_parent_child_assignees (definer, P0 only)", () => {
  it("verified link → exactly display name + care role of the current assignees, nothing else", async () => {
    const rows = await asParent(world.studentId);
    expect(rows.every((r) => Object.keys(r).sort().join(",") === "care_role,display_name")).toBe(true);
    expect(rows).toEqual(
      expect.arrayContaining([
        { display_name: await nameOf(staff.leadSpecialistUserId), care_role: "lead_specialist" },
        { display_name: await nameOf(staff.consultSpecialistUserId), care_role: "consulting_specialist" },
        { display_name: await nameOf(org.teacherAUserId), care_role: "lead_teacher" },
      ]),
    );
    expect(rows).toHaveLength(3);
  });

  it("GET /me/children (service) lists the people in charge through the function", async () => {
    const page = await getMyChildren(
      { db: appDb, clock: fixedClock(new Date("2026-12-07T02:00:00Z")) },
      {
        userId: staff.parentUserId,
        organizationId: org.orgId,
        activeRole: "parent",
        scopes: [{ kind: "branch", branchId: org.branchA }],
        requestId: "assignees-iso",
        mfaVerified: false,
        lastAuthAt: new Date(),
      },
    );
    const child = page.items.find((c) => c.studentId === world.studentId);
    expect(child?.assignees).toEqual(
      expect.arrayContaining([
        { displayName: await nameOf(staff.leadSpecialistUserId), careRole: "lead_specialist" },
        { displayName: await nameOf(org.teacherAUserId), careRole: "lead_teacher" },
      ]),
    );
    expect(child?.assignees).toHaveLength(3);
  });

  it("ended, future and deactivated-membership assignments are not listed", async () => {
    const sid = await childWithLink("verified");
    const ended = await assign(admin, org, sid, staff.consultSpecialistMembershipId, "consulting_specialist");
    await admin
      .updateTable("student_assignments")
      .set({ ends_on: "2026-01-01", end_reason_code: "manual" })
      .where("id", "=", ended)
      .execute();
    const future = await assign(admin, org, sid, staff.teacherAMembershipId, "lead_teacher");
    await admin
      .updateTable("student_assignments")
      .set({ starts_on: "2099-01-01" })
      .where("id", "=", future)
      .execute();
    expect((await asParent(sid)).map((r) => r.care_role)).toEqual(["lead_specialist"]);
  });

  it("pending or revoked link, child without a link, child of another organization → nothing", async () => {
    expect(await asParent(await childWithLink("pending"))).toEqual([]);
    expect(await asParent(await childWithLink("revoked"))).toEqual([]);
    const unlinked = await insertStudent(admin, org);
    await assign(admin, org, unlinked, staff.leadSpecialistMembershipId, "lead_specialist");
    expect(await asParent(unlinked)).toEqual([]);
    const foreign = await insertStudent(admin, other);
    await assign(admin, other, foreign, await membershipOfTeacher(other), "lead_teacher");
    expect(await asParent(foreign)).toEqual([]);
    // Forged context: the parent's own user in the other organization (no membership there) → nothing.
    expect(await asParent(foreign, other.orgId)).toEqual([]);
  });

  it("withdrawn child or restricted relationship → nothing", async () => {
    const sid = await childWithLink("verified");
    expect(await asParent(sid)).toHaveLength(1);
    await admin
      .updateTable("students")
      .set({ enrollment_status: "withdrawn" })
      .where("id", "=", sid)
      .execute();
    expect(await asParent(sid)).toEqual([]);
  });

  it("other acting roles and the job role get nothing (staff use the S0 path)", async () => {
    for (const ctx of [
      { organizationId: org.orgId, userId: org.ownerUserId, activeRole: "owner" },
      { organizationId: org.orgId, userId: staff.leadSpecialistUserId, activeRole: "specialist" },
      { organizationId: org.orgId, userId: staff.parentUserId, activeRole: "teacher" },
    ] satisfies DbContext[])
      expect(await call(appDb, ctx, world.studentId), ctx.activeRole).toEqual([]);
    // The job role has no EXECUTE grant at all.
    await expect(
      call(
        jobDb,
        { organizationId: org.orgId, userId: staff.parentUserId, activeRole: "parent" },
        world.studentId,
      ),
    ).rejects.toThrow(/permission denied/);
  });
});

async function membershipOfTeacher(o: OrgFixture) {
  return (
    await admin
      .selectFrom("memberships")
      .select("id")
      .where("organization_id", "=", o.orgId)
      .where("user_id", "=", o.teacherAUserId)
      .executeTakeFirstOrThrow()
  ).id;
}
