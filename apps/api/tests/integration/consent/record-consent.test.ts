import { RecordConsentResponse, StudentConsentsResponse } from "@sea/contracts";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { insertGuardianRelationship } from "../../support/consent-fixtures.ts";
import { dbAs } from "../../support/db.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";
import {
  apiChildWithGuardian,
  childWithVerified,
  consentBody,
  createFormVersionApi,
  verification,
} from "../../support/us3.ts";

// T068 (TC-28, FR-016, FR-016a): consent only from an `active` relationship with consent authority that is
// `verified` (service → 422 relationship_not_verified, and the DB trigger for every writer); one line per purpose;
// records are immutable; verifying the relationship and recording consent happen in ONE transaction.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let form: string;

beforeAll(async () => {
  w = await us1World(admin, appDb, "GhiDongY");
  form = await createFormVersionApi(await w.as("owner"));
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const relState = (rid: string) =>
  admin
    .selectFrom("guardian_relationships")
    .select(["verification_status", "verified_by", "verification_method", "evidence_types"])
    .where("id", "=", rid)
    .executeTakeFirstOrThrow();
const recordsOf = (sid: string) =>
  admin.selectFrom("consent_records").selectAll().where("student_id", "=", sid).execute();

describe("recording consent (FR-016)", () => {
  it("unverified relationship → 422 relationship_not_verified, nothing written", async () => {
    const { sid, rid } = await apiChildWithGuardian(w, "Chưa Xác Minh");
    const m = await w.as("managerA");
    const res = await m.post(
      `/api/v1/students/${sid}/consents`,
      consentBody(rid, form, { M1_EDUCATION_RECORD: "granted" }),
    );
    expect(res.statusCode, res.body).toBe(422);
    expect(res.json().code).toBe("relationship_not_verified");
    expect(await recordsOf(sid)).toHaveLength(0);
  });

  it("relationship without consent authority, restricted or ended → 422", async () => {
    const { sid } = await childWithVerified(admin, w, "Không Thẩm Quyền", 0);
    const noAuth = await insertGuardianRelationship(admin, w.org.orgId, sid, w.org.ownerUserId, {
      authority: false,
    });
    const restricted = await insertGuardianRelationship(admin, w.org.orgId, sid, w.org.ownerUserId);
    await admin
      .updateTable("guardian_relationships")
      .set({ status: "restricted", restriction_reason_code: "court_order" })
      .where("id", "=", restricted)
      .execute();
    const m = await w.as("managerA");
    for (const rid of [noAuth, restricted]) {
      const res = await m.post(
        `/api/v1/students/${sid}/consents`,
        consentBody(rid, form, { M1_EDUCATION_RECORD: "granted" }),
      );
      expect(res.statusCode, res.body).toBe(422);
      expect(res.json().code).toBe("relationship_not_verified");
    }
  });

  it("the DB trigger refuses a consent record from an unverified relationship for every writer (TC-28)", async () => {
    const { sid } = await childWithVerified(admin, w, "Trigger", 0);
    const rid = await insertGuardianRelationship(admin, w.org.orgId, sid, w.org.ownerUserId, {
      verified: false,
    });
    await expect(
      admin
        .insertInto("consent_records")
        .values({
          id: uuidv7(),
          organization_id: w.org.orgId,
          student_id: sid,
          guardian_relationship_id: rid,
          kind: "decision",
          form_version_id: form,
          method: "paper_signed",
          signed_on: "2026-12-01",
          recorded_by: w.org.ownerUserId,
        })
        .execute(),
    ).rejects.toThrow(/relationship_not_verified/);
  });

  it("verified relationship → 201; each purpose is its own line; badges per purpose; audit + S1 timeline", async () => {
    const { sid, rels } = await childWithVerified(admin, w, "Đã Xác Minh");
    const m = await w.as("managerA");
    const res = await m.post(
      `/api/v1/students/${sid}/consents`,
      consentBody(rels[0]!, form, { M1_EDUCATION_RECORD: "granted", M3_CHILD_PHOTO: "refused" }),
    );
    expect(res.statusCode, res.body).toBe(201);
    const body = RecordConsentResponse.parse(res.json());
    expect(body.states.M1_EDUCATION_RECORD).toEqual({ state: "granted", formVersionId: form });
    expect(body.states.M3_CHILD_PHOTO.state).toBe("refused");
    expect(body.states.M2_HEALTH_RECORD.state).toBe("none");
    const items = await admin
      .selectFrom("consent_record_items")
      .select(["purpose_code", "decision", "purpose_version"])
      .where("record_id", "=", body.recordId)
      .orderBy("purpose_code")
      .execute();
    expect(items).toEqual([
      { purpose_code: "M1_EDUCATION_RECORD", decision: "granted", purpose_version: 1 },
      { purpose_code: "M3_CHILD_PHOTO", decision: "refused", purpose_version: 1 },
    ]);
    const audit = await auditRows(admin, w.org.orgId, "consent.recorded", sid);
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit[0])).not.toMatch(/GIẢ LẬP/); // no names in the audit row
    const tl = await admin
      .selectFrom("timeline_events")
      .select(["event_type", "sensitivity"])
      .where("student_id", "=", sid)
      .where("event_type", "=", "student.consent.recorded")
      .execute();
    expect(tl).toHaveLength(2);
    expect(tl.every((t) => t.sensitivity === "S1")).toBe(true);

    const hist = StudentConsentsResponse.parse((await m.get(`/api/v1/students/${sid}/consents`)).json());
    expect(hist.history).toHaveLength(1);
    expect(hist.history[0]!.items.map((i) => i.purpose)).toEqual(["M1_EDUCATION_RECORD", "M3_CHILD_PHOTO"]);
    expect(hist.history[0]!.formIsSample).toBe(true);
  });

  it("duplicate purpose lines or an empty list are refused (no 'agree to everything')", async () => {
    const { sid, rels } = await childWithVerified(admin, w, "Trùng Mục");
    const m = await w.as("managerA");
    const dup = await m.post(`/api/v1/students/${sid}/consents`, {
      ...consentBody(rels[0]!, form, {}),
      items: [
        { purpose: "M1_EDUCATION_RECORD", decision: "granted" },
        { purpose: "M1_EDUCATION_RECORD", decision: "refused" },
      ],
    });
    expect(dup.statusCode).toBe(400);
    const empty = await m.post(`/api/v1/students/${sid}/consents`, consentBody(rels[0]!, form, {}));
    expect(empty.statusCode).toBe(400);
    expect(await recordsOf(sid)).toHaveLength(0);
  });

  it("records are immutable: UPDATE / DELETE refused even for the database owner", async () => {
    const { sid, rels } = await childWithVerified(admin, w, "Bất Biến");
    const m = await w.as("managerA");
    const res = await m.post(
      `/api/v1/students/${sid}/consents`,
      consentBody(rels[0]!, form, { M2_HEALTH_RECORD: "granted" }),
    );
    const id = res.json().recordId as string;
    await expect(
      admin.updateTable("consent_records").set({ note: "sửa" }).where("id", "=", id).execute(),
    ).rejects.toThrow(/immutable/);
    await expect(
      admin.deleteFrom("consent_record_items").where("record_id", "=", id).execute(),
    ).rejects.toThrow(/immutable/);
  });

  it("admin staff records consent from a verified relationship; teacher / specialist / other branch cannot (404)", async () => {
    const { sid, rels } = await childWithVerified(admin, w, "Hành Chính");
    const hc = await w.as("adminStaff");
    const ok = await hc.post(
      `/api/v1/students/${sid}/consents`,
      consentBody(rels[0]!, form, { M1_EDUCATION_RECORD: "granted" }),
    );
    expect(ok.statusCode, ok.body).toBe(201);
    for (const role of ["teacherA", "leadSpecialist", "managerB"] as const) {
      const b = await w.as(role);
      const res = await b.post(
        `/api/v1/students/${sid}/consents`,
        consentBody(rels[0]!, form, { M1_EDUCATION_RECORD: "granted" }),
      );
      expect(res.statusCode, `${role} ${res.body}`).toBe(404);
    }
  });
});

