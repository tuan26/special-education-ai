import { type Kysely, sql } from "kysely";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../src/db/context.ts";
import type { DB } from "../../src/db/types.ts";
import { dbAs } from "../support/db.ts";
import { createOrg, type OrgFixture } from "../support/fixtures.ts";
import {
  createStaff,
  createStudentWorld,
  openSensitiveSession,
  type StaffFixture,
  type StudentWorld,
} from "../support/students-fixtures.ts";

// T015: TC-21, FR-033b, SC-014, data-model.md §3.2 — S3 content is unreadable at the DATA layer without a lead
// specialist assignment or a valid "access with reason" session, even when the application layer is bypassed.
const admin = dbAs("admin");
const appUser = dbAs("app_user");
let org: OrgFixture;
let staff: StaffFixture;
let w: StudentWorld;
let other: string;

beforeAll(async () => {
  org = await createOrg(admin, "S3Direct");
  staff = await createStaff(admin, org, "S3Direct");
  w = await createStudentWorld(admin, org, staff);
  other = (await createStudentWorld(admin, org, staff)).studentId;
});
afterAll(async () => Promise.all([admin.destroy(), appUser.destroy()]));

type Role = "owner" | "branch_manager" | "specialist" | "teacher" | "admin_staff" | "parent";
const ctx = (userId: string, activeRole: Role) => ({ organizationId: org.orgId, userId, activeRole });

async function s3Counts(db: Kysely<DB>) {
  const n = async (q: ReturnType<typeof sql<{ n: string }>>) => Number((await q.execute(db)).rows[0]!.n);
  return {
    contents: await n(
      sql<{
        n: string;
      }>`select count(*)::text as n from external_assessment_contents where student_id = ${w.studentId}`,
    ),
    eaDocs: await n(
      sql<{
        n: string;
      }>`select count(*)::text as n from external_assessment_documents where student_id = ${w.studentId}`,
    ),
    s3Docs: await n(
      sql<{
        n: string;
      }>`select count(*)::text as n from student_documents where student_id = ${w.studentId} and sensitivity = 'S3'`,
    ),
    meta: await n(
      sql<{
        n: string;
      }>`select count(*)::text as n from external_assessments where student_id = ${w.studentId}`,
    ),
  };
}

