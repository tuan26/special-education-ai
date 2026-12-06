import { readFileSync } from "node:fs";
import { ExternalAssessmentDetail, ExternalAssessmentMeta } from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { createStudentWorld, insertStudent, type StudentWorld } from "../../support/students-fixtures.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";

// T086 (TC-09, FR-031, FR-032, FR-033, SC-007; data-model §3.2): creating an external assessment needs M2 and starts
// `unverified`; a diagnosis "sent directly by the facility" is refused (Constitution I); owner / branch manager create
// without opening with a reason but cannot read the content back; the source is always "Cơ sở bên ngoài"; no field or
// endpoint generates, edits or infers a result. Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;
let noConsent: string;

const body = (over: Record<string, unknown> = {}) => ({
  recordType: "developmental_assessment",
  facilityName: "Phòng khám Mẫu (GIẢ LẬP)",
  facilityType: "clinic",
  examinedOn: "2025-03-10",
  providedBy: "guardian",
  content: {
    verbatimResult: "Kết quả chép nguyên văn (GIẢ LẬP)",
    recommendationsOriginal: "Khuyến nghị của cơ sở (GIẢ LẬP)",
    classificationCode: "X00 (GIẢ LẬP)",
  },
  ...over,
});

beforeAll(async () => {
  w = await us1World(admin, appDb, "HoSoKham");
  world = await createStudentWorld(admin, w.org, w.staff);
  noConsent = await insertStudent(admin, w.org, { label: "Chưa đồng ý" });
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("create external assessment (T086)", () => {
  it("lead specialist creates: unverified, source N1 'Cơ sở bên ngoài', audit + S3M timeline event", async () => {
    const sp = await w.as("leadSpecialist");
    const res = await sp.post(`/api/v1/students/${world.studentId}/external-assessments`, body());
    expect(res.statusCode, res.body).toBe(201);
    const meta = ExternalAssessmentMeta.parse(res.json());
    expect(meta.verificationStatus).toBe("unverified");
    expect(meta.sourceCode).toBe("N1_EXTERNAL_PROFESSIONAL");
    expect(res.json()).not.toHaveProperty("content");
    expect(await auditRows(admin, w.org.orgId, "student.s3.created", world.studentId)).toHaveLength(1);
    const ev = await admin
      .selectFrom("timeline_events")
      .select(["sensitivity", "summary_params"])
      .where("ref_id", "=", meta.id)
      .executeTakeFirstOrThrow();
    expect(ev.sensitivity).toBe("S3M");
    expect(JSON.stringify(ev.summary_params)).not.toMatch(/GIẢ LẬP/); // never content in the timeline
    const stored = await admin
      .selectFrom("external_assessment_contents")
      .select("verbatim_result")
      .where("assessment_id", "=", meta.id)
      .executeTakeFirstOrThrow();
    expect(stored.verbatim_result).toBe("Kết quả chép nguyên văn (GIẢ LẬP)"); // verbatim, unchanged
  });

  it("diagnosis sent directly by a facility is refused (Constitution I); provided by guardian is accepted", async () => {
    const sp = await w.as("leadSpecialist");
    const bad = await sp.post(
      `/api/v1/students/${world.studentId}/external-assessments`,
      body({ recordType: "diagnosis", providedBy: "facility_direct" }),
    );
    expect(bad.statusCode).toBe(400);
    expect(bad.json().errors[0].path).toBe("providedBy");
    const ok = await sp.post(
      `/api/v1/students/${world.studentId}/external-assessments`,
      body({ recordType: "diagnosis", providedBy: "guardian" }),
    );
    expect(ok.statusCode, ok.body).toBe(201);
  });

  it("without consent M2 → 409 consent_required", async () => {
    const owner = await w.as("owner");
    const res = await owner.post(`/api/v1/students/${noConsent}/external-assessments`, body());
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe("consent_required");
  });

  it("owner and branch manager create without a reason session but read only metadata back (data-model §3.2)", async () => {
    for (const role of ["owner", "managerA"] as const) {
      const b = await w.as(role);
      const res = await b.post(`/api/v1/students/${world.studentId}/external-assessments`, body());
      expect(res.statusCode, res.body).toBe(201);
      const detail = ExternalAssessmentDetail.parse(
        (await b.get(`/api/v1/external-assessments/${res.json().id}`)).json(),
      );
      expect(detail.content).toBeUndefined();
      expect(detail.contentLocked).toBe("reason_required");
      expect(detail.facilityName).toBe("Phòng khám Mẫu (GIẢ LẬP)");
    }
  });

  it("teacher, admin staff, parent, unassigned specialist: 404 for list and create (no metadata either)", async () => {
    for (const role of ["teacherA", "adminStaff", "parent", "freeSpecialist"] as const) {
      const b = await w.as(role);
      expect((await b.get(`/api/v1/students/${world.studentId}/external-assessments`)).statusCode, role).toBe(
        404,
      );
      expect(
        (await b.post(`/api/v1/students/${world.studentId}/external-assessments`, body())).statusCode,
        role,
      ).toBe(404);
      expect((await b.get(`/api/v1/external-assessments/${world.assessmentId}`)).statusCode, role).toBe(404);
    }
  });

  it("list: metadata history + summary from the latest VERIFIED record per type only", async () => {
    const m = await w.as("managerA");
    const res = await m.get(`/api/v1/students/${world.studentId}/external-assessments`);
    expect(res.statusCode, res.body).toBe(200);
    const list = res.json();
    expect(list.items.length).toBeGreaterThanOrEqual(3);
    expect(list.summary).toEqual([
      {
        recordType: "developmental_assessment",
        assessmentId: world.assessmentId,
        facilityName: "Bệnh viện Mẫu (GIẢ LẬP)",
        examinedOn: "2025-06-01",
      },
    ]);
    expect(JSON.stringify(list)).not.toMatch(/nguyên văn|Khuyến nghị/);
    expect(list.sensitiveAccess).toMatchObject({ active: false, canOpen: true });
  });

  it("contracts: no field or endpoint generates, suggests or edits a result (FR-032)", () => {
    const api = readFileSync(
      new URL("../../../../../packages/contracts/openapi.json", import.meta.url),
      "utf8",
    );
    const records = readFileSync(
      new URL("../../../../../packages/contracts/src/v1/students/records.ts", import.meta.url),
      "utf8",
    );
    for (const src of [api, records])
      expect(src).not.toMatch(/suggestedDiagnosis|inferred|autoClassif|aiResult|generatedResult/i);
    // No update/patch route for an assessment's content: only verify, unverifiable, corrections.
    const routes = readFileSync(
      new URL("../../../src/modules/students/api/records-routes.ts", import.meta.url),
      "utf8",
    );
    expect(routes).not.toMatch(/r\.(patch|put)\("\/api\/v1\/external-assessments/);
  });
});
