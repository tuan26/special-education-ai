import { TimelinePage } from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { createStudentWorld, type StudentWorld } from "../../support/students-fixtures.ts";
import { us1World, type Us1World } from "../../support/us1.ts";
import { TIMELINE_TYPES_002 } from "../../../src/modules/students/index.ts";

// T138 + T139 (FR-045 → FR-049, US8): ordered by occurred-on date with the recorded-at date shown; a teacher never sees
// S3M / S2-GĐ / S1 events (no title, no count); teacher milestones carry N3; revising keeps history (new event, old
// one unchanged); filters by type, period, domain; every FR-046 category is registered. Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;
let milestoneId: string;

beforeAll(async () => {
  w = await us1World(admin, appDb, "DongThoiGian");
  world = await createStudentWorld(admin, w.org, w.staff);
  const sp = await w.as("leadSpecialist");
  // S3M (external record), S2-GĐ (family item), S2 (domain) events.
  const ea = await sp.post(`/api/v1/students/${world.studentId}/external-assessments`, {
    recordType: "developmental_assessment",
    facilityName: "Phòng khám DTG (GIẢ LẬP)",
    facilityType: "clinic",
    examinedOn: "2026-03-01",
    providedBy: "guardian",
    content: { verbatimResult: "Kết quả DTG (GIẢ LẬP)" },
  });
  expect(ea.statusCode, ea.body).toBe(201);
  await sp.post(`/api/v1/students/${world.studentId}/profile-items`, {
    kind: "environment_factor",
    category: "family_context",
    content: "Gia đình DTG (GIẢ LẬP)",
    sourceCode: "N4_PARENT_REPORTED",
  });
  await sp.put(`/api/v1/students/${world.studentId}/development-profile/SENSORY`, {
    dataState: "has_data",
    currentDescription: "Nhạy âm thanh (GIẢ LẬP)",
    sourceCode: "N5_SPECIALIST_JUDGEMENT",
    recordedOn: "2026-04-01",
    version: 0,
  });
  await admin
    .insertInto("timeline_events")
    .values({
      id: crypto.randomUUID(),
      organization_id: w.org.orgId,
      student_id: world.studentId,
      event_type: "student.consent.withdrawn",
      owner_feature: "002",
      occurred_on: "2026-05-01",
      sensitivity: "S1",
      source_code: "SYSTEM",
      summary_key: "timeline.student.consent.withdrawn",
      summary_params: JSON.stringify({ purposeCode: "M3_CHILD_PHOTO" }),
      ref_type: "consent_record",
      ref_id: world.consentRecordId,
    })
    .execute();
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const page = async (role: "teacherA" | "leadSpecialist" | "owner", q = "") => {
  const res = await (await w.as(role)).get(`/api/v1/students/${world.studentId}/timeline${q}`);
  expect(res.statusCode, res.body).toBe(200);
  return TimelinePage.parse(res.json());
};

describe("timeline (T138)", () => {
  it("every FR-046 category is registered", () => {
    const types = TIMELINE_TYPES_002.map((t) => t.type);
    for (const t of [
      "student.profile.created",
      "student.enrollment.status_changed",
      "student.branch.transferred",
      "student.assignment.started",
      "student.assignment.ended",
      "student.assessment.added",
      "student.assessment.verified",
      "student.assessment.corrected",
      "student.assessment.superseded",
      "student.profile.updated",
      "student.document.added",
      "student.consent.recorded",
      "student.consent.withdrawn",
      "student.milestone.recorded",
    ])
      expect(types).toContain(t);
  });

  it("teacher milestone: N3, sentence shown; revising adds a new event and keeps the old one", async () => {
    const t = await w.as("teacherA");
    const m = await t.post(`/api/v1/students/${world.studentId}/profile-items`, {
      kind: "milestone",
      content: "Tự cầm thìa ăn (GIẢ LẬP)",
      occurredOn: "2026-06-10",
      domainCode: "SELF_CARE",
    });
    expect(m.statusCode, m.body).toBe(201);
    milestoneId = m.json().id;
    const p = await page("teacherA");
    const ev = p.items.find((i) => i.refId === milestoneId)!;
    expect(ev).toMatchObject({
      type: "student.milestone.recorded",
      source: "N3_TEACHER_OBSERVATION",
      milestoneText: "Tự cầm thìa ăn (GIẢ LẬP)",
    });
    expect(ev.actorName).toBeDefined();
    const before = await admin
      .selectFrom("timeline_events")
      .selectAll()
      .where("ref_id", "=", milestoneId)
      .execute();
    const upd = await t.patch(`/api/v1/profile-items/${milestoneId}`, {
      content: "Tự cầm thìa ăn hết bữa (GIẢ LẬP)",
      version: 1,
    });
    expect(upd.statusCode, upd.body).toBe(200);
    const after = await admin
      .selectFrom("timeline_events")
      .selectAll()
      .where("ref_id", "=", milestoneId)
      .orderBy("recorded_at")
      .execute();
    expect(after).toHaveLength(2);
    expect(after.map((e) => e.event_type).sort()).toEqual([
      "student.milestone.recorded",
      "student.milestone.revised",
    ]);
    expect(JSON.stringify(after.find((e) => e.id === before[0]!.id))).toBe(JSON.stringify(before[0])); // unchanged
  });

  it("teacher: no S3M / S2-GĐ / S1 events (not shown, not counted); specialist sees S3M + S2-GĐ; owner sees S1", async () => {
    const t = await page("teacherA", "?limit=100");
    const tTypes = new Set(t.items.map((i) => i.type));
    for (const hidden of [
      "student.assessment.added",
      "student.profile.family_updated",
      "student.consent.withdrawn",
    ])
      expect(tTypes.has(hidden), hidden).toBe(false);
    expect(t.nextCursor).toBeNull();
    const sp = new Set((await page("leadSpecialist", "?limit=100")).items.map((i) => i.type));
    expect(sp.has("student.assessment.added")).toBe(true);
    expect(sp.has("student.profile.family_updated")).toBe(true);
    const o = new Set((await page("owner", "?limit=100")).items.map((i) => i.type));
    expect(o.has("student.consent.withdrawn")).toBe(true);
    expect(JSON.stringify(await page("leadSpecialist", "?limit=100"))).not.toMatch(
      /Kết quả DTG|Gia đình DTG/,
    );
  });

  it("ordered by occurred-on (desc) with recorded-at; filters by type, period, domain; cursor paging", async () => {
    const all = (await page("leadSpecialist", "?limit=100")).items;
    const dates = all.map((i) => i.occurredOn);
    expect([...dates].sort().reverse()).toEqual(dates);
    expect(all.every((i) => !!i.recordedAt)).toBe(true);
    const ms = await page("leadSpecialist", "?types=student.milestone.recorded,student.milestone.revised");
    expect(ms.items.every((i) => i.type.startsWith("student.milestone."))).toBe(true);
    const period = await page("leadSpecialist", "?from=2026-04-01&to=2026-04-30");
    expect(period.items.length).toBeGreaterThan(0);
    expect(period.items.every((i) => i.occurredOn >= "2026-04-01" && i.occurredOn <= "2026-04-30")).toBe(
      true,
    );
    const dom = await page("leadSpecialist", "?domainCode=SELF_CARE");
    expect(dom.items.length).toBeGreaterThan(0);
    expect(dom.items.every((i) => i.domainCode === "SELF_CARE")).toBe(true);
    const p1 = await page("leadSpecialist", "?limit=2");
    expect(p1.items).toHaveLength(2);
    const p2 = await page("leadSpecialist", `?limit=2&cursor=${p1.nextCursor}`);
    expect(p2.items[0]!.id).not.toBe(p1.items[0]!.id);
  });

  it("unassigned teacher, parent → 404", async () => {
    for (const role of ["freeTeacher", "parent"] as const)
      expect(
        (await (await w.as(role)).get(`/api/v1/students/${world.studentId}/timeline`)).statusCode,
        role,
      ).toBe(404);
  });
});
