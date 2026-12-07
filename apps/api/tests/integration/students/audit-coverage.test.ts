import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STUDENT_AUDIT_ACTIONS, VIEW_MARK_WINDOW_MS } from "../../../src/modules/students/index.ts";
import { dbAs } from "../../support/db.ts";
import { createStudentWorld, type StudentWorld } from "../../support/students-fixtures.ts";
import { us1World, type Us1World } from "../../support/us1.ts";

// T143 (US9, TC-14, FR-074, FR-075, SC-005, FR-062): S1–S2 views are aggregated per 15 minutes; S3 content views and
// file downloads are logged EVERY time; every event about the child carries actor, target, outcome, time and the
// branch at the time; no event contains child content.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;

const count = async (action: string) =>
  (
    await admin
      .selectFrom("audit_events")
      .select("id")
      .where("organization_id", "=", w.org.orgId)
      .where("target_id", "=", world.studentId)
      .where("action", "=", action)
      .execute()
  ).length;

beforeAll(async () => {
  w = await us1World(admin, appDb, "PhuAudit");
  world = await createStudentWorld(admin, w.org, w.staff);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("audit coverage of child access", () => {
  it("S1–S2 views: one event per (user, child, section) per 15 minutes", async () => {
    const owner = await w.as("owner");
    for (let i = 0; i < 3; i++)
      expect((await owner.get(`/api/v1/students/${world.studentId}`)).statusCode).toBe(200);
    for (let i = 0; i < 2; i++)
      expect((await owner.get(`/api/v1/students/${world.studentId}/guardians`)).statusCode).toBe(200);
    expect(await count("student.viewed")).toBe(1);
    const sections = await count("student.section.viewed");
    expect(sections).toBe(1);
    w.env.clock.advance(VIEW_MARK_WINDOW_MS);
    expect((await owner.get(`/api/v1/students/${world.studentId}`)).statusCode).toBe(200);
    expect(await count("student.viewed")).toBe(2);
  });

  it("S3 content views and file downloads are logged every time", async () => {
    const lead = await w.as("leadSpecialist");
    for (let i = 0; i < 3; i++)
      expect((await lead.get(`/api/v1/external-assessments/${world.assessmentId}`)).statusCode).toBe(200);
    expect(await count("student.s3.content_viewed")).toBe(3);
    const owner = await w.as("owner");
    for (let i = 0; i < 2; i++)
      expect((await owner.get(`/api/v1/student-documents/${world.s1DocumentId}/download`)).statusCode).toBe(
        302,
      );
    expect(await count("student.document.downloaded")).toBe(2);
  });

  it("every event about the child has the required fields and no child content", async () => {
    const child = await admin
      .selectFrom("students")
      .select(["full_name", "student_code"])
      .where("id", "=", world.studentId)
      .executeTakeFirstOrThrow();
    const rows = await admin
      .selectFrom("audit_events")
      .selectAll()
      .where("organization_id", "=", w.org.orgId)
      .where("target_id", "=", world.studentId)
      .execute();
    expect(rows.length).toBeGreaterThanOrEqual(7);
    for (const e of rows) {
      expect(e.target_type).toBe("student");
      expect(e.actor_type).toBe("user");
      expect(e.actor_user_id).toMatch(/^[0-9a-f-]{36}$/);
      expect(["success", "denied", "failure"]).toContain(e.outcome);
      expect(e.created_at).toBeInstanceOf(Date);
      if (e.action !== "access.denied") expect(e.branch_id, e.action).toBe(w.org.branchA);
      const text = JSON.stringify({ before: e.before, after: e.after, reason: e.reason });
      expect(text).not.toContain(child.full_name);
      expect(text).not.toContain(child.student_code);
      expect(text).not.toContain("GIẢ LẬP");
    }
  });

  it("the catalog covers every FR-074 action family", () => {
    const required = [
      "student.created",
      "student.updated",
      "student.status_changed",
      "student.merged",
      "student.deleted",
      "guardian.relationship.created",
      "guardian.relationship.updated",
      "guardian.relationship.ended",
      "guardian.relationship.restricted",
      "guardian.relationship.verified",
      "guardian.relationship.unverified",
      "guardian.link.created",
      "guardian.link.verified",
      "guardian.link.rejected",
      "guardian.link.revoked",
      "student.assignment.started",
      "student.assignment.ended",
      "student.s3.created",
      "student.s3.verified",
      "student.s3.corrected",
      "student.s3.superseded",
      "student.s3.content_viewed",
      "student.s3.access_opened",
      "student.document.uploaded",
      "student.document.downloaded",
      "student.document.deleted",
      "transfer.requested",
      "transfer.accepted",
      "transfer.cancelled",
      "export.student_bundle_requested",
    ];
    for (const a of required) expect(STUDENT_AUDIT_ACTIONS as readonly string[], a).toContain(a);
  });
});
