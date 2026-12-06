import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  getAiMinimalView,
  getPlanningProfile,
  getPseudonymLabel,
  getStudentChip,
  queryTimeline,
} from "../../../src/modules/students/index.ts";
import { dbAs } from "../../support/db.ts";
import { createStudentWorld, type StudentWorld } from "../../support/students-fixtures.ts";
import { tctx } from "../../support/us3.ts";
import { us1World, type Us1World } from "../../support/us1.ts";

// T103 (FR-017a, FR-037, FR-086; internal-interfaces §2): data contracts for later features, run as the caller.
// getPlanningProfile never returns an unverified external record and gives verified summaries only with S3;
// getAiMinimalView: allowed:false when the M5 gate blocks (M5 never granted in 002), never name/birth date/S1/S2-GĐ/S3;
// getStudentChip and getPseudonymLabel are S0. Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;
const deps = () => ({ db: appDb, clock: w.env.clock });

beforeAll(async () => {
  w = await us1World(admin, appDb, "HopDongDL");
  world = await createStudentWorld(admin, w.org, w.staff);
  // An unverified record that must never appear as official planning data.
  const owner = await w.as("owner");
  const res = await owner.post(`/api/v1/students/${world.studentId}/external-assessments`, {
    recordType: "developmental_assessment",
    facilityName: "Cơ sở chưa xác minh (GIẢ LẬP)",
    facilityType: "clinic",
    examinedOn: "2026-01-05",
    providedBy: "guardian",
    content: {
      verbatimResult: "Chưa xác minh (GIẢ LẬP)",
      recommendationsOriginal: "KN chưa xác minh (GIẢ LẬP)",
    },
  });
  expect(res.statusCode, res.body).toBe(201);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("students data contracts (T103)", () => {
  it("getPlanningProfile: lead specialist (S3) gets verified summaries only; teacher gets none and no S2-GĐ", async () => {
    const lead = tctx(w.org.orgId, w.staff.leadSpecialistUserId, "specialist", w.org.branchA);
    const p = await getPlanningProfile(deps(), lead, world.studentId);
    expect(p.verifiedAssessmentSummaries?.map((v) => v.facilityName)).toEqual(["Bệnh viện Mẫu (GIẢ LẬP)"]);
    expect(JSON.stringify(p)).not.toMatch(/chưa xác minh/i);
    expect(p.items.some((i) => i.kind === "environment_factor")).toBe(true);
    const teacher = tctx(w.org.orgId, w.org.teacherAUserId, "teacher", w.org.branchA);
    const t = await getPlanningProfile(deps(), teacher, world.studentId);
    expect(t).not.toHaveProperty("verifiedAssessmentSummaries");
    expect(t.items.some((i) => i.kind === "environment_factor" && i.category === "family_context")).toBe(
      false,
    );
    expect(t.sharedRecommendations.length).toBeGreaterThanOrEqual(1);
  });

  it("getAiMinimalView: M5 not granted → allowed:false; no identity fields leak", async () => {
    const lead = tctx(w.org.orgId, w.staff.leadSpecialistUserId, "specialist", w.org.branchA);
    const v = await getAiMinimalView(deps(), lead, world.studentId);
    expect(v.allowed).toBe(false);
    expect(Object.keys(v).sort()).toEqual(["allowed", "reason"]);
  });

  it("getAiMinimalView when M5 is granted: pseudonym + age + S2 items only", async () => {
    await admin
      .insertInto("consent_record_items")
      .values({
        organization_id: w.org.orgId,
        record_id: world.consentRecordId,
        purpose_code: "M5_AI_PROCESSING",
        purpose_version: 1,
        decision: "granted",
      })
      .execute();
    const lead = tctx(w.org.orgId, w.staff.leadSpecialistUserId, "specialist", w.org.branchA);
    const v = await getAiMinimalView(deps(), lead, world.studentId);
    expect(v.allowed, JSON.stringify(v)).toBe(true);
    if (!v.allowed) return;
    const text = JSON.stringify(v);
    expect(v.pseudonymLabel).toMatch(/^[A-Z2-7]{10}$/);
    expect(text).not.toMatch(/Thế Giới|Bối cảnh gia đình/);
  });

  it("getStudentChip / getPseudonymLabel (S0); queryTimeline hides what the viewer cannot see", async () => {
    const teacher = tctx(w.org.orgId, w.org.teacherAUserId, "teacher", w.org.branchA);
    const chip = await getStudentChip(deps(), teacher, world.studentId);
    expect(chip).toMatchObject({ studentId: world.studentId, isSynthetic: true });
    expect(chip.initials.length).toBeGreaterThan(0);
    expect(await getPseudonymLabel(deps(), teacher, world.studentId)).toMatch(/^[A-Z2-7]{10}$/);
    const tl = await queryTimeline(deps(), teacher, world.studentId, {});
    expect(tl.items.every((e) => !e.type.startsWith("student.assessment."))).toBe(true);
    const outsider = tctx(w.org.orgId, w.staff.unassignedTeacherUserId, "teacher", w.org.branchA);
    await expect(getPlanningProfile(deps(), outsider, world.studentId)).rejects.toMatchObject({
      status: 404,
    });
  });
});
