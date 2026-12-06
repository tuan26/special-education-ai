import { SpecialistOverview } from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { createStudentWorld, type StudentWorld } from "../../support/students-fixtures.ts";
import { us1World, type Us1World } from "../../support/us1.ts";

// T181 (FR-083b): one screen for the assigned specialist / managers; teachers, admin staff, parents, unassigned
// specialists get 404; external records = METADATA of verified records only (never content); family priorities only
// with S2-GĐ; recent updates are fixed sentences, never content. Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;

beforeAll(async () => {
  w = await us1World(admin, appDb, "GocNhinCG");
  world = await createStudentWorld(admin, w.org, w.staff);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("specialist overview (T181)", () => {
  it("lead specialist: full overview, S3 metadata only, completeness, recent updates without content", async () => {
    const sp = await w.as("leadSpecialist");
    await sp.put(`/api/v1/students/${world.studentId}/development-profile/MOTOR`, {
      dataState: "has_data",
      currentDescription: "Chạy nhảy tốt (GIẢ LẬP)",
      sourceCode: "N5_SPECIALIST_JUDGEMENT",
      version: 0,
    });
    const res = await sp.get(`/api/v1/students/${world.studentId}/specialist-overview`);
    expect(res.statusCode, res.body).toBe(200);
    const o = SpecialistOverview.parse(res.json());
    expect(o.student.isSynthetic).toBe(true);
    expect(o.domains).toHaveLength(9);
    expect(o.safetyNotes.length).toBeGreaterThanOrEqual(1);
    expect(o.strengths.length).toBeGreaterThanOrEqual(1);
    expect(o.familyPriorities).toBeDefined();
    expect(o.externalSummary).toEqual([
      expect.objectContaining({ assessmentId: world.assessmentId, recordType: "developmental_assessment" }),
    ]);
    expect(o.completeness.total).toBe(8);
    expect(o.recentUpdates[0]).toMatchObject({
      summary: "Cập nhật hồ sơ phát triển",
      target: "Lĩnh vực phát triển",
    });
    const text = JSON.stringify(o);
    expect(text).not.toMatch(/Kết quả nguyên văn|Khuyến nghị nguyên văn/);
    expect(JSON.stringify(o.recentUpdates)).not.toMatch(/GIẢ LẬP/);
  });

  it("owner and branch manager may open it; teacher, admin staff, parent, unassigned specialist → 404", async () => {
    for (const role of ["owner", "managerA"] as const)
      expect(
        (await (await w.as(role)).get(`/api/v1/students/${world.studentId}/specialist-overview`)).statusCode,
        role,
      ).toBe(200);
    for (const role of ["teacherA", "adminStaff", "parent", "freeSpecialist"] as const)
      expect(
        (await (await w.as(role)).get(`/api/v1/students/${world.studentId}/specialist-overview`)).statusCode,
        role,
      ).toBe(404);
  });
});
