import { sql } from "kysely";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { createOrg, type OrgFixture } from "../../support/fixtures.ts";
import { createStaff, insertStudent, type StaffFixture } from "../../support/students-fixtures.ts";

// Founder 2026-12-04 (timeline/audit): a correction keeps the trail (the original stays, linked), verified records
// are immutable, and the timeline stores only keys/codes/references — never free text — so erasing personal data
// (FR-064) never has to rewrite history rows. Synthetic data (GIẢ LẬP).
const admin = dbAs("admin");
let org: OrgFixture;
let staff: StaffFixture;
let studentId: string;
afterAll(() => admin.destroy());
beforeAll(async () => {
  org = await createOrg(admin, "Trail");
  staff = await createStaff(admin, org, "Trail");
  studentId = await insertStudent(admin, org, { label: "Dấu Vết" });
  await admin
    .insertInto("student_org_settings")
    .values({ organization_id: org.orgId, updated_by: org.ownerUserId })
    .onConflict((oc) => oc.column("organization_id").doNothing())
    .execute();
});
const fails = async (p: Promise<unknown>) => {
  try {
    await p;
    return "ok";
  } catch (e) {
    return String((e as Error).message);
  }
};
const assessment = (extra: Record<string, unknown> = {}) => ({
  id: uuidv7(),
  organization_id: org.orgId,
  student_id: studentId,
  record_type: "developmental_assessment" as const,
  facility_name: "Phòng khám giả lập",
  facility_type: "clinic" as const,
  examined_on: "2026-03-01",
  provided_by: "guardian" as const,
  created_by: staff.leadSpecialistUserId,
  ...extra,
});

describe("external assessments: correction keeps the trail", () => {
  it("verified → immutable; a correction is a NEW row (corrects_id + reason); the original is superseded, not changed", async () => {
    const a = assessment();
    await admin.insertInto("external_assessments").values(a).execute();
    await admin
      .updateTable("external_assessments")
      .set({
        verification_status: "verified",
        verified_by: staff.consultSpecialistUserId,
        verified_at: new Date(),
        verification_document_type: "original",
      })
      .where("id", "=", a.id)
      .execute();
    expect(
      await fails(
        admin
          .updateTable("external_assessments")
          .set({ facility_name: "Sửa thẳng" })
          .where("id", "=", a.id)
          .execute(),
      ),
    ).toMatch(/immutable/);
    // A correction without a reason is refused.
    expect(
      await fails(
        admin
          .insertInto("external_assessments")
          .values(assessment({ corrects_id: a.id }))
          .execute(),
      ),
    ).toMatch(/external_assessments_correction/);
    const b = assessment({
      corrects_id: a.id,
      correction_reason: "Sai ngày khám (GIẢ LẬP)",
      examined_on: "2026-03-02",
    });
    await admin.insertInto("external_assessments").values(b).execute();
    await admin
      .updateTable("external_assessments")
      .set({ verification_status: "superseded", superseded_by_id: b.id })
      .where("id", "=", a.id)
      .execute();
    expect(
      await fails(
        admin
          .updateTable("external_assessments")
          .set({ verification_status: "verified", superseded_by_id: null })
          .where("id", "=", a.id)
          .execute(),
      ),
    ).toMatch(/immutable/);
    const rows = await admin
      .selectFrom("external_assessments")
      .select([
        "id",
        "facility_name",
        "examined_on",
        "verification_status",
        "corrects_id",
        "superseded_by_id",
      ])
      .where("id", "in", [a.id, b.id])
      .execute();
    const orig = rows.find((r) => r.id === a.id)!;
    expect(orig.verification_status).toBe("superseded");
    expect(orig.superseded_by_id).toBe(b.id);
    expect(orig.facility_name).toBe("Phòng khám giả lập");
    expect(rows.find((r) => r.id === b.id)!.corrects_id).toBe(a.id);
  });

  it("prior educational assessments are append-only: corrections are new rows with a reason", async () => {
    const id = uuidv7();
    const base = {
      organization_id: org.orgId,
      student_id: studentId,
      assessor: "Giáo viên cũ (GIẢ LẬP)",
      assessed_on: "2026-01-10",
      summary: "Tóm tắt giả lập",
      created_by: staff.leadSpecialistUserId,
    };
    await admin
      .insertInto("prior_educational_assessments")
      .values({ id, ...base })
      .execute();
    expect(
      await fails(
        admin
          .updateTable("prior_educational_assessments")
          .set({ summary: "x" })
          .where("id", "=", id)
          .execute(),
      ),
    ).toMatch(/append-only/);
    expect(
      await fails(admin.deleteFrom("prior_educational_assessments").where("id", "=", id).execute()),
    ).toMatch(/append-only/);
    expect(
      await fails(
        admin
          .insertInto("prior_educational_assessments")
          .values({ id: uuidv7(), ...base, corrects_id: id })
          .execute(),
      ),
    ).toMatch(/prior_assessment_correction/);
    await admin
      .insertInto("prior_educational_assessments")
      .values({ id: uuidv7(), ...base, corrects_id: id, correction_reason: "Nhập nhầm (GIẢ LẬP)" })
      .execute();
  });
});

describe("timeline stores references, not content", () => {
  it("timeline_events has no free-text column: only ids, codes, keys, dates and code/number params", async () => {
    const cols = await sql<{ column_name: string; data_type: string }>`
      SELECT column_name, data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'timeline_events' ORDER BY column_name`.execute(admin);
    expect(cols.rows.map((c) => `${c.column_name}:${c.data_type}`)).toEqual([
      "actor_user_id:uuid",
      "domain_code:text",
      "event_type:text",
      "id:uuid",
      "occurred_on:date",
      "organization_id:uuid",
      "owner_feature:text",
      "recorded_at:timestamp with time zone",
      "ref_id:uuid",
      "ref_type:text",
      "sensitivity:text",
      "source_code:text",
      "student_id:uuid",
      "summary_key:text",
      "summary_params:jsonb",
    ]);
    // Every text column is constrained to a code/key pattern or a code table (no prose can be stored).
    const checks = await sql<{ def: string }>`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
      WHERE conrelid = 'timeline_events'::regclass`.execute(admin);
    const defs = checks.rows.map((r) => r.def).join("\n");
    for (const c of ["event_type", "owner_feature", "summary_key", "ref_type", "sensitivity"])
      expect(defs, c).toMatch(new RegExp(`\\(?${c}\\b`));
    expect(defs).toMatch(/source_code\) REFERENCES source_categories/);
    expect(defs).toMatch(/domain_code\) REFERENCES development_domains/);
  });
});
