import { sql } from "kysely";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../src/db/context.ts";
import { signIn } from "../support/auth.ts";
import { dbAs } from "../support/db.ts";
import { Browser } from "../support/http.ts";
import { assign, createStudentWorld, type StudentWorld } from "../support/students-fixtures.ts";
import { auditRows, us1World, type Us1World } from "../support/us1.ts";

// T177 (TC-29, FR-033a, FR-033b, SC-014; founder FQ-2): "a reason never creates permission". People without a grant
// for THAT child send a valid reason → 404 + access.denied, no session; a direct INSERT by app_user is refused by
// WITH CHECK; a session row planted by the owner connection gives no S3 to someone without the grant; ending the
// assignment while a session is open removes S3 at the next request. Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;
const REASON = { reasonCode: "complaint_or_safety", note: "Giải quyết sự việc giả lập" };

const sessions = (userId: string) =>
  admin.selectFrom("sensitive_access_sessions").select("id").where("user_id", "=", userId).execute();
const levelsOf = (
  userId: string,
  role: "teacher" | "specialist" | "admin_staff" | "branch_manager" | "parent",
) =>
  withDbContext(appDb, { organizationId: w.org.orgId, userId, activeRole: role }, async (trx) => {
    const r = await sql<{ l: string[] }>`select app_student_levels(${world.studentId}::uuid) as l`.execute(
      trx,
    );
    const c = await trx
      .selectFrom("external_assessment_contents")
      .select("assessment_id")
      .where("student_id", "=", world.studentId)
      .execute();
    return { levels: r.rows[0]!.l, contents: c.length };
  });

beforeAll(async () => {
  w = await us1World(admin, appDb, "LyDoKhongTaoQuyen");
  world = await createStudentWorld(admin, w.org, w.staff);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("FQ-2: a reason never creates permission (T177)", () => {
  it("assigned teacher, unassigned specialist, other branch manager, admin staff, parent → 404 + access.denied, no session", async () => {
    const people = [
      ["teacherA", w.org.teacherAUserId],
      ["freeSpecialist", w.staff.unassignedSpecialistUserId],
      ["managerB", w.staff.managerBUserId],
      ["adminStaff", w.staff.adminStaffUserId],
      ["parent", w.staff.parentUserId],
    ] as const;
    for (const [role, userId] of people) {
      const before = (await auditRows(admin, w.org.orgId, "access.denied", world.studentId)).length;
      const res = await (
        await w.as(role)
      ).post(`/api/v1/students/${world.studentId}/sensitive-access`, REASON);
      expect(res.statusCode, `${role}: ${res.body}`).toBe(404);
      expect((await auditRows(admin, w.org.orgId, "access.denied", world.studentId)).length, role).toBe(
        before + 1,
      );
      expect(await sessions(userId), role).toHaveLength(0);
    }
  });

  it("a specialist whose consulting assignment has ended is refused too", async () => {
    const consult = await signIn(admin, new Browser(w.env.app), w.env.clock, w.staff.consultSpecialistUserId);
    await admin
      .updateTable("student_assignments")
      .set({ ends_on: "2026-11-30", end_reason_code: "manual", ended_by: w.org.ownerUserId })
      .where("student_id", "=", world.studentId)
      .where("membership_id", "=", w.staff.consultSpecialistMembershipId)
      .execute();
    const res = await consult.post(`/api/v1/students/${world.studentId}/sensitive-access`, REASON);
    expect(res.statusCode).toBe(404);
    expect(await sessions(w.staff.consultSpecialistUserId)).toHaveLength(0);
    await assign(
      admin,
      w.org,
      world.studentId,
      w.staff.consultSpecialistMembershipId,
      "consulting_specialist",
    );
  });

  it("direct INSERT by app_user without the grant is refused by WITH CHECK", async () => {
    for (const [userId, role] of [
      [w.org.teacherAUserId, "teacher"],
      [w.staff.unassignedSpecialistUserId, "specialist"],
      [w.staff.managerBUserId, "branch_manager"],
    ] as const)
      await expect(
        withDbContext(appDb, { organizationId: w.org.orgId, userId, activeRole: role }, (trx) =>
          trx
            .insertInto("sensitive_access_sessions")
            .values({
              id: uuidv7(),
              organization_id: w.org.orgId,
              user_id: userId,
              student_id: world.studentId,
              active_role: role === "teacher" ? "specialist" : role,
              reason_code: "verify_record",
              note: "Chèn trực tiếp giả lập",
            })
            .execute(),
        ),
        role,
      ).rejects.toThrow(/row-level security|violates/);
  });

  it("a session row planted by the owner connection gives no S3 and 0 content rows to someone without the grant", async () => {
    for (const [userId, role] of [
      [w.staff.unassignedSpecialistUserId, "specialist"],
      [w.staff.managerBUserId, "branch_manager"],
    ] as const) {
      await admin
        .insertInto("sensitive_access_sessions")
        .values({
          id: uuidv7(),
          organization_id: w.org.orgId,
          user_id: userId,
          student_id: world.studentId,
          active_role: role,
          reason_code: "verify_record",
          note: "Phiên cài sẵn giả lập",
        })
        .execute();
      const r = await levelsOf(userId, role);
      expect(r.levels, role).not.toContain("S3");
      expect(r.contents, role).toBe(0);
    }
  });

  it("ending the assignment while a session is open removes S3 at the next request", async () => {
    const consult = await signIn(admin, new Browser(w.env.app), w.env.clock, w.staff.consultSpecialistUserId);
    const opened = await consult.post(`/api/v1/students/${world.studentId}/sensitive-access`, REASON);
    expect(opened.statusCode, opened.body).toBe(201);
    expect(
      (await consult.get(`/api/v1/external-assessments/${world.assessmentId}`)).json().content,
    ).toBeDefined();
    expect((await levelsOf(w.staff.consultSpecialistUserId, "specialist")).contents).toBe(1);
    await admin
      .updateTable("student_assignments")
      .set({ ends_on: "2026-11-30", end_reason_code: "manual", ended_by: w.org.ownerUserId })
      .where("student_id", "=", world.studentId)
      .where("membership_id", "=", w.staff.consultSpecialistMembershipId)
      .where("ends_on", "is", null)
      .execute();
    expect((await consult.get(`/api/v1/external-assessments/${world.assessmentId}`)).statusCode).toBe(404);
    const r = await levelsOf(w.staff.consultSpecialistUserId, "specialist");
    expect(r.levels).not.toContain("S3");
    expect(r.contents).toBe(0);
  });
});
