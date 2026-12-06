import { PriorAssessment } from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { createStudentWorld, type StudentWorld } from "../../support/students-fixtures.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";

// FR-038a (T107): prior educational assessments — S2, source always N2, immutable (a change = correction record),
// created by the lead specialist with M1; teachers read. Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;

beforeAll(async () => {
  w = await us1World(admin, appDb, "DanhGiaCu");
  world = await createStudentWorld(admin, w.org, w.staff);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const body = {
  assessor: "Trường Mầm non Mẫu (GIẢ LẬP)",
  assessedOn: "2025-05-10",
  summary: "Nhận xét cuối năm (GIẢ LẬP)",
};

describe("prior educational assessments (T107)", () => {
  it("lead specialist creates (N2), correction links the original; teacher reads; others cannot create", async () => {
    const sp = await w.as("leadSpecialist");
    expect(
      (await (await w.as("teacherA")).post(`/api/v1/students/${world.studentId}/prior-assessments`, body))
        .statusCode,
    ).toBe(404);
    expect(
      (await (await w.as("owner")).post(`/api/v1/students/${world.studentId}/prior-assessments`, body))
        .statusCode,
    ).toBe(404);
    expect(
      (
        await sp.post(`/api/v1/students/${world.studentId}/prior-assessments`, {
          ...body,
          assessedOn: "2999-01-01",
        })
      ).statusCode,
    ).toBe(400);
    const res = await sp.post(`/api/v1/students/${world.studentId}/prior-assessments`, {
      ...body,
      toolName: "Phiếu mẫu",
    });
    expect(res.statusCode, res.body).toBe(201);
    const p = PriorAssessment.parse(res.json());
    expect(p.sourceCode).toBe("N2_EDUCATIONAL_ASSESSMENT");
    const c = await sp.post(`/api/v1/prior-assessments/${p.id}/corrections`, {
      ...body,
      summary: "Nhận xét đã đính chính (GIẢ LẬP)",
      correctionReason: "Chép sai ngày",
    });
    expect(c.statusCode, c.body).toBe(201);
    expect(c.json().correctsId).toBe(p.id);
    expect(
      (
        await sp.post(`/api/v1/prior-assessments/${p.id}/corrections`, {
          ...body,
          correctionReason: "Lần hai",
        })
      ).statusCode,
    ).toBe(409);
    const list = (
      await (await w.as("teacherA")).get(`/api/v1/students/${world.studentId}/prior-assessments`)
    ).json();
    expect(list.items.find((i: { id: string }) => i.id === p.id).correctedById).toBe(c.json().id);
    expect(
      await auditRows(admin, w.org.orgId, "student.prior_assessment.created", world.studentId),
    ).toHaveLength(2);
    // Immutable in the database as well.
    await expect(
      admin
        .updateTable("prior_educational_assessments")
        .set({ summary: "x" })
        .where("id", "=", p.id)
        .execute(),
    ).rejects.toThrow();
  });
});
