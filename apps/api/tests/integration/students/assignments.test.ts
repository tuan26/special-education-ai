import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, createUser } from "../../support/fixtures.ts";
import { dbAs } from "../../support/db.ts";
import {
  insertConsent,
  insertFormVersion,
  insertGuardianRelationship,
} from "../../support/consent-fixtures.ts";
import { insertStudent } from "../../support/students-fixtures.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";

// T058 (FR-021 → FR-024, US2-5, US2-6): assignment is the source of per-child access. A member without the
// matching role in the child's branch → 422 role_required; one effective lead per kind (409 lead_exists);
// specialist care roles need consent M1; history is never deleted; "no assignee" work list.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let child: string;
let childNoConsent: string;

beforeAll(async () => {
  w = await us1World(admin, appDb, "PhanCong");
  child = await insertStudent(admin, w.org, { label: "Phân Công", status: "active" });
  childNoConsent = await insertStudent(admin, w.org, { label: "Chưa M1", status: "active" });
  const rid = await insertGuardianRelationship(admin, w.org.orgId, child, w.org.ownerUserId);
  const fv = await insertFormVersion(admin, w.org.orgId, w.org.ownerUserId);
  await insertConsent(admin, w.org.orgId, child, rid, fv, w.org.ownerUserId, {
    M1_EDUCATION_RECORD: "granted",
  });
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const add = async (
  studentId: string,
  membershipId: string,
  careRole: string,
  role: Parameters<Us1World["as"]>[0] = "managerA",
) =>
  (await w.as(role)).post(`/api/v1/students/${studentId}/assignments`, {
    membershipId,
    careRole,
    startsOn: "2026-12-01",
  });

describe("assignments", () => {
  it("teacher assigned as lead_teacher: 201, audit + timeline; the teacher now sees the child", async () => {
    const t = await w.as("teacherA");
    expect((await t.get(`/api/v1/students/${child}`)).statusCode).toBe(404);
    const res = await add(child, w.staff.teacherAMembershipId, "lead_teacher");
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json()).toMatchObject({
      membershipId: w.staff.teacherAMembershipId,
      careRole: "lead_teacher",
    });
    expect((await t.get(`/api/v1/students/${child}`)).statusCode).toBe(200);
    expect(await auditRows(admin, w.org.orgId, "student.assignment.started", child)).toHaveLength(1);
    const tl = await admin
      .selectFrom("timeline_events")
      .select("event_type")
      .where("student_id", "=", child)
      .where("event_type", "=", "student.assignment.started")
      .execute();
    expect(tl).toHaveLength(1);
  });

  it("a second lead_teacher → 409 lead_exists", async () => {
    const other = await createUser(admin, "PhanCong-gv2");
    const m = await addMember(admin, w.org.orgId, other, [{ role: "teacher", branchId: w.org.branchA }]);
    const res = await add(child, m, "lead_teacher");
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe("lead_exists");
  });

  it("member without the teacher/specialist role in the child's branch → 422 role_required", async () => {
    const hcMember = (
      await admin
        .selectFrom("memberships")
        .select("id")
        .where("user_id", "=", w.staff.adminStaffUserId)
        .executeTakeFirstOrThrow()
    ).id;
    const r1 = await add(child, hcMember, "teacher");
    expect(r1.statusCode).toBe(422);
    expect(r1.json().code).toBe("role_required");
    // teacher role in branch B only does not cover a child of branch A
    const u = await createUser(admin, "PhanCong-gvB");
    const mB = await addMember(admin, w.org.orgId, u, [{ role: "teacher", branchId: w.org.branchB }]);
    expect((await add(child, mB, "teacher")).statusCode).toBe(422);
    // a teacher cannot hold a specialist care role
    expect((await add(child, w.staff.teacherAMembershipId, "consulting_specialist")).statusCode).toBe(422);
  });

  it("specialist care role needs consent M1 (409 consent_required); granted → 201", async () => {
    const r = await add(childNoConsent, w.staff.leadSpecialistMembershipId, "lead_specialist");
    expect(r.statusCode, r.body).toBe(409);
    expect(r.json().code).toBe("consent_required");
    const ok = await add(child, w.staff.leadSpecialistMembershipId, "lead_specialist");
    expect(ok.statusCode, ok.body).toBe(201);
  });

  it("only owner / branch manager manage assignments (admin staff → 404); manager of another branch → 404", async () => {
    expect((await add(child, w.staff.teacherAMembershipId, "teacher", "adminStaff")).statusCode).toBe(404);
    expect((await add(child, w.staff.teacherAMembershipId, "teacher", "managerB")).statusCode).toBe(404);
  });

  it("end an assignment: history kept, access lost on the next request, audit", async () => {
    const m = await w.as("managerA");
    const list = await m.get(`/api/v1/students/${child}/assignments`);
    expect(list.statusCode).toBe(200);
    const a = list.json().find((x: { careRole: string }) => x.careRole === "lead_teacher");
    const end = await m.post(`/api/v1/student-assignments/${a.id}/end`, {
      endsOn: "2026-12-05",
      reasonCode: "manual",
    });
    expect(end.statusCode, end.body).toBe(200);
    const t = await w.as("teacherA");
    expect((await t.get(`/api/v1/students/${child}`)).statusCode).toBe(404);
    const all = await m.get(`/api/v1/students/${child}/assignments?includeEnded=true`);
    const ended = all.json().find((x: { id: string }) => x.id === a.id);
    expect(ended.endsOn).toBe("2026-12-05");
    expect(await auditRows(admin, w.org.orgId, "student.assignment.ended", child)).toHaveLength(1);
    // the current list hides ended assignments by default
    expect(
      (await m.get(`/api/v1/students/${child}/assignments`))
        .json()
        .some((x: { id: string }) => x.id === a.id),
    ).toBe(false);
  });

  it("assignable members: people of the child's branch with the matching role, with their active load", async () => {
    const m = await w.as("managerA");
    const res = await m.get(`/api/v1/students/${child}/assignable-members?careRole=teacher`);
    expect(res.statusCode, res.body).toBe(200);
    const ids = res.json().map((x: { membershipId: string }) => x.membershipId);
    expect(ids).toContain(w.staff.teacherAMembershipId);
    expect(res.json().every((x: { role: string }) => x.role === "teacher")).toBe(true);
    const sp = await m.get(`/api/v1/students/${child}/assignable-members?careRole=consulting_specialist`);
    expect(sp.json().map((x: { membershipId: string }) => x.membershipId)).toContain(
      w.staff.consultSpecialistMembershipId,
    );
  });

  it("GET /me/students lists the caller's assigned children with care roles", async () => {
    await add(child, w.staff.teacherAMembershipId, "teacher");
    const t = await w.as("teacherA");
    const res = await t.get("/api/v1/me/students");
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().items).toEqual([expect.objectContaining({ id: child, careRoles: ["teacher"] })]);
  });
});
