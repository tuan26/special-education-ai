import { TeacherCard } from "@sea/contracts";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../../src/db/context.ts";
import { dbAs } from "../../support/db.ts";
import { createStudentWorld, insertStudent, type StudentWorld } from "../../support/students-fixtures.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";

// T060 (TC-01, TC-27, FR-025a, FR-033c, FR-083, FQ-1): an assigned teacher sees only the children assigned to them;
// the teacher card carries the S2 content needed to teach (safety notes, top 3 interests/strengths/motivators/helpful
// supports/approaches, support needs, development domains, shared recommendations, people in charge) and, from S1,
// only the primary contact's name + a "restricted" warning. Never S2F (family context, unshared family priorities),
// S3M/S3 (results, codes, unshared or revoked recommendations) or other S1 fields. All data is synthetic (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;
let other: string;

const item = (kind: string, content: string, extra: Record<string, unknown> = {}) => ({
  id: uuidv7(),
  organization_id: w.org.orgId,
  student_id: world.studentId,
  kind,
  content,
  source_code: "N3_TEACHER_OBSERVATION" as const,
  created_by: w.org.ownerUserId,
  ...extra,
});

beforeAll(async () => {
  w = await us1World(admin, appDb, "GVThay");
  world = await createStudentWorld(admin, w.org, w.staff); // teacherA = lead_teacher, M1 + M2 granted
  other = await insertStudent(admin, w.org, { label: "Không phân công", status: "active" });
  await admin
    .insertInto("student_profile_items")
    .values([
      item("interest", "Xe lửa (GIẢ LẬP)", { recorded_on: "2026-01-01" }),
      item("interest", "Bong bóng (GIẢ LẬP)", { recorded_on: "2026-02-01" }),
      item("interest", "Âm nhạc (GIẢ LẬP)", { recorded_on: "2026-03-01" }),
      item("interest", "Khủng long (GIẢ LẬP)", {
        recorded_on: "2025-01-01",
        details: JSON.stringify({ level: "very_much" }),
      }),
      item("motivator", "Được chọn hoạt động (GIẢ LẬP)", { category: "choice" }),
      item("support_need", "Cần lịch trình bằng hình (GIẢ LẬP)", { category: "communication" }),
      item("helpful_support", "Báo trước 5 phút (GIẢ LẬP)"),
      item("applied_approach", "Bảng lựa chọn (GIẢ LẬP)", { category: "center" }),
      item("environment_factor", "Thói quen ở nhà (GIẢ LẬP)", { category: "home_routine" }),
      item("family_priority", "Mong muốn chưa chia sẻ (GIẢ LẬP)"),
      item("family_priority", "Mong muốn đã chia sẻ (GIẢ LẬP)", { shared_with_teachers: true }),
      item("strength", "Mục đã kết thúc (GIẢ LẬP)", { status: "ended" }),
      item("safety_note", "Lưu ý chờ rà soát (GIẢ LẬP)", {
        consent_review_status: "needs_review",
        consent_review_owner_id: w.org.ownerUserId,
      }),
    ])
    .execute();
  // A revoked recommendation (FR-033c) on a second, superseded assessment of the same child.
  const assessment2 = uuidv7();
  await admin
    .insertInto("external_assessments")
    .values({
      id: assessment2,
      organization_id: w.org.orgId,
      student_id: world.studentId,
      record_type: "developmental_assessment",
      facility_name: "Cơ sở giả lập (GIẢ LẬP)",
      facility_type: "hospital",
      examined_on: "2025-01-01",
      provided_by: "guardian",
      verification_status: "unverified",
      created_by: w.staff.leadSpecialistUserId,
    })
    .execute();
  await admin
    .insertInto("shared_recommendations")
    .values({
      id: uuidv7(),
      organization_id: w.org.orgId,
      student_id: world.studentId,
      assessment_id: assessment2,
      text: "Khuyến nghị đã thu hồi (GIẢ LẬP)",
      facility_name: "Cơ sở giả lập",
      examined_on: "2025-01-01",
      source_version: 1,
      source_recommendations_sha256: Buffer.alloc(32, 9),
      confirmed_faithful_at: new Date(),
      shared_by: w.staff.leadSpecialistUserId,
      revoked_at: new Date(),
      revoked_by: w.staff.leadSpecialistUserId,
      revoked_reason: "manual",
    })
    .execute();
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("teacher visibility (T060)", () => {
  it("'Học sinh' (GET /me/students) lists only the assigned child; search finds only it", async () => {
    const t = await w.as("teacherA");
    const mine = await t.get("/api/v1/me/students");
    expect(mine.statusCode).toBe(200);
    expect(mine.json().items.map((i: { id: string }) => i.id)).toEqual([world.studentId]);
    expect(mine.json().items[0].careRoles).toEqual(["lead_teacher"]);
    const search = await t.post("/api/v1/students/search", {});
    expect(search.json().items.map((i: { id: string }) => i.id)).toEqual([world.studentId]);
  });

  it("teacher card: S2 content needed to teach, top 3, safety first; no S1/S2F/S3 and nothing pending review", async () => {
    const t = await w.as("teacherA");
    const res = await t.get(`/api/v1/students/${world.studentId}/teacher-card`);
    expect(res.statusCode, res.body).toBe(200);
    const card = TeacherCard.parse(res.json());
    expect(card.profileVisible).toBe(true);
    expect(card.safetyState).toBe("has_data");
    expect(card.safetyNotes.map((n) => n.content)).toEqual(["Lưu ý an toàn thiết yếu (GIẢ LẬP)"]);
    expect(card.safetyNotes[0]!.essentialSafety).toBe(true);
    // "very_much" first, then most recent; 4 interests → 3 shown, total 4.
    expect(card.interests.map((i) => i.content)).toEqual([
      "Khủng long (GIẢ LẬP)",
      "Âm nhạc (GIẢ LẬP)",
      "Bong bóng (GIẢ LẬP)",
    ]);
    expect(card.counts.interests).toBe(4);
    expect(card.strengths.map((i) => i.content)).toEqual(["Thích xếp khối (GIẢ LẬP)"]);
    expect(card.motivators.map((i) => i.content)).toEqual(["Được chọn hoạt động (GIẢ LẬP)"]);
    expect(card.supportNeeds.map((i) => i.content)).toEqual(["Cần lịch trình bằng hình (GIẢ LẬP)"]);
    expect(card.helpfulSupports.map((i) => i.content)).toEqual(["Báo trước 5 phút (GIẢ LẬP)"]);
    expect(card.appliedApproaches.map((i) => i.content)).toEqual(["Bảng lựa chọn (GIẢ LẬP)"]);
    expect(card.developmentDomains.map((d) => d.domainCode)).toEqual(["COMMUNICATION"]);
    expect(card.sharedRecommendations.map((r) => r.text)).toEqual(["Khuyến nghị cho giáo viên (GIẢ LẬP)"]);
    expect(card.assignees.map((a) => a.careRole).sort()).toEqual([
      "consulting_specialist",
      "lead_specialist",
      "lead_teacher",
    ]);
    expect(card.primaryContactName).toBe("Phụ Huynh Thế Giới (GIẢ LẬP)");
    expect(card.hasRestrictedGuardian).toBe(false);

    for (const hidden of [
      "Bối cảnh gia đình", // S2F environment factor
      "Thói quen ở nhà", // S2F environment factor
      "Mong muốn", // family priorities are not on the card (unshared = S2F)
      "Kết quả nguyên văn", // S3 content
      "Khuyến nghị nguyên văn", // S3 content (original recommendations)
      "Khuyến nghị đã thu hồi", // revoked recommendation
      "Lưu ý chờ rà soát", // FR-018c pending review
      "Mục đã kết thúc",
      "phone",
      "dateOfBirth",
      "2020-03-14", // full date of birth (S1)
      "Tiếng Việt", // home language (S1)
    ])
      expect(res.body, hidden).not.toContain(hidden);
    // Aggregated view audit (one per 15 minutes).
    expect(await auditRows(admin, w.org.orgId, "student.section.viewed", world.studentId)).not.toHaveLength(
      0,
    );
  });

  it("restricted guardian → the card warns 'Hạn chế' (flag only, no name of the restricted person)", async () => {
    const gid = uuidv7();
    await admin
      .insertInto("guardians")
      .values({
        id: gid,
        organization_id: w.org.orgId,
        full_name: "Người Bị Hạn Chế (GIẢ LẬP)",
        name_search: "nguoi bi han che (gia lap)",
        phone_e164: `+849111${String(Math.floor(Math.random() * 1e5)).padStart(5, "0")}`,
        created_by: w.org.ownerUserId,
      })
      .execute();
    await admin
      .insertInto("guardian_relationships")
      .values({
        id: uuidv7(),
        organization_id: w.org.orgId,
        student_id: world.studentId,
        guardian_id: gid,
        relation_type: "father",
        has_consent_authority: false,
        may_be_contacted: false,
        is_primary_contact: false,
        status: "restricted",
        restriction_reason_code: "court_order",
        recorded_by: w.org.ownerUserId,
      })
      .execute();
    const t = await w.as("teacherA");
    const res = await t.get(`/api/v1/students/${world.studentId}/teacher-card`);
    expect(res.json().hasRestrictedGuardian).toBe(true);
    expect(res.body).not.toContain("Người Bị Hạn Chế");
    const g = await t.get(`/api/v1/students/${world.studentId}/guardians`);
    expect(g.json()).toEqual({
      primaryContactName: "Phụ Huynh Thế Giới (GIẢ LẬP)",
      hasRestrictedGuardian: true,
    });
  });

  it("unassigned child (same branch): every channel answers 'không tìm thấy' with an access.denied audit", async () => {
    const t = await w.as("teacherA");
    for (const url of [
      `/api/v1/students/${other}`,
      `/api/v1/students/${other}/teacher-card`,
      `/api/v1/students/${other}/guardians`,
      `/api/v1/students/${other}/assignments`,
    ])
      expect((await t.get(url)).statusCode, url).toBe(404);
    expect(await auditRows(admin, w.org.orgId, "access.denied", other)).not.toHaveLength(0);
  });

  it("the teacher's direct database queries return no S1, S2F or S3 rows (RLS)", async () => {
    await withDbContext(
      appDb,
      { organizationId: w.org.orgId, userId: w.org.teacherAUserId, activeRole: "teacher" },
      async (trx) => {
        const count = async (
          t: "student_details" | "external_assessments" | "external_assessment_contents",
        ) => (await trx.selectFrom(t).select("student_id").execute()).length;
        expect(await count("student_details")).toBe(0);
        expect(await count("external_assessments")).toBe(0);
        expect(await count("external_assessment_contents")).toBe(0);
        const s2f = await trx
          .selectFrom("student_profile_items")
          .select("id")
          .where("sensitivity", "=", "S2F")
          .execute();
        expect(s2f).toEqual([]);
        const shared = await trx
          .selectFrom("student_profile_items")
          .select("content")
          .where("kind", "=", "family_priority")
          .execute();
        expect(shared.map((r) => r.content)).toEqual(["Mong muốn đã chia sẻ (GIẢ LẬP)"]);
        const students = await trx.selectFrom("students").select("id").execute();
        expect(students.map((s) => s.id)).toEqual([world.studentId]);
      },
    );
  });
});
