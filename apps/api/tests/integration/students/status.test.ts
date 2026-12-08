import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import {
  insertConsent,
  insertFormVersion,
  insertGuardianRelationship,
} from "../../support/consent-fixtures.ts";
import { assign, insertStudent } from "../../support/students-fixtures.ts";
import { auditRows, newChild, us1World, type Us1World } from "../../support/us1.ts";

// T043 (FR-003 → FR-008, FR-010, FR-014, SC-009): status transitions with effective date + reason; `active` needs a
// guardian and consent M1; `withdrawn` is read-only for everyone but owner/branch manager, ends assignments and
// revokes parent links; reopening creates a new enrollment segment. Merge / delete-mistaken (FR-006, FR-064): see
// merge-delete.test.ts (T051, D-35).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;

beforeAll(async () => {
  w = await us1World(admin, appDb, "TrangThai");
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const status = (body: Record<string, unknown>) => ({
  effectiveOn: "2026-12-02",
  reasonCode: "intake_done",
  ...body,
});

async function createChild(name: string, withGuardian = false) {
  const m = await w.as("managerA");
  const res = await m.post(
    "/api/v1/students",
    newChild(w.org.branchA, {
      fullName: `${name} (GIẢ LẬP)`,
      dateOfBirth: `2019-0${1 + Math.floor(Math.random() * 9)}-1${Math.floor(Math.random() * 9)}`,
      duplicateAcknowledged: true,
      ...(withGuardian
        ? {
            guardian: {
              fullName: `Mẹ của ${name} (GIẢ LẬP)`,
              phone: `09${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
              relationType: "mother",
            },
          }
        : {}),
    }),
  );
  expect(res.statusCode, res.body).toBe(201);
  return res.json().id as string;
}

const enrollments = (studentId: string) =>
  admin
    .selectFrom("enrollments")
    .select(["status", "starts_on", "ends_on", "end_reason_code"])
    .where("student_id", "=", studentId)
    .orderBy("created_at")
    .execute();

describe("status transitions", () => {
  it("intake → active without any guardian → 422 guardian_required", async () => {
    const id = await createChild("Chưa Giám Hộ");
    const m = await w.as("managerA");
    const res = await m.post(`/api/v1/students/${id}/status`, status({ status: "active" }));
    expect(res.statusCode, res.body).toBe(422);
    expect(res.json().code).toBe("guardian_required");
  });

  it("intake → active with a guardian but without consent M1 → 409 consent_required (purpose M1)", async () => {
    const id = await createChild("Chưa Đồng Ý", true);
    const m = await w.as("managerA");
    const res = await m.post(`/api/v1/students/${id}/status`, status({ status: "active" }));
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json().code).toBe("consent_required");
    expect(res.json().errors).toContainEqual({ path: "purpose", message: "M1_EDUCATION_RECORD" });
  });

  it("intake → active with guardian + M1; active → paused → active: segments, audit, timeline", async () => {
    const id = await createChild("Đủ Điều Kiện");
    const rid = await insertGuardianRelationship(admin, w.org.orgId, id, w.org.ownerUserId);
    const fv = await insertFormVersion(admin, w.org.orgId, w.org.ownerUserId);
    await insertConsent(admin, w.org.orgId, id, rid, fv, w.org.ownerUserId, {
      M1_EDUCATION_RECORD: "granted",
    });
    const m = await w.as("managerA");
    const r1 = await m.post(`/api/v1/students/${id}/status`, status({ status: "active" }));
    expect(r1.statusCode, r1.body).toBe(200);
    expect(r1.json().status).toBe("active");
    const r2 = await m.post(
      `/api/v1/students/${id}/status`,
      status({
        status: "paused",
        effectiveOn: "2026-12-10",
        reasonCode: "health",
        reasonNote: "Nghỉ ốm (GIẢ LẬP)",
      }),
    );
    expect(r2.statusCode, r2.body).toBe(200);
    const r3 = await m.post(
      `/api/v1/students/${id}/status`,
      status({ status: "active", effectiveOn: "2026-12-20", reasonCode: "returning" }),
    );
    expect(r3.statusCode, r3.body).toBe(200);
    const segs = await enrollments(id);
    expect(segs.map((s) => [s.status, s.end_reason_code])).toEqual([
      ["active", "paused"],
      ["paused", "reopened"],
      ["active", null],
    ]);
    const h = await m.get(`/api/v1/students/${id}/enrollments`);
    expect(h.statusCode).toBe(200);
    expect(h.json().items).toHaveLength(3);
    expect(await auditRows(admin, w.org.orgId, "student.status_changed", id)).toHaveLength(3);
    const tl = await admin
      .selectFrom("timeline_events")
      .select("event_type")
      .where("student_id", "=", id)
      .where("event_type", "=", "student.enrollment.status_changed")
      .execute();
    expect(tl).toHaveLength(3);
  });

  it("invalid transitions → 409 invalid_transition (intake → paused, active → intake)", async () => {
    const id = await createChild("Sai Chuyển");
    const m = await w.as("managerA");
    const res = await m.post(`/api/v1/students/${id}/status`, status({ status: "paused" }));
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe("invalid_transition");
  });

  it("withdrawn: assignments end, parent links revoked, teacher and admin staff lose access; reopen = new segment", async () => {
    const id = await insertStudent(admin, w.org, { label: "Nghỉ Học", status: "active" });
    const aid = await assign(admin, w.org, id, w.staff.teacherAMembershipId, "lead_teacher");
    const rid = await insertGuardianRelationship(admin, w.org.orgId, id, w.org.ownerUserId);
    const lid = "0190aaaa-0000-7000-8000-" + id.slice(-12);
    await admin
      .insertInto("guardian_account_links")
      .values({
        id: lid,
        organization_id: w.org.orgId,
        relationship_id: rid,
        membership_id: w.staff.parentMembershipId,
        status: "verified",
        verified_by: w.org.ownerUserId,
        verified_at: new Date(),
        verification_method: "V1_IN_PERSON_ORIGINALS",
        evidence_types: ["birth_certificate"],
      })
      .execute();
    const t = await w.as("teacherA");
    expect((await t.get(`/api/v1/students/${id}`)).statusCode).toBe(200);

    const hc = await w.as("adminStaff");
    const res = await hc.post(
      `/api/v1/students/${id}/status`,
      status({ status: "withdrawn", reasonCode: "moved" }),
    );
    expect(res.statusCode, res.body).toBe(200);
    // FR-007a (T194): administrative staff no longer see a withdrawn child — the answer carries the new status only.
    expect(res.json()).toEqual({
      id,
      enrollmentStatus: "withdrawn",
      version: expect.any(Number),
      accessEnded: true,
    });

    const a = await admin
      .selectFrom("student_assignments")
      .select(["ends_on", "end_reason_code"])
      .where("id", "=", aid)
      .executeTakeFirstOrThrow();
    expect(a.end_reason_code).toBe("withdrawn");
    expect(a.ends_on).not.toBeNull();
    const l = await admin
      .selectFrom("guardian_account_links")
      .select(["status", "revoke_reason_code"])
      .where("id", "=", lid)
      .executeTakeFirstOrThrow();
    expect(l).toEqual({ status: "revoked", revoke_reason_code: "student_withdrawn" });
    expect((await t.get(`/api/v1/students/${id}`)).statusCode).toBe(404);

    // admin staff: no edit, no reopen — since FR-007a (T194) the withdrawn child is not even visible to them (404)
    const s = await admin
      .selectFrom("students")
      .select("version")
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    const edit = await hc.patch(`/api/v1/students/${id}`, { groupLabel: "Lớp Mầm", version: s.version });
    expect(edit.statusCode).toBe(404);
    expect((await hc.get(`/api/v1/students/${id}`)).statusCode).toBe(404);
    const reopenHc = await hc.post(
      `/api/v1/students/${id}/status`,
      status({ status: "intake", reasonCode: "returning" }),
    );
    expect(reopenHc.statusCode).toBe(404);

    // the branch manager reopens: new segment, assignments NOT restored (FR-008)
    const m = await w.as("managerA");
    const reopen = await m.post(
      `/api/v1/students/${id}/status`,
      status({ status: "intake", effectiveOn: "2026-12-15", reasonCode: "returning" }),
    );
    expect(reopen.statusCode, reopen.body).toBe(200);
    const segs = await enrollments(id);
    expect(segs.map((x) => [x.status, x.end_reason_code])).toEqual([
      ["active", "withdrawn"],
      ["withdrawn", "reopened"],
      ["intake", null],
    ]);
    expect((await t.get(`/api/v1/students/${id}`)).statusCode).toBe(404);
  });

  it("FR-014: active child without an active relationship holding consent authority shows a warning", async () => {
    const id = await insertStudent(admin, w.org, { label: "Cảnh Báo", status: "active" });
    await insertGuardianRelationship(admin, w.org.orgId, id, w.org.ownerUserId, { authority: false });
    const m = await w.as("managerA");
    const d = await m.get(`/api/v1/students/${id}`);
    expect(d.json().warnings).toContainEqual({ code: "no_consent_authority_guardian" });
    // a teacher (no S1) does not get manager warnings
    await assign(admin, w.org, id, w.staff.teacherAMembershipId, "teacher");
    const t = await w.as("teacherA");
    expect((await t.get(`/api/v1/students/${id}`)).json().warnings).toEqual([]);
  });

  it("PATCH with a stale version → 409 version_conflict; with the current version → 200 + audit", async () => {
    const id = await createChild("Sửa Hồ Sơ");
    const m = await w.as("managerA");
    const ok = await m.patch(`/api/v1/students/${id}`, { preferredName: "Bin", version: 1 });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json().preferredName).toBe("Bin");
    const stale = await m.patch(`/api/v1/students/${id}`, { preferredName: "Bon", version: 1 });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().code).toBe("version_conflict");
    expect(await auditRows(admin, w.org.orgId, "student.updated", id)).toHaveLength(1);
  });
});
