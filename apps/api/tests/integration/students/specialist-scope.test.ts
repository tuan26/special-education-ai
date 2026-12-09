import { StudentDetail, TeacherCard } from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../../src/db/context.ts";
import { dbAs } from "../../support/db.ts";
import { createStudentWorld, type StudentWorld } from "../../support/students-fixtures.ts";
import { us1World, type Us1World } from "../../support/us1.ts";

// T061 (permissions §2 `student.read_minimal` = "B:s0_only" for specialists; data-model §3.1): a specialist whose
// role covers the branch but who is NOT assigned to the child sees only S0 — name, code, birth month, branch, status,
// people in charge. No S1 (details, guardians), no S2 profile, no S3M/S3, in the API and in direct database queries.
// Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;

beforeAll(async () => {
  w = await us1World(admin, appDb, "CGPhamVi");
  world = await createStudentWorld(admin, w.org, w.staff);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("branch-scoped specialist without assignment (T061)", () => {
  it("list + detail: S0 fields only, overview tab only", async () => {
    const sp = await w.as("freeSpecialist");
    const list = await sp.post("/api/v1/students/search", {});
    expect(list.statusCode).toBe(200);
    expect(list.json().items.map((i: { id: string }) => i.id)).toContain(world.studentId);
    const res = await sp.get(`/api/v1/students/${world.studentId}`);
    expect(res.statusCode, res.body).toBe(200);
    const d = StudentDetail.parse(res.json());
    expect(d.tabs).toEqual(["overview"]);
    for (const k of ["dateOfBirth", "gender", "homeLanguage", "adminNote", "startsOn"] as const)
      expect(d[k], k).toBeUndefined();
    expect(d.completeness.missing.map((m) => m.group)).not.toContain("strength");
  });

  it("teacher card: identity + people in charge, profileVisible=false, no profile, recommendation or contact", async () => {
    const sp = await w.as("freeSpecialist");
    const res = await sp.get(`/api/v1/students/${world.studentId}/teacher-card`);
    expect(res.statusCode, res.body).toBe(200);
    const card = TeacherCard.parse(res.json());
    expect(card.profileVisible).toBe(false);
    expect(card.student.id).toBe(world.studentId);
    expect(card.assignees.length).toBe(3);
    for (const k of [
      "safetyNotes",
      "interests",
      "strengths",
      "motivators",
      "supportNeeds",
      "helpfulSupports",
      "appliedApproaches",
      "developmentDomains",
      "sharedRecommendations",
    ] as const)
      expect(card[k], k).toEqual([]);
    expect(card.primaryContactName).toBeUndefined();
    expect(card.hasRestrictedGuardian).toBeUndefined();
    for (const hidden of ["Thích xếp khối", "Lưu ý an toàn", "Khuyến nghị", "Phụ Huynh"])
      expect(res.body, hidden).not.toContain(hidden);
  });

  it("S1/S3 routes answer 404 (indistinguishable from a missing child)", async () => {
    const sp = await w.as("freeSpecialist");
    expect((await sp.get(`/api/v1/students/${world.studentId}/guardians`)).statusCode).toBe(404);
    expect((await sp.get(`/api/v1/students/${world.studentId}/enrollments`)).statusCode).toBe(404);
  });

  it("direct database queries return only the S0 row", async () => {
    await withDbContext(
      appDb,
      { organizationId: w.org.orgId, userId: w.staff.unassignedSpecialistUserId, activeRole: "specialist" },
      async (trx) => {
        expect(
          (await trx.selectFrom("students").select("id").where("id", "=", world.studentId).execute()).length,
        ).toBe(1);
        for (const t of [
          "student_details",
          "student_profile_items",
          "development_profile_domains",
          "shared_recommendations",
          "external_assessments",
          "guardian_relationships",
        ] as const)
          expect(
            (await trx.selectFrom(t).select("student_id").where("student_id", "=", world.studentId).execute())
              .length,
            t,
          ).toBe(0);
      },
    );
  });

  it("the same specialist, once assigned as consulting specialist, sees the profile (control)", async () => {
    const m = await admin
      .selectFrom("memberships")
      .select("id")
      .where("user_id", "=", w.staff.unassignedSpecialistUserId)
      .executeTakeFirstOrThrow();
    const manager = await w.as("managerA");
    const add = await manager.post(`/api/v1/students/${world.studentId}/assignments`, {
      membershipId: m.id,
      careRole: "consulting_specialist",
      startsOn: "2026-12-01",
    });
    expect(add.statusCode, add.body).toBe(201);
    const sp = await w.as("freeSpecialist");
    const card = TeacherCard.parse((await sp.get(`/api/v1/students/${world.studentId}/teacher-card`)).json());
    expect(card.profileVisible).toBe(true);
    expect(card.strengths.map((s) => s.content)).toEqual(["Thích xếp khối (GIẢ LẬP)"]);
  });
});