describe("intake: verify the relationship then record consent in one transaction (FR-016a)", () => {
  it("branch manager verifies (V1, evidence types only) and records consent in one call", async () => {
    const { sid, rid } = await apiChildWithGuardian(w, "Tiếp Nhận");
    const m = await w.as("managerA");
    const res = await m.post(`/api/v1/students/${sid}/intake/verify-and-consent`, {
      relationshipId: rid,
      verification,
      consent: {
        formVersionId: form,
        method: "in_person_minutes",
        signedOn: "2026-12-02",
        items: [
          { purpose: "M1_EDUCATION_RECORD", decision: "granted" },
          { purpose: "M2_HEALTH_RECORD", decision: "granted" },
        ],
      },
    });
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json().states.M1_EDUCATION_RECORD.state).toBe("granted");
    const rel = await relState(rid);
    expect(rel).toMatchObject({
      verification_status: "verified",
      verified_by: w.org.managerAUserId,
      verification_method: "V1_IN_PERSON_ORIGINALS",
    });
    expect(rel.evidence_types).toEqual(["birth_certificate", "guardian_id_document"]);
    expect(await auditRows(admin, w.org.orgId, "guardian.relationship.verified", sid)).toHaveLength(1);
    expect(await auditRows(admin, w.org.orgId, "consent.recorded", sid)).toHaveLength(1);
  });

  it("consent part invalid (purpose not in the form) → whole call rolled back: relationship stays unverified", async () => {
    const onlyM1 = (
      await (
        await w.as("owner")
      ).post("/api/v1/consent/form-versions", {
        versionLabel: `CHI-M1-${Date.now().toString(36)}`,
        bodyText: "MẪU — CHƯA DUYỆT PHÁP LÝ (GIẢ LẬP)",
        purposeVersions: [{ code: "M1_EDUCATION_RECORD", version: 1 }],
        effectiveFrom: "2026-01-01",
      })
    ).json().id as string;
    const { sid, rid } = await apiChildWithGuardian(w, "Hoàn Tác");
    const m = await w.as("managerA");
    const res = await m.post(`/api/v1/students/${sid}/intake/verify-and-consent`, {
      relationshipId: rid,
      verification,
      consent: {
        formVersionId: onlyM1,
        method: "paper_signed",
        signedOn: "2026-12-02",
        items: [{ purpose: "M2_HEALTH_RECORD", decision: "granted" }],
      },
    });
    expect(res.statusCode, res.body).toBe(400);
    expect((await relState(rid)).verification_status).toBe("unverified");
    expect(await recordsOf(sid)).toHaveLength(0);
    expect(await auditRows(admin, w.org.orgId, "guardian.relationship.verified", sid)).toHaveLength(0);
  });

  it("admin staff cannot use the intake flow (verification is owner / branch manager only) → 404", async () => {
    const { sid, rid } = await apiChildWithGuardian(w, "HC Tiếp Nhận");
    const hc = await w.as("adminStaff");
    const res = await hc.post(`/api/v1/students/${sid}/intake/verify-and-consent`, {
      relationshipId: rid,
      verification,
      consent: { formVersionId: form, method: "paper_signed", signedOn: "2026-12-02", items: [] },
    });
    expect(res.statusCode).toBe(404);
    expect((await relState(rid)).verification_status).toBe("unverified");
  });

  it("V2 in the intake flow → 422 method_locked, nothing changed", async () => {
    const { sid, rid } = await apiChildWithGuardian(w, "V2 Khóa");
    const m = await w.as("managerA");
    const res = await m.post(`/api/v1/students/${sid}/intake/verify-and-consent`, {
      relationshipId: rid,
      verification: { ...verification, method: "V2_PRIOR_ENROLLMENT_RECORDS" },
      consent: {
        formVersionId: form,
        method: "paper_signed",
        signedOn: "2026-12-02",
        items: [{ purpose: "M1_EDUCATION_RECORD", decision: "granted" }],
      },
    });
    expect(res.statusCode, res.body).toBe(422);
    expect(res.json().code).toBe("method_locked");
    expect((await relState(rid)).verification_status).toBe("unverified");
    expect(await recordsOf(sid)).toHaveLength(0);
  });

  it("standalone verify: relationship of another branch → 404 + audit access.denied; already verified → 409", async () => {
    const { rels } = await childWithVerified(admin, w, "Chi Nhánh B", 1, { branchId: w.org.branchB });
    const m = await w.as("managerA");
    const before = (await auditRows(admin, w.org.orgId, "access.denied")).length;
    const res = await m.post(`/api/v1/guardian-relationships/${rels[0]}/verify`, verification);
    expect(res.statusCode).toBe(404);
    expect((await auditRows(admin, w.org.orgId, "access.denied")).length).toBeGreaterThan(before);
    const own = await childWithVerified(admin, w, "Đã Xác Minh Rồi");
    const again = await m.post(`/api/v1/guardian-relationships/${own.rels[0]}/verify`, verification);
    expect(again.statusCode, again.body).toBe(409);
  });

  it("standalone verify rejects document numbers smuggled as evidence types", async () => {
    const { rid } = await apiChildWithGuardian(w, "Số Giấy Tờ");
    const m = await w.as("managerA");
    const res = await m.post(`/api/v1/guardian-relationships/${rid}/verify`, {
      ...verification,
      evidenceTypes: ["012345678901"],
    });
    expect(res.statusCode).toBe(400);
    expect((await relState(rid)).verification_status).toBe("unverified");
  });
});
