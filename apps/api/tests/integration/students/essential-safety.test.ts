import { ProfileItemsResponse } from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { createStudentWorld, type StudentWorld } from "../../support/students-fixtures.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";

// T178 (TC-30, FR-018c, founder FQ-4/6): only a safety note can be "essential for safety" (reason mandatory, audit);
// after an M2 withdrawal an essential note with health content is `needs_review` with a review owner; the teacher
// does not see it until `confirm_basis` (note 10–300), then sees the minimum (content + "Cần rà soát", no details);
// `hide` hides without deleting; a non-essential note cannot be confirmed; non-essential health notes are hidden
// (group 2) and new health notes are refused. Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;
let essentialId: string;
let plainHealthId: string;

beforeAll(async () => {
  w = await us1World(admin, appDb, "AnToan");
  world = await createStudentWorld(admin, w.org, w.staff);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const items = async (role: "teacherA" | "managerA" | "leadSpecialist") =>
  ProfileItemsResponse.parse(
    (await (await w.as(role)).get(`/api/v1/students/${world.studentId}/profile-items?status=all`)).json(),
  ).items;
const note = (content: string) => ({
  kind: "safety_note",
  content,
  sourceCode: "N4_PARENT_REPORTED",
  details: { hasHealthContent: true },
});

describe("essential safety notes (T178)", () => {
  it("only safety notes; reason 10–300 mandatory; lead specialist / managers only; audited", async () => {
    const sp = await w.as("leadSpecialist");
    const a = await sp.post(
      `/api/v1/students/${world.studentId}/profile-items`,
      note("Dị ứng đậu phộng (GIẢ LẬP)"),
    );
    expect(a.statusCode, a.body).toBe(201);
    essentialId = a.json().id;
    const b = await sp.post(
      `/api/v1/students/${world.studentId}/profile-items`,
      note("Hay chảy máu cam (GIẢ LẬP)"),
    );
    plainHealthId = b.json().id;
    const strength = await sp.post(`/api/v1/students/${world.studentId}/profile-items`, {
      kind: "strength",
      content: "Nhớ lịch (GIẢ LẬP)",
      sourceCode: "N5_SPECIALIST_JUDGEMENT",
    });
    const url = (id: string) => `/api/v1/profile-items/${id}/essential-safety`;
    expect((await sp.post(url(essentialId), { essential: true, version: 1 })).statusCode).toBe(400);
    expect(
      (await sp.post(url(essentialId), { essential: true, reasonNote: "ngắn", version: 1 })).statusCode,
    ).toBe(400);
    expect(
      (
        await (
          await w.as("teacherA")
        ).post(url(essentialId), { essential: true, reasonNote: "Cần biết để xử lý dị ứng", version: 1 })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await sp.post(url(strength.json().id), {
          essential: true,
          reasonNote: "Cần biết để xử lý dị ứng",
          version: 1,
        })
      ).statusCode,
    ).toBe(409);
    const ok = await sp.post(url(essentialId), {
      essential: true,
      reasonNote: "Cần biết để xử lý dị ứng",
      version: 1,
    });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json()).toMatchObject({ essentialSafety: true, version: 2 });
    expect(
      await auditRows(admin, w.org.orgId, "student.profile.essential_safety_set", world.studentId),
    ).toHaveLength(1);
  });

  it("M2 withdrawal: essential health note → needs_review with an owner; teacher sees neither note; new health notes refused", async () => {
    const res = await (
      await w.as("managerA")
    ).post(`/api/v1/students/${world.studentId}/consent-withdrawals`, {
      relationshipId: world.relationshipId,
      purposes: ["M2_HEALTH_RECORD"],
      method: "paper_signed",
      signedOn: "2026-12-02",
    });
    expect(res.statusCode, res.body).toBe(201);
    const row = await admin
      .selectFrom("student_profile_items")
      .select(["consent_review_status", "consent_review_owner_id"])
      .where("id", "=", essentialId)
      .executeTakeFirstOrThrow();
    expect(row.consent_review_status).toBe("needs_review");
    expect(row.consent_review_owner_id).not.toBeNull();
    const t = (await items("teacherA")).map((i) => i.id);
    expect(t).not.toContain(essentialId);
    expect(t).not.toContain(plainHealthId); // group 2: hidden, not deleted
    const m = (await items("managerA")).find((i) => i.id === essentialId);
    expect(m).toMatchObject({ needsReview: true, reviewStatus: "needs_review" });
    const created = await (
      await w.as("leadSpecialist")
    ).post(`/api/v1/students/${world.studentId}/profile-items`, note("Mới (GIẢ LẬP)"));
    expect(created.statusCode).toBe(409);
    expect(created.json().code).toBe("consent_required");
  });

  it("a non-essential item under review cannot be confirmed; teacher/specialist cannot decide", async () => {
    await admin
      .updateTable("student_profile_items")
      .set({ consent_review_status: "needs_review", consent_review_owner_id: w.org.managerAUserId })
      .where("id", "=", plainHealthId)
      .execute();
    const res = await (
      await w.as("managerA")
    ).post(`/api/v1/profile-items/${plainHealthId}/consent-review`, {
      decision: "confirm_basis",
      basisNote: "Căn cứ giả lập đủ dài",
      version: 1,
    });
    expect(res.statusCode).toBe(409);
    expect(
      (
        await (
          await w.as("leadSpecialist")
        ).post(`/api/v1/profile-items/${essentialId}/consent-review`, { decision: "hide", version: 2 })
      ).statusCode,
    ).toBe(404);
  });

  it("confirm_basis (note 10–300): teacher sees the minimum with 'Cần rà soát', no details; audited", async () => {
    const m = await w.as("managerA");
    const url = `/api/v1/profile-items/${essentialId}/consent-review`;
    const v = (await items("managerA")).find((i) => i.id === essentialId)!.version;
    expect((await m.post(url, { decision: "confirm_basis", version: v })).statusCode).toBe(400);
    const ok = await m.post(url, {
      decision: "confirm_basis",
      basisNote: "Căn cứ an toàn đã xác nhận (GIẢ LẬP)",
      version: v,
    });
    expect(ok.statusCode, ok.body).toBe(200);
    const t = (await items("teacherA")).find((i) => i.id === essentialId);
    expect(t).toMatchObject({
      content: "Dị ứng đậu phộng (GIẢ LẬP)",
      needsReview: true,
      essentialSafety: true,
    });
    expect(t).not.toHaveProperty("details");
    expect(
      await auditRows(admin, w.org.orgId, "student.profile.consent_review_decided", world.studentId),
    ).toHaveLength(1);
    // A decided review cannot be decided again.
    expect((await m.post(url, { decision: "hide", version: v + 1 })).statusCode).toBe(409);
  });

  it("hide: closed_hidden, invisible to the teacher, row kept (no automatic deletion)", async () => {
    const m = await w.as("managerA");
    const ok = await m.post(`/api/v1/profile-items/${plainHealthId}/consent-review`, {
      decision: "hide",
      version: 1,
    });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json().reviewStatus).toBe("closed_hidden");
    expect((await items("teacherA")).map((i) => i.id)).not.toContain(plainHealthId);
    expect(
      await admin
        .selectFrom("student_profile_items")
        .select("id")
        .where("id", "=", plainHealthId)
        .executeTakeFirst(),
    ).toBeDefined();
  });
});
