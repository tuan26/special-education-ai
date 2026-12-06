import type { Transaction } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../../src/db/context.ts";
import type { DB } from "../../../src/db/types.ts";
import { dbAs } from "../../support/db.ts";
import {
  createStudentWorld,
  openSensitiveSession,
  type StudentWorld,
} from "../../support/students-fixtures.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";

// T087 (TC-04, TC-08, FR-034 → FR-037): second-person verification, unverifiable, immutability after verification
// (UPDATE blocked by the trigger), correction (new record, reason, keeps the old one, revokes shared recommendations),
// supersede (new record replaces a verified one), summary from verified records only. Synthetic data (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;

const create = async (role: "leadSpecialist" | "owner", over: Record<string, unknown> = {}) => {
  const res = await (
    await w.as(role)
  ).post(`/api/v1/students/${world.studentId}/external-assessments`, {
    recordType: "specialty_assessment",
    specialty: "language",
    facilityName: "Trung tâm đánh giá Mẫu (GIẢ LẬP)",
    facilityType: "assessment_center",
    examinedOn: "2023-04-01",
    providedBy: "facility_direct",
    content: {
      verbatimResult: "Kết quả 2023 (GIẢ LẬP)",
      recommendationsOriginal: "Khuyến nghị 2023 (GIẢ LẬP)",
    },
    ...over,
  });
  expect(res.statusCode, res.body).toBe(201);
  return res.json() as { id: string; version: number };
};

