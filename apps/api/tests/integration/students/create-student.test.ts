import { StudentDetail } from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { auditRows, newChild, us1World, type Us1World } from "../../support/us1.ts";

// T040 (TC-26, FR-001, FR-002, FR-082): create a child with exactly the 4 required fields; organization-unique
// code HS00001…; status `intake`; open enrollment; audit `student.created`; synthetic flag for the UI label.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;

beforeAll(async () => {
  w = await us1World(admin, appDb, "TaoTre");
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("POST /students", () => {
  it("creates with the 4 required fields: code HS00001, intake, open enrollment, audit, timeline, synthetic", async () => {
    const managerA = await w.as("managerA");
    const res = await managerA.post("/api/v1/students", newChild(w.org.branchA));
    expect(res.statusCode, res.body).toBe(201);
    const body = StudentDetail.parse(res.json());
    expect(body.studentCode).toBe("HS00001");
    expect(body.status).toBe("intake");
    expect(body.isSynthetic).toBe(true);
    expect(body.birthMonth).toBe("2020-05-01");
    expect(body.dateOfBirth).toBe("2020-05-17");
    expect(body.startsOn).toBe("2026-12-01");
    expect(body.branchId).toBe(w.org.branchA);
    expect(body.tabs).toContain("overview");

    const enr = await admin.selectFrom("enrollments").selectAll().where("student_id", "=", body.id).execute();
    expect(enr).toHaveLength(1);
    expect(enr[0]).toMatchObject({ branch_id: w.org.branchA, status: "intake", ends_on: null });

    const row = await admin
      .selectFrom("students")
      .selectAll()
      .where("id", "=", body.id)
      .executeTakeFirstOrThrow();
    expect(row.name_search).toBe("nguyen van gia (gia lap)");
    expect(row.is_synthetic).toBe(true);

    const audit = await auditRows(admin, w.org.orgId, "student.created", body.id);
    expect(audit).toHaveLength(1);
    expect(audit[0]!.branch_id).toBe(w.org.branchA);
    // Allow-list only: no name or date of birth in the snapshot.
    expect(JSON.stringify(audit[0]!.after ?? {})).not.toMatch(/Giả|2020-05-17/);

    const tl = await admin
      .selectFrom("timeline_events")
      .select("event_type")
      .where("student_id", "=", body.id)
      .execute();
    expect(tl.map((t) => t.event_type).sort()).toEqual([
      "student.enrollment.started",
      "student.profile.created",
    ]);
  });

  it("codes are sequential and unique in the organization; a month-precision birth date is stored as day 1", async () => {
    const owner = await w.as("owner");
    const a = await owner.post(
      "/api/v1/students",
      newChild(w.org.branchB, {
        fullName: "Trần Thị Bé (GIẢ LẬP)",
        dateOfBirth: "2021-02-10",
        dobPrecision: "month",
      }),
    );
    expect(a.statusCode, a.body).toBe(201);
    expect(a.json().studentCode).toBe("HS00002");
    expect(a.json().dateOfBirth).toBe("2021-02-01");
    expect(a.json().dobPrecision).toBe("month");
    const b = await owner.post(
      "/api/v1/students",
      newChild(w.org.branchB, { fullName: "Lê Văn Cún (GIẢ LẬP)", dateOfBirth: "2019-07-01" }),
    );
    expect(b.json().studentCode).toBe("HS00003");
  });

  it("with a guardian (3 fields): unverified relationship, guardian phone in E.164", async () => {
    const adminStaff = await w.as("adminStaff");
    const res = await adminStaff.post(
      "/api/v1/students",
      newChild(w.org.branchA, {
        fullName: "Phạm Gia Hân (GIẢ LẬP)",
        dateOfBirth: "2020-09-09",
        guardian: { fullName: "Phạm Thị Mẹ (GIẢ LẬP)", phone: "0912 000 111", relationType: "mother" },
      }),
    );
    expect(res.statusCode, res.body).toBe(201);
    const rel = await admin
      .selectFrom("guardian_relationships as r")
      .innerJoin("guardians as g", "g.id", "r.guardian_id")
      .select([
        "r.verification_status",
        "r.relation_type",
        "r.is_primary_contact",
        "g.phone_e164",
        "g.name_search",
      ])
      .where("r.student_id", "=", res.json().id)
      .execute();
    expect(rel).toEqual([
      {
        verification_status: "unverified",
        relation_type: "mother",
        is_primary_contact: true,
        phone_e164: "+84912000111",
        name_search: "pham thi me (gia lap)",
      },
    ]);
    expect(await auditRows(admin, w.org.orgId, "guardian.relationship.created", res.json().id)).toHaveLength(
      1,
    );
  });

  it("missing a required field, a future birth date or a bad phone → 400 with field errors; nothing created", async () => {
    const managerA = await w.as("managerA");
    const before = await admin
      .selectFrom("students")
      .select("id")
      .where("organization_id", "=", w.org.orgId)
      .execute();
    for (const body of [
      { ...newChild(w.org.branchA), fullName: undefined },
      { ...newChild(w.org.branchA), startsOn: undefined },
      newChild(w.org.branchA, { dateOfBirth: "2030-01-01" }),
      newChild(w.org.branchA, {
        guardian: { fullName: "X (GIẢ LẬP)", phone: "12345678", relationType: "father" },
      }),
    ]) {
      const res = await managerA.post("/api/v1/students", body);
      expect(res.statusCode, res.body).toBe(400);
      expect(res.json().code).toBe("validation_failed");
    }
    const after = await admin
      .selectFrom("students")
      .select("id")
      .where("organization_id", "=", w.org.orgId)
      .execute();
    expect(after).toHaveLength(before.length);
  });

  it("roles without student.create (teacher, specialist) and a branch outside the manager's scope are refused", async () => {
    const teacher = await w.as("teacherA");
    expect((await teacher.post("/api/v1/students", newChild(w.org.branchA))).statusCode).toBe(404);
    const managerA = await w.as("managerA");
    const res = await managerA.post(
      "/api/v1/students",
      newChild(w.org.branchB, { fullName: "Ngoài phạm vi (GIẢ LẬP)" }),
    );
    expect(res.statusCode).toBe(404);
  });

  it("creating from a server draft removes the draft (FR-082a)", async () => {
    const managerA = await w.as("managerA");
    const d = await managerA.post("/api/v1/student-drafts", { payload: { fullName: "Nháp (GIẢ LẬP)" } });
    expect(d.statusCode, d.body).toBe(201);
    const res = await managerA.post(
      "/api/v1/students",
      newChild(w.org.branchA, {
        fullName: "Từ nháp (GIẢ LẬP)",
        dateOfBirth: "2018-01-02",
        draftId: d.json().id,
      }),
    );
    expect(res.statusCode, res.body).toBe(201);
    expect(
      await admin.selectFrom("student_profile_drafts").select("id").where("id", "=", d.json().id).execute(),
    ).toHaveLength(0);
  });

  it("real-data lock: a non-synthetic organization without the platform switch cannot create (409 real_data_locked)", async () => {
    await admin
      .updateTable("organizations")
      .set({ is_synthetic: false })
      .where("id", "=", w.org.orgId)
      .execute();
    try {
      const owner = await w.as("owner");
      const res = await owner.post(
        "/api/v1/students",
        newChild(w.org.branchA, { fullName: "Khóa thật (GIẢ LẬP)" }),
      );
      expect(res.statusCode, res.body).toBe(409);
      expect(res.json().code).toBe("real_data_locked");
    } finally {
      await admin
        .updateTable("organizations")
        .set({ is_synthetic: true })
        .where("id", "=", w.org.orgId)
        .execute();
    }
  });
});
