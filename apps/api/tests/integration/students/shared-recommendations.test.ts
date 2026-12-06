import { createHash } from "node:crypto";
import { SharedRecommendation } from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { createStudentWorld, type StudentWorld } from "../../support/students-fixtures.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";

// T089 (TC-27, TC-33, FR-033c; founder FQ-7): only the lead specialist shares, only from a verified record; teachers
// see the text with "Theo [cơ sở], ngày" and never `source`; edit history; revoked on correction / supersede / M2
// withdrawal; missing confirmFaithful → 422; stale sourceVersion → 409 source_changed; source_version + SHA-256 of the
// original recommendations stored; S3M holders open the right source version. Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;
let assessmentId: string;
let version: number;

beforeAll(async () => {
  w = await us1World(admin, appDb, "KhuyenNghi");
  world = await createStudentWorld(admin, w.org, w.staff);
  // A fresh record created by the owner, verified by the lead specialist (second person).
  const owner = await w.as("owner");
  const created = await owner.post(`/api/v1/students/${world.studentId}/external-assessments`, {
    recordType: "developmental_assessment",
    facilityName: "Bệnh viện Nhi Mẫu (GIẢ LẬP)",
    facilityType: "hospital",
    examinedOn: "2026-02-03",
    providedBy: "guardian",
    content: {
      verbatimResult: "Kết quả (GIẢ LẬP)",
      recommendationsOriginal: "Khuyến nghị gốc dài (GIẢ LẬP)",
    },
  });
  expect(created.statusCode, created.body).toBe(201);
  assessmentId = created.json().id;
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const share = async (
  over: Record<string, unknown> = {},
  role: "leadSpecialist" | "owner" = "leadSpecialist",
) =>
  (await w.as(role)).post(`/api/v1/external-assessments/${assessmentId}/shared-recommendation`, {
    text: "Dùng lịch trình bằng hình trong lớp (GIẢ LẬP)",
    sourceVersion: version,
    confirmFaithful: true,
    ...over,
  });

describe("shared recommendations (T089)", () => {
  it("an unverified source cannot be shared (422 source_not_verified)", async () => {
    version = 1;
    const res = await share();
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe("source_not_verified");
    const v = await (
      await w.as("leadSpecialist")
    ).post(`/api/v1/external-assessments/${assessmentId}/verify`, {
      documentType: "original",
    });
    expect(v.statusCode, v.body).toBe(200);
    version = v.json().version;
  });

  it("confirmation missing → 422 confirmation_required; stale source version → 409 source_changed", async () => {
    const noConfirm = await share({ confirmFaithful: undefined });
    expect(noConfirm.statusCode).toBe(422);
    expect(noConfirm.json().code).toBe("confirmation_required");
    const stale = await share({ sourceVersion: version - 1 });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().code).toBe("source_changed");
  });

  it("owner (even with S3) cannot share: lead specialist only", async () => {
    expect((await share({}, "owner")).statusCode).toBe(404);
  });

  it("lead specialist shares: source link, version and SHA-256 of the original recommendations stored; audit", async () => {
    const res = await share();
    expect(res.statusCode, res.body).toBe(201);
    const rec = SharedRecommendation.parse(res.json());
    expect(rec.source).toEqual({ assessmentId, sourceVersion: version });
    const row = await admin
      .selectFrom("shared_recommendations")
      .select(["source_version", "source_recommendations_sha256", "facility_name", "examined_on"])
      .where("id", "=", rec.id)
      .executeTakeFirstOrThrow();
    expect(row.source_version).toBe(version);
    expect(Buffer.from(row.source_recommendations_sha256).toString("hex")).toBe(
      createHash("sha256").update("Khuyến nghị gốc dài (GIẢ LẬP)").digest("hex"),
    );
    expect(row.facility_name).toBe("Bệnh viện Nhi Mẫu (GIẢ LẬP)");
    expect(
      await auditRows(admin, w.org.orgId, "student.recommendation.shared", world.studentId),
    ).toHaveLength(1);
    // A second share of the same record → 409 (edit the shared one instead).
    expect((await share()).statusCode).toBe(409);
  });

  it("teacher sees text + facility + date without `source`; specialist sees `source` (S3M)", async () => {
    const t = (
      await (await w.as("teacherA")).get(`/api/v1/students/${world.studentId}/shared-recommendations`)
    ).json();
    const mine = t.items.find(
      (i: { facilityName: string }) => i.facilityName === "Bệnh viện Nhi Mẫu (GIẢ LẬP)",
    );
    expect(mine).toMatchObject({
      text: "Dùng lịch trình bằng hình trong lớp (GIẢ LẬP)",
      examinedOn: "2026-02-03",
    });
    expect(mine).not.toHaveProperty("source");
    const s = (
      await (await w.as("leadSpecialist")).get(`/api/v1/students/${world.studentId}/shared-recommendations`)
    ).json();
    expect(s.items.find((i: { id: string }) => i.id === mine.id).source).toEqual({
      assessmentId,
      sourceVersion: version,
    });
    // The S3 holder opens the source record at the shared version.
    const src = (
      await (await w.as("leadSpecialist")).get(`/api/v1/external-assessments/${assessmentId}`)
    ).json();
    expect(src.version).toBe(version);
    expect(src.content.recommendationsOriginal).toBe("Khuyến nghị gốc dài (GIẢ LẬP)");
  });

  it("edit keeps history (revisions) and needs confirmation + current version", async () => {
    const sp = await w.as("leadSpecialist");
    const list = (await sp.get(`/api/v1/students/${world.studentId}/shared-recommendations`)).json();
    const rec = list.items.find(
      (i: { source?: { assessmentId: string } }) => i.source?.assessmentId === assessmentId,
    );
    expect(
      (await sp.patch(`/api/v1/shared-recommendations/${rec.id}`, { text: "Sửa", version: rec.version }))
        .statusCode,
    ).toBe(422);
    expect(
      (
        await sp.patch(`/api/v1/shared-recommendations/${rec.id}`, {
          text: "Sửa",
          version: 99,
          confirmFaithful: true,
        })
      ).statusCode,
    ).toBe(409);
    const ok = await sp.patch(`/api/v1/shared-recommendations/${rec.id}`, {
      text: "Dùng lịch trình bằng hình, báo trước 5 phút (GIẢ LẬP)",
      version: rec.version,
      sourceVersion: version,
      confirmFaithful: true,
    });
    expect(ok.statusCode, ok.body).toBe(200);
    const revs = await admin
      .selectFrom("record_revisions")
      .select(["revision_no", "snapshot"])
      .where("target_id", "=", rec.id)
      .orderBy("revision_no")
      .execute();
    expect(revs.map((r) => r.revision_no)).toEqual([1, 2]);
    expect(
      await auditRows(admin, w.org.orgId, "student.recommendation.updated", world.studentId),
    ).toHaveLength(1);
    // Teacher cannot edit or revoke.
    expect(
      (
        await (
          await w.as("teacherA")
        ).patch(`/api/v1/shared-recommendations/${rec.id}`, { text: "x", version: 2, confirmFaithful: true })
      ).statusCode,
    ).toBe(404);
  });

  it("revoked automatically when the source is corrected (teacher no longer sees it)", async () => {
    const sp = await w.as("leadSpecialist");
    const c = await sp.post(`/api/v1/external-assessments/${assessmentId}/corrections`, {
      reason: "Đính chính giả lập",
      content: {
        verbatimResult: "Kết quả đính chính (GIẢ LẬP)",
        recommendationsOriginal: "Khuyến nghị mới (GIẢ LẬP)",
      },
    });
    expect(c.statusCode, c.body).toBe(201);
    const t = (
      await (await w.as("teacherA")).get(`/api/v1/students/${world.studentId}/shared-recommendations`)
    ).json();
    expect(
      t.items.some((i: { facilityName: string }) => i.facilityName === "Bệnh viện Nhi Mẫu (GIẢ LẬP)"),
    ).toBe(false);
    const rows = await admin
      .selectFrom("shared_recommendations")
      .select("revoked_reason")
      .where("assessment_id", "=", assessmentId)
      .execute();
    expect(rows.map((r) => r.revoked_reason)).toEqual(["source_corrected"]);
  });

  it("manual revoke by the lead specialist", async () => {
    const sp = await w.as("leadSpecialist");
    const list = (await sp.get(`/api/v1/students/${world.studentId}/shared-recommendations`)).json();
    expect(list.items.length).toBe(1); // the fixture's recommendation
    expect((await sp.post(`/api/v1/shared-recommendations/${list.items[0].id}/revoke`, {})).statusCode).toBe(
      204,
    );
    expect((await sp.get(`/api/v1/students/${world.studentId}/shared-recommendations`)).json().items).toEqual(
      [],
    );
  });
});
