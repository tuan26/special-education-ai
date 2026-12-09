import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { createStudentWorld, type StudentWorld } from "../../support/students-fixtures.ts";
import { us1World, type Us1World } from "../../support/us1.ts";

// FR-018c group 2 on the teacher card (same helper as the profile items list): after an M2 withdrawal a
// non-essential safety note with health content disappears from the teacher's and the branch manager's card; the owner
// and the follow-up handler keep seeing it; notes without health content are unaffected. Synthetic data (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;

beforeAll(async () => {
  w = await us1World(admin, appDb, "TheGVSucKhoe");
  world = await createStudentWorld(admin, w.org, w.staff);
  const sp = await w.as("leadSpecialist");
  for (const [content, health] of [
    ["Dị ứng sữa (GIẢ LẬP)", true],
    ["Cần báo trước khi đổi hoạt động (GIẢ LẬP)", false],
  ] as const) {
    const r = await sp.post(`/api/v1/students/${world.studentId}/profile-items`, {
      kind: "safety_note",
      content,
      sourceCode: "N4_PARENT_REPORTED",
      details: { hasHealthContent: health },
    });
    expect(r.statusCode, r.body).toBe(201);
  }
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const notes = async (role: "teacherA" | "managerA" | "owner") => {
  const res = await (await w.as(role)).get(`/api/v1/students/${world.studentId}/teacher-card`);
  expect(res.statusCode, res.body).toBe(200);
  return (res.json().safetyNotes as { content: string }[]).map((n) => n.content);
};

describe("teacher card — health safety notes after M2 withdrawal (FR-018c group 2)", () => {
  it("before the withdrawal everyone assigned sees both notes", async () => {
    for (const role of ["teacherA", "managerA", "owner"] as const)
      expect(await notes(role), role).toEqual(
        expect.arrayContaining(["Dị ứng sữa (GIẢ LẬP)", "Cần báo trước khi đổi hoạt động (GIẢ LẬP)"]),
      );
  });

  it("after M2 withdrawal: hidden for teacher and branch manager, kept for owner; non-health note unaffected", async () => {
    const res = await (
      await w.as("managerA")
    ).post(`/api/v1/students/${world.studentId}/consent-withdrawals`, {
      relationshipId: world.relationshipId,
      purposes: ["M2_HEALTH_RECORD"],
      method: "paper_signed",
      signedOn: "2026-12-02",
    });
    expect(res.statusCode, res.body).toBe(201);
    // The follow-up defaults to the child's branch manager (handler); hand it to the owner to see a plain manager view.
    await admin
      .updateTable("data_subject_requests")
      .set({ assignee_user_id: w.org.ownerUserId })
      .where("student_id", "=", world.studentId)
      .where("request_type", "=", "withdrawal_followup")
      .execute();
    for (const role of ["teacherA", "managerA"] as const) {
      const n = await notes(role);
      expect(n, role).not.toContain("Dị ứng sữa (GIẢ LẬP)");
      expect(n, role).toContain("Cần báo trước khi đổi hoạt động (GIẢ LẬP)");
    }
    expect(await notes("owner")).toContain("Dị ứng sữa (GIẢ LẬP)");
    // Same rule as the profile items list (shared helper).
    const items = (
      await (await w.as("teacherA")).get(`/api/v1/students/${world.studentId}/profile-items`)
    ).json().items as { content: string }[];
    expect(items.map((i) => i.content)).not.toContain("Dị ứng sữa (GIẢ LẬP)");
    // Never deleted.
    expect(
      await admin
        .selectFrom("student_profile_items")
        .select("id")
        .where("content", "=", "Dị ứng sữa (GIẢ LẬP)")
        .executeTakeFirst(),
    ).toBeDefined();
  });

  it("the follow-up handler (assignee of the M2 withdrawal follow-up) sees it again", async () => {
    await admin
      .updateTable("data_subject_requests")
      .set({ assignee_user_id: w.org.managerAUserId })
      .where("student_id", "=", world.studentId)
      .where("request_type", "=", "withdrawal_followup")
      .where("related_purpose_code", "=", "M2_HEALTH_RECORD")
      .execute();
    expect(await notes("managerA")).toContain("Dị ứng sữa (GIẢ LẬP)");
    expect(await notes("teacherA")).not.toContain("Dị ứng sữa (GIẢ LẬP)");
  });
});