beforeAll(async () => {
  w = await us1World(admin, appDb, "ToanVen");
  world = await createStudentWorld(admin, w.org, w.staff);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("verification (FR-034, FR-035)", () => {
  it("the creator cannot verify their own record (second verifier on by default) → 403", async () => {
    const a = await create("leadSpecialist");
    const res = await (
      await w.as("leadSpecialist")
    ).post(`/api/v1/external-assessments/${a.id}/verify`, {
      documentType: "original",
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe("second_verifier_required");
  });

  it("owner verifies only with a reason session (S3); branch manager never (matrix)", async () => {
    const a = await create("leadSpecialist");
    const owner = await w.as("owner");
    expect(
      (await owner.post(`/api/v1/external-assessments/${a.id}/verify`, { documentType: "original" }))
        .statusCode,
    ).toBe(404);
    await openSensitiveSession(admin, w.org, w.org.ownerUserId, world.studentId, "owner");
    const ok = await owner.post(`/api/v1/external-assessments/${a.id}/verify`, {
      documentType: "certified_copy",
      note: "Đã đối chiếu bản sao có xác nhận",
    });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json()).toMatchObject({
      verificationStatus: "verified",
      verificationDocumentType: "certified_copy",
    });
    expect(await auditRows(admin, w.org.orgId, "student.s3.verified", world.studentId)).toHaveLength(1);
    // Already decided → 409.
    const again = await owner.post(`/api/v1/external-assessments/${a.id}/verify`, {
      documentType: "original",
    });
    expect(again.statusCode).toBe(409);
    await openSensitiveSession(admin, w.org, w.org.managerAUserId, world.studentId, "branch_manager");
    const b = await create("owner");
    expect(
      (
        await (
          await w.as("managerA")
        ).post(`/api/v1/external-assessments/${b.id}/verify`, { documentType: "original" })
      ).statusCode,
    ).toBe(404);
  });

  it("lead specialist verifies a record created by someone else; unverifiable needs a note", async () => {
    const a = await create("owner");
    const sp = await w.as("leadSpecialist");
    expect((await sp.post(`/api/v1/external-assessments/${a.id}/unverifiable`, {})).statusCode).toBe(400);
    const res = await sp.post(`/api/v1/external-assessments/${a.id}/unverifiable`, {
      note: "Không có bản gốc",
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().verificationStatus).toBe("unverifiable");
  });
});

describe("immutability, correction, supersede (FR-036, FR-037)", () => {
  it("a verified record and its content cannot be changed, even directly in the database", async () => {
    const appSpecialist = <T>(fn: (trx: Transaction<DB>) => Promise<T>) =>
      withDbContext(
        appDb,
        { organizationId: w.org.orgId, userId: w.staff.leadSpecialistUserId, activeRole: "specialist" },
        fn,
      );
    await expect(
      appSpecialist((trx) =>
        trx
          .updateTable("external_assessment_contents")
          .set({ verbatim_result: "Sửa trái phép" })
          .where("assessment_id", "=", world.assessmentId)
          .execute(),
      ),
    ).rejects.toThrow(/immutable/);
    await expect(
      appSpecialist((trx) =>
        trx
          .updateTable("external_assessments")
          .set({ facility_name: "Sửa trái phép" })
          .where("id", "=", world.assessmentId)
          .execute(),
      ),
    ).rejects.toThrow(/immutable/);
  });

  it("correction: new unverified record with reason, old kept, shared recommendation revoked (source_corrected)", async () => {
    const sp = await w.as("leadSpecialist");
    const res = await sp.post(`/api/v1/external-assessments/${world.assessmentId}/corrections`, {
      reason: "Chép nhầm một dòng",
      content: { verbatimResult: "Kết quả đã đính chính (GIẢ LẬP)" },
    });
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json()).toMatchObject({ verificationStatus: "unverified", correctsId: world.assessmentId });
    const old = await admin
      .selectFrom("external_assessments")
      .select("verification_status")
      .where("id", "=", world.assessmentId)
      .executeTakeFirstOrThrow();
    expect(old.verification_status).toBe("verified");
    const recs = await admin
      .selectFrom("shared_recommendations")
      .select(["revoked_reason"])
      .where("assessment_id", "=", world.assessmentId)
      .execute();
    expect(recs.map((r) => r.revoked_reason)).toEqual(["source_corrected"]);
    const detail = await sp.get(`/api/v1/external-assessments/${res.json().id}`);
    expect(detail.json().content.correctionReason).toBe("Chép nhầm một dòng");
    expect(await auditRows(admin, w.org.orgId, "student.s3.corrected", world.studentId)).toHaveLength(1);
    // Summary keeps the verified original until the correction is verified.
    const list = (await sp.get(`/api/v1/students/${world.studentId}/external-assessments`)).json();
    expect(
      list.summary.find((s: { recordType: string }) => s.recordType === "developmental_assessment")
        .assessmentId,
    ).toBe(world.assessmentId);
    // Once the correction is verified (by another person), it replaces the original in the summary.
    await openSensitiveSession(admin, w.org, w.org.ownerUserId, world.studentId, "owner");
    expect(
      (
        await (
          await w.as("owner")
        ).post(`/api/v1/external-assessments/${res.json().id}/verify`, { documentType: "original" })
      ).statusCode,
    ).toBe(200);
    const list2 = (await sp.get(`/api/v1/students/${world.studentId}/external-assessments`)).json();
    expect(
      list2.summary.find((s: { recordType: string }) => s.recordType === "developmental_assessment")
        .assessmentId,
    ).toBe(res.json().id);
  });

  it("supersede: a new record replaces a VERIFIED one (old → superseded); an unverified one cannot be replaced", async () => {
    const a = await create("owner", { examinedOn: "2023-05-01" });
    const sp = await w.as("leadSpecialist");
    const bad = await sp.post(`/api/v1/students/${world.studentId}/external-assessments`, {
      recordType: "specialty_assessment",
      specialty: "language",
      facilityName: "Trung tâm đánh giá Mẫu (GIẢ LẬP)",
      facilityType: "assessment_center",
      examinedOn: "2025-04-01",
      providedBy: "guardian",
      content: { verbatimResult: "Kết quả 2025 (GIẢ LẬP)" },
      supersedesId: a.id,
    });
    expect(bad.statusCode).toBe(409);
    expect(
      (await sp.post(`/api/v1/external-assessments/${a.id}/verify`, { documentType: "original" })).statusCode,
    ).toBe(200);
    const res = await sp.post(`/api/v1/students/${world.studentId}/external-assessments`, {
      recordType: "specialty_assessment",
      specialty: "language",
      facilityName: "Trung tâm đánh giá Mẫu (GIẢ LẬP)",
      facilityType: "assessment_center",
      examinedOn: "2025-04-01",
      providedBy: "guardian",
      content: { verbatimResult: "Kết quả 2025 (GIẢ LẬP)" },
      supersedesId: a.id,
    });
    expect(res.statusCode, res.body).toBe(201);
    const old = await admin
      .selectFrom("external_assessments")
      .select(["verification_status", "superseded_by_id"])
      .where("id", "=", a.id)
      .executeTakeFirstOrThrow();
    expect(old).toEqual({ verification_status: "superseded", superseded_by_id: res.json().id });
    expect(await auditRows(admin, w.org.orgId, "student.s3.superseded", world.studentId)).toHaveLength(1);
  });
});
