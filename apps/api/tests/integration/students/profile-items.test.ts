import { ProfileItemsResponse, ProfileItemView } from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { createStudentWorld, type StudentWorld } from "../../support/students-fixtures.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";

// T100 (FR-039 → FR-040b, FR-043, FR-044, FR-047, FR-025a): `details` checked per kind; `sensitivity` generated (S2-GĐ
// for family context / home routine and unshared family priorities); a teacher's quick add = 1 text field with
// "Giáo viên quan sát" by default and only the quick kinds; section states incl. "Không có lưu ý"; no hard delete
// (end = "không còn đúng"); teachers never see S2-GĐ (not even the section); M2 needed for a safety note with health
// content. Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;

beforeAll(async () => {
  w = await us1World(admin, appDb, "MucHoSo");
  world = await createStudentWorld(admin, w.org, w.staff);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const add = async (
  role: "leadSpecialist" | "teacherA" | "owner" | "adminStaff",
  body: Record<string, unknown>,
) => (await w.as(role)).post(`/api/v1/students/${world.studentId}/profile-items`, body);
const list = async (role: "leadSpecialist" | "teacherA" | "owner", q = "") =>
  ProfileItemsResponse.parse(
    (await (await w.as(role)).get(`/api/v1/students/${world.studentId}/profile-items${q}`)).json(),
  );

describe("structured profile items (T100)", () => {
  it("teacher quick add: one text field, source N3 by default, only quick kinds", async () => {
    const res = await add("teacherA", { kind: "interest", content: "Thích xe lửa (GIẢ LẬP)" });
    expect(res.statusCode, res.body).toBe(201);
    const item = ProfileItemView.parse(res.json());
    expect(item).toMatchObject({
      kind: "interest",
      sourceCode: "N3_TEACHER_OBSERVATION",
      status: "active",
      version: 1,
    });
    expect(await auditRows(admin, w.org.orgId, "student.profile.item_added", world.studentId)).toHaveLength(
      1,
    );
    // Another source, or a non-quick kind → refused.
    expect(
      (await add("teacherA", { kind: "strength", content: "x", sourceCode: "N4_PARENT_REPORTED" }))
        .statusCode,
    ).toBe(400);
    for (const kind of ["support_need", "safety_note", "family_priority", "environment_factor"])
      expect((await add("teacherA", { kind, content: "Không được (GIẢ LẬP)" })).statusCode, kind).toBe(404);
    // Milestone: one sentence (≤ 200), occurred-on date, timeline milestone event (S2).
    const m = await add("teacherA", {
      kind: "milestone",
      content: "Lần đầu tự nói 'chào cô' (GIẢ LẬP)",
      occurredOn: "2026-11-20",
      domainCode: "COMMUNICATION",
    });
    expect(m.statusCode, m.body).toBe(201);
    expect((await add("teacherA", { kind: "milestone", content: "x".repeat(201) })).statusCode).toBe(400);
    const ev = await admin
      .selectFrom("timeline_events")
      .select(["event_type", "sensitivity", "occurred_on", "source_code"])
      .where("ref_id", "=", m.json().id)
      .executeTakeFirstOrThrow();
    expect(ev).toMatchObject({
      event_type: "student.milestone.recorded",
      sensitivity: "S2",
      source_code: "N3_TEACHER_OBSERVATION",
    });
  });

  it("owner and admin staff cannot add items (managers read; only assigned staff write)", async () => {
    expect(
      (await add("owner", { kind: "strength", content: "x", sourceCode: "N5_SPECIALIST_JUDGEMENT" }))
        .statusCode,
    ).toBe(404);
    expect(
      (await add("adminStaff", { kind: "strength", content: "x", sourceCode: "N5_SPECIALIST_JUDGEMENT" }))
        .statusCode,
    ).toBe(404);
  });

  it("specialist: source mandatory; details checked per kind; category per kind", async () => {
    expect(
      (await add("leadSpecialist", { kind: "strength", content: "Nhớ đường (GIẢ LẬP)" })).statusCode,
    ).toBe(400);
    const badDetails = await add("leadSpecialist", {
      kind: "interest",
      content: "Thích nhạc (GIẢ LẬP)",
      sourceCode: "N4_PARENT_REPORTED",
      details: { rank: 1 },
    });
    expect(badDetails.statusCode).toBe(400);
    expect(badDetails.json().errors[0].path).toBe("details");
    expect(
      (
        await add("leadSpecialist", {
          kind: "strength",
          content: "x",
          sourceCode: "N5_SPECIALIST_JUDGEMENT",
          details: { level: "likes" },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await add("leadSpecialist", {
          kind: "interest",
          content: "x",
          sourceCode: "N5_SPECIALIST_JUDGEMENT",
          category: "family_context",
        })
      ).statusCode,
    ).toBe(400);
    const ok = await add("leadSpecialist", {
      kind: "interest",
      content: "Thích nhạc (GIẢ LẬP)",
      category: "sensory",
      sourceCode: "N4_PARENT_REPORTED",
      details: { level: "very_much", usedAsReward: true },
    });
    expect(ok.statusCode, ok.body).toBe(201);
    expect(ok.json().details).toEqual({ level: "very_much", usedAsReward: true });
  });

  it("S2-GĐ generated: family context + unshared family priority invisible to the teacher (no section either)", async () => {
    const env = await add("leadSpecialist", {
      kind: "environment_factor",
      category: "home_routine",
      content: "Ngủ trưa muộn ở nhà (GIẢ LẬP)",
      sourceCode: "N4_PARENT_REPORTED",
    });
    expect(env.statusCode, env.body).toBe(201);
    const trig = await add("leadSpecialist", {
      kind: "environment_factor",
      category: "triggers",
      content: "Tiếng máy sấy (GIẢ LẬP)",
      sourceCode: "N4_PARENT_REPORTED",
    });
    const prio = await add("leadSpecialist", {
      kind: "family_priority",
      content: "Mong con tự đi vệ sinh (GIẢ LẬP)",
      sourceCode: "N4_PARENT_REPORTED",
      details: { rank: 1 },
    });
    expect(prio.statusCode, prio.body).toBe(201);
    const rows = await admin
      .selectFrom("student_profile_items")
      .select(["id", "sensitivity"])
      .where("id", "in", [env.json().id, trig.json().id, prio.json().id])
      .execute();
    const sens = Object.fromEntries(rows.map((r) => [r.id, r.sensitivity]));
    expect(sens[env.json().id]).toBe("S2F");
    expect(sens[trig.json().id]).toBe("S2");
    expect(sens[prio.json().id]).toBe("S2F");
    const t = await list("teacherA");
    const ids = t.items.map((i) => i.id);
    expect(ids).toContain(trig.json().id);
    expect(ids).not.toContain(env.json().id);
    expect(ids).not.toContain(prio.json().id);
    expect(t.sections.map((s) => s.sectionCode)).not.toContain("family_priorities");
    expect(JSON.stringify(t)).not.toMatch(/Ngủ trưa|Mong con/);
    const sp = await list("leadSpecialist");
    expect(sp.items.find((i) => i.id === prio.json().id)).toMatchObject({
      familySensitive: true,
      sharedWithTeachers: false,
    });
    expect(sp.sections.map((s) => s.sectionCode)).toContain("family_priorities");
    // Family timeline event is S2-GĐ.
    const ev = await admin
      .selectFrom("timeline_events")
      .select("sensitivity")
      .where("ref_id", "=", prio.json().id)
      .executeTakeFirstOrThrow();
    expect(ev.sensitivity).toBe("S2F");
  });

  it("share a family priority with teachers: lead specialist or manager; then visible to the teacher", async () => {
    const sp = await list("leadSpecialist");
    const prio = sp.items.find((i) => i.kind === "family_priority")!;
    expect(
      (
        await (
          await w.as("teacherA")
        ).post(`/api/v1/profile-items/${prio.id}/share-with-teachers`, {
          shared: true,
          version: prio.version,
        })
      ).statusCode,
    ).toBe(404);
    const res = await (
      await w.as("managerA")
    ).post(`/api/v1/profile-items/${prio.id}/share-with-teachers`, {
      shared: true,
      version: prio.version,
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ sharedWithTeachers: true });
    expect((await list("teacherA")).items.map((i) => i.id)).toContain(prio.id);
    expect(
      await auditRows(admin, w.org.orgId, "student.profile.family_priority_shared", world.studentId),
    ).toHaveLength(1);
  });

  it("safety note without health content needs M1 only (M2 case: essential-safety.test.ts)", async () => {
    const plain = await add("leadSpecialist", {
      kind: "safety_note",
      content: "Cần báo trước khi chuyển hoạt động (GIẢ LẬP)",
      sourceCode: "N5_SPECIALIST_JUDGEMENT",
    });
    expect(plain.statusCode, plain.body).toBe(201);
  });

  it("section states: explicit, 'Không có lưu ý' only for safety notes, has_data derived from active items", async () => {
    const sp = await w.as("leadSpecialist");
    const put = (code: string, state: string) =>
      sp.put(`/api/v1/students/${world.studentId}/profile-sections/${code}`, { state });
    expect((await put("motivators", "none_confirmed")).statusCode).toBe(400);
    expect((await put("motivators", "has_data")).statusCode).toBe(400);
    const ok = await put("motivators", "unknown");
    expect(ok.statusCode, ok.body).toBe(200);
    // Safety notes have active items → cannot confirm "Không có lưu ý".
    expect((await put("safety_notes", "none_confirmed")).statusCode).toBe(409);
    expect((await put("not_a_section", "unknown")).statusCode).toBe(404);
    const t = await (
      await w.as("teacherA")
    ).put(`/api/v1/students/${world.studentId}/profile-sections/motivators`, { state: "no_data" });
    expect(t.statusCode).toBe(404);
    const sections = Object.fromEntries(
      (await list("leadSpecialist")).sections.map((s) => [s.sectionCode, s.state]),
    );
    expect(sections).toMatchObject({
      motivators: "unknown",
      interests: "has_data",
      safety_notes: "has_data",
      applied_approaches: "no_data",
    });
    expect(
      await auditRows(admin, w.org.orgId, "student.profile.section_state_set", world.studentId),
    ).toHaveLength(1);
  });

  it("update with optimistic lock, end instead of delete; teacher edits only own quick items", async () => {
    const sp = await w.as("leadSpecialist");
    const interest = (await list("leadSpecialist", "?kind=interest")).items.find((i) =>
      i.content.startsWith("Thích xe lửa"),
    )!;
    // Teacher's own item: allowed.
    const t = await w.as("teacherA");
    const upd = await t.patch(`/api/v1/profile-items/${interest.id}`, {
      content: "Rất thích xe lửa (GIẢ LẬP)",
      version: interest.version,
    });
    expect(upd.statusCode, upd.body).toBe(200);
    expect(upd.json().version).toBe(2);
    expect(
      (await t.patch(`/api/v1/profile-items/${interest.id}`, { content: "x", version: 1 })).statusCode,
    ).toBe(409);
    // Teacher cannot edit the specialist's item.
    const music = (await list("leadSpecialist", "?kind=interest")).items.find((i) =>
      i.content.startsWith("Thích nhạc"),
    )!;
    expect(
      (await t.patch(`/api/v1/profile-items/${music.id}`, { content: "x", version: music.version }))
        .statusCode,
    ).toBe(404);
    const end = await sp.post(`/api/v1/profile-items/${music.id}/end`, { version: music.version });
    expect(end.statusCode, end.body).toBe(200);
    expect(end.json().status).toBe("ended");
    expect(
      (await sp.post(`/api/v1/profile-items/${music.id}/end`, { version: end.json().version })).statusCode,
    ).toBe(409);
    // Still stored (no hard delete) and listed with status=ended.
    expect((await list("leadSpecialist", "?status=ended")).items.map((i) => i.id)).toContain(music.id);
    expect(
      await admin
        .selectFrom("student_profile_items")
        .select("id")
        .where("id", "=", music.id)
        .executeTakeFirst(),
    ).toBeDefined();
    // No DELETE route exists.
    expect(
      (await sp.request({ method: "DELETE", url: `/api/v1/profile-items/${music.id}` })).statusCode,
    ).toBe(404);
  });

  it("revisions: every save stored; history + field diff (thêm/bớt/sửa); S2-GĐ revisions hidden from teachers", async () => {
    const interest = (await list("leadSpecialist", "?kind=interest")).items.find((i) =>
      i.content.includes("xe lửa"),
    )!;
    const res = await (
      await w.as("teacherA")
    ).get(`/api/v1/students/${world.studentId}/revisions?targetType=profile_item&targetId=${interest.id}`);
    expect(res.statusCode, res.body).toBe(200);
    const items = res.json().items;
    expect(items.map((r: { revisionNo: number }) => r.revisionNo)).toEqual([2, 1]);
    expect(items[0].diff).toEqual([{ field: "content", change: "changed" }]);
    expect(items[1].diff.map((d: { field: string }) => d.field)).toContain("content");
    const prio = (await list("leadSpecialist", "?status=all")).items.find((i) =>
      i.content.startsWith("Ngủ trưa"),
    )!;
    const hidden = await (
      await w.as("teacherA")
    ).get(`/api/v1/students/${world.studentId}/revisions?targetType=profile_item&targetId=${prio.id}`);
    expect(hidden.json().items).toEqual([]);
    const shown = await (
      await w.as("leadSpecialist")
    ).get(`/api/v1/students/${world.studentId}/revisions?targetType=profile_item&targetId=${prio.id}`);
    expect(shown.json().items).toHaveLength(1);
  });
});