describe("S3 direct query (TC-21)", () => {
  it("owner and branch manager WITHOUT a reason session: metadata yes, content 0 rows", async () => {
    for (const c of [ctx(org.ownerUserId, "owner"), ctx(org.managerAUserId, "branch_manager")]) {
      const r = await withDbContext(appUser, c, (trx) => s3Counts(trx));
      expect(r, c.activeRole).toEqual({ contents: 0, eaDocs: 0, s3Docs: 0, meta: 1 });
    }
  });

  it("consulting specialist without a session, teacher, admin staff, unassigned specialist, parent: 0 content rows", async () => {
    for (const c of [
      ctx(staff.consultSpecialistUserId, "specialist"),
      ctx(org.teacherAUserId, "teacher"),
      ctx(staff.adminStaffUserId, "admin_staff"),
      ctx(staff.unassignedSpecialistUserId, "specialist"),
      ctx(staff.parentUserId, "parent"),
    ]) {
      const r = await withDbContext(appUser, c, (trx) => s3Counts(trx));
      expect(
        { contents: r.contents, eaDocs: r.eaDocs, s3Docs: r.s3Docs },
        `${c.userId} ${c.activeRole}`,
      ).toEqual({
        contents: 0,
        eaDocs: 0,
        s3Docs: 0,
      });
    }
  });

  it("lead specialist reads S3 content without a session", async () => {
    const r = await withDbContext(appUser, ctx(staff.leadSpecialistUserId, "specialist"), (trx) =>
      s3Counts(trx),
    );
    expect(r).toEqual({ contents: 1, eaDocs: 1, s3Docs: 1, meta: 1 });
  });

  it("a valid session opens S3 for that child only; expired or other-child sessions do not", async () => {
    await openSensitiveSession(admin, org, org.managerAUserId, w.studentId, "branch_manager");
    expect(
      await withDbContext(appUser, ctx(org.managerAUserId, "branch_manager"), (trx) => s3Counts(trx)),
    ).toEqual({
      contents: 1,
      eaDocs: 1,
      s3Docs: 1,
      meta: 1,
    });
    // Same person acting in another role does not inherit the session (role-bound).
    await openSensitiveSession(admin, org, org.ownerUserId, other, "owner");
    expect(
      (await withDbContext(appUser, ctx(org.ownerUserId, "owner"), (trx) => s3Counts(trx))).contents,
    ).toBe(0);
    await openSensitiveSession(admin, org, org.ownerUserId, w.studentId, "owner", { expired: true });
    expect(
      (await withDbContext(appUser, ctx(org.ownerUserId, "owner"), (trx) => s3Counts(trx))).contents,
    ).toBe(0);
    await openSensitiveSession(admin, org, staff.consultSpecialistUserId, w.studentId, "specialist");
    expect(
      (await withDbContext(appUser, ctx(staff.consultSpecialistUserId, "specialist"), (trx) => s3Counts(trx)))
        .contents,
    ).toBe(1);
  });

  it("owner without a session can CREATE an assessment + content but reads 0 content rows back (§3.2)", async () => {
    const assessmentId = uuidv7();
    const c = ctx(org.ownerUserId, "owner");
    await admin
      .updateTable("sensitive_access_sessions")
      .set({ ended_at: new Date(), end_reason: "left" })
      .where("user_id", "=", org.ownerUserId)
      .where("ended_at", "is", null)
      .execute();
    await withDbContext(appUser, c, async (trx) => {
      await trx
        .insertInto("external_assessments")
        .values({
          id: assessmentId,
          organization_id: org.orgId,
          student_id: w.studentId,
          record_type: "specialty_assessment",
          specialty: "hearing",
          facility_name: "Phòng khám Mẫu (GIẢ LẬP)",
          facility_type: "clinic",
          examined_on: "2025-07-01",
          provided_by: "facility_direct",
          created_by: org.ownerUserId,
        })
        .execute();
      // No RETURNING: the writer has S3M only.
      await trx
        .insertInto("external_assessment_contents")
        .values({
          assessment_id: assessmentId,
          organization_id: org.orgId,
          student_id: w.studentId,
          verbatim_result: "Nguyên văn do chủ trung tâm nhập (GIẢ LẬP)",
        })
        .execute();
      const back = await trx
        .selectFrom("external_assessment_contents")
        .select("assessment_id")
        .where("assessment_id", "=", assessmentId)
        .execute();
      expect(back).toHaveLength(0);
    });
    const stored = await admin
      .selectFrom("external_assessment_contents")
      .select("verbatim_result")
      .where("assessment_id", "=", assessmentId)
      .executeTakeFirst();
    expect(stored?.verbatim_result).toContain("chủ trung tâm");
  });

  it("content INSERT is refused for someone without S3M or for an assessment created by someone else", async () => {
    const insertContent = (c: ReturnType<typeof ctx>, assessmentId: string) =>
      withDbContext(appUser, c, (trx) =>
        trx
          .insertInto("external_assessment_contents")
          .values({
            assessment_id: assessmentId,
            organization_id: org.orgId,
            student_id: w.studentId,
            verbatim_result: "Không được ghi (GIẢ LẬP)",
          })
          .execute(),
      );
    // An assessment with no content yet, created by the lead specialist.
    const foreign = uuidv7();
    await admin
      .insertInto("external_assessments")
      .values({
        id: foreign,
        organization_id: org.orgId,
        student_id: w.studentId,
        record_type: "other",
        facility_name: "Cơ sở khác (GIẢ LẬP)",
        facility_type: "other",
        examined_on: "2025-07-02",
        provided_by: "guardian",
        created_by: staff.leadSpecialistUserId,
      })
      .execute();
    await expect(insertContent(ctx(org.teacherAUserId, "teacher"), foreign)).rejects.toThrow(
      /row-level security/,
    );
    await expect(insertContent(ctx(staff.adminStaffUserId, "admin_staff"), foreign)).rejects.toThrow(
      /row-level security/,
    );
    await expect(insertContent(ctx(org.managerAUserId, "branch_manager"), foreign)).rejects.toThrow(
      /row-level security/,
    );
    // Teachers / admin staff cannot even create the S3M parent row.
    await expect(
      withDbContext(appUser, ctx(org.teacherAUserId, "teacher"), (trx) =>
        trx
          .insertInto("external_assessments")
          .values({
            id: uuidv7(),
            organization_id: org.orgId,
            student_id: w.studentId,
            record_type: "other",
            facility_name: "Cơ sở (GIẢ LẬP)",
            facility_type: "other",
            examined_on: "2025-07-02",
            provided_by: "guardian",
            created_by: org.teacherAUserId,
          })
          .execute(),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("an S3 student document can be uploaded by an S3M holder but not read back without S3", async () => {
    const fileId = uuidv7();
    await admin
      .insertInto("file_objects")
      .values({
        id: fileId,
        organization_id: org.orgId,
        storage_key: `org/${org.orgId}/quarantine/${fileId}`,
        purpose: "student_document",
        content_type: "application/pdf",
        size_bytes: 1,
        sha256: Buffer.alloc(32),
        created_by: org.managerAUserId,
        scan_status: "pending",
        quarantined: true,
      })
      .execute();
    const docId = uuidv7();
    await admin
      .updateTable("sensitive_access_sessions")
      .set({ ended_at: new Date(), end_reason: "left" })
      .where("user_id", "=", org.managerAUserId)
      .where("ended_at", "is", null)
      .execute();
    await withDbContext(appUser, ctx(org.managerAUserId, "branch_manager"), async (trx) => {
      await trx
        .insertInto("student_documents")
        .values({
          id: docId,
          organization_id: org.orgId,
          student_id: w.studentId,
          doc_type: "other_medical",
          file_object_id: fileId,
          display_name: "Tài liệu y tế (GIẢ LẬP).pdf",
          uploaded_by: org.managerAUserId,
        })
        .execute();
      expect(
        await trx.selectFrom("student_documents").select("id").where("id", "=", docId).execute(),
      ).toHaveLength(0);
    });
  });
});
