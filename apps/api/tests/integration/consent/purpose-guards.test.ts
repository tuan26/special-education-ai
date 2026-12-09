import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ConsentRequiredError,
  assertProcessing,
  checkProcessing,
  purposesGuarding,
} from "../../../src/modules/consent/index.ts";
import { dbAs } from "../../support/db.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";
import { childWithVerified, consentBody, createFormVersionApi, tctx } from "../../support/us3.ts";

// T069 (TC-07, FR-017, FR-020, SC-009): purpose blocks at the BUSINESS layer, through the real directory and the real
// HTTP services. M1 guards S2 writes, milestones, specialist assignments and `active`; M2 guards external assessments,
// medical documents and health safety notes; M3 guards the child's photo. Two guardians disagreeing → blocked.
// Services of lanes C (records, documents, photo) are not built yet: their operations are checked through the shared
// gate with the operation names they must use (PURPOSE_GUARDS), which is exactly what those services call.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let form: string;

beforeAll(async () => {
  w = await us1World(admin, appDb, "ChanMucDich");
  form = await createFormVersionApi(await w.as("owner"));
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const owner = () => tctx(w.org.orgId, w.org.ownerUserId, "owner");
const toActive = { status: "active", effectiveOn: "2026-12-02", reasonCode: "intake_done" };

async function record(sid: string, rid: string, items: Parameters<typeof consentBody>[2]) {
  const res = await (
    await w.as("managerA")
  ).post(`/api/v1/students/${sid}/consents`, consentBody(rid, form, items));
  expect(res.statusCode, res.body).toBe(201);
}

describe("M1 — education record", () => {
  it("without M1: `active` and a specialist assignment are refused with 409 consent_required (M1)", async () => {
    const { sid } = await childWithVerified(admin, w, "Thiếu M1");
    const m = await w.as("managerA");
    const st = await m.post(`/api/v1/students/${sid}/status`, toActive);
    expect(st.statusCode, st.body).toBe(409);
    expect(st.json()).toMatchObject({ code: "consent_required" });
    expect(st.json().errors).toContainEqual({ path: "purpose", message: "M1_EDUCATION_RECORD" });
    const asg = await m.post(`/api/v1/students/${sid}/assignments`, {
      membershipId: w.staff.leadSpecialistMembershipId,
      careRole: "lead_specialist",
      startsOn: "2026-12-02",
    });
    expect(asg.statusCode, asg.body).toBe(409);
    expect(asg.json().code).toBe("consent_required");
    for (const op of ["profile.write_s2", "milestone.add", "prior_assessment.create"])
      expect(purposesGuarding(op)).toEqual(["M1_EDUCATION_RECORD"]);
    await expect(assertProcessing(appDb, owner(), sid, "M1_EDUCATION_RECORD")).rejects.toBeInstanceOf(
      ConsentRequiredError,
    );
    expect((await auditRows(admin, w.org.orgId, "consent.gate.denied", sid)).length).toBeGreaterThan(0);
  });

  it("after recording M1 through the API the same operations pass", async () => {
    const { sid, rels } = await childWithVerified(admin, w, "Có M1");
    await record(sid, rels[0]!, { M1_EDUCATION_RECORD: "granted" });
    const m = await w.as("managerA");
    const st = await m.post(`/api/v1/students/${sid}/status`, toActive);
    expect(st.statusCode, st.body).toBe(200);
    const asg = await m.post(`/api/v1/students/${sid}/assignments`, {
      membershipId: w.staff.leadSpecialistMembershipId,
      careRole: "lead_specialist",
      startsOn: "2026-12-02",
    });
    expect(asg.statusCode, asg.body).toBe(201);
  });

  it("refused M1 is refused, not 'missing'", async () => {
    const { sid, rels } = await childWithVerified(admin, w, "Từ Chối M1");
    await record(sid, rels[0]!, { M1_EDUCATION_RECORD: "refused" });
    expect(await checkProcessing(appDb, owner(), sid, "M1_EDUCATION_RECORD")).toEqual({
      allowed: false,
      reason: "consent_refused",
    });
  });
});

describe("M2 — health record, M3 — photo", () => {
  it("M2 missing blocks s3.create, medical documents and health safety notes; granted M2 allows them", async () => {
    const { sid, rels } = await childWithVerified(admin, w, "Thiếu M2");
    expect(purposesGuarding("s3.create")).toEqual(["M2_HEALTH_RECORD"]);
    expect(purposesGuarding("document.upload_s3")).toEqual(["M2_HEALTH_RECORD"]);
    expect(purposesGuarding("profile.safety_note_health")).toEqual(["M2_HEALTH_RECORD"]);
    expect(await checkProcessing(appDb, owner(), sid, "M2_HEALTH_RECORD")).toEqual({
      allowed: false,
      reason: "consent_missing",
    });
    await record(sid, rels[0]!, { M2_HEALTH_RECORD: "granted" });
    expect(await checkProcessing(appDb, owner(), sid, "M2_HEALTH_RECORD")).toEqual({
      allowed: true,
      formVersionId: form,
    });
    // M2 says nothing about M1 or M3.
    expect((await checkProcessing(appDb, owner(), sid, "M1_EDUCATION_RECORD")).allowed).toBe(false);
  });

  it("M3 missing blocks the child's photo (set + normalization job)", async () => {
    const { sid, rels } = await childWithVerified(admin, w, "Thiếu M3");
    expect(purposesGuarding("student.photo_set")).toEqual(["M3_CHILD_PHOTO"]);
    expect(purposesGuarding("files.normalize_child_photo")).toEqual(["M3_CHILD_PHOTO"]);
    await expect(assertProcessing(appDb, owner(), sid, "M3_CHILD_PHOTO")).rejects.toMatchObject({
      status: 409,
      code: "consent_required",
    });
    await record(sid, rels[0]!, { M3_CHILD_PHOTO: "granted" });
    await expect(assertProcessing(appDb, owner(), sid, "M3_CHILD_PHOTO")).resolves.toEqual({
      formVersionId: form,
    });
  });
});

describe("two guardians disagree (FR-020)", () => {
  it("one grants, the other refuses → conflict: every guarded operation is blocked", async () => {
    const { sid, rels } = await childWithVerified(admin, w, "Mâu Thuẫn", 2);
    await record(sid, rels[0]!, { M1_EDUCATION_RECORD: "granted", M2_HEALTH_RECORD: "granted" });
    await record(sid, rels[1]!, { M1_EDUCATION_RECORD: "refused", M2_HEALTH_RECORD: "granted" });
    expect(await checkProcessing(appDb, owner(), sid, "M1_EDUCATION_RECORD")).toEqual({
      allowed: false,
      reason: "consent_conflict",
    });
    expect((await checkProcessing(appDb, owner(), sid, "M2_HEALTH_RECORD")).allowed).toBe(true);
    const st = await (await w.as("managerA")).post(`/api/v1/students/${sid}/status`, toActive);
    expect(st.statusCode).toBe(409);
    const states = (await (await w.as("managerA")).get(`/api/v1/students/${sid}/consents`)).json().states;
    expect(states.M1_EDUCATION_RECORD.state).toBe("conflict");
  });

  it("the latest decision of each guardian counts: a later grant by the refusing guardian resolves the conflict", async () => {
    const { sid, rels } = await childWithVerified(admin, w, "Giải Quyết", 2);
    await record(sid, rels[0]!, { M1_EDUCATION_RECORD: "granted" });
    await record(sid, rels[1]!, { M1_EDUCATION_RECORD: "refused" });
    await record(sid, rels[1]!, { M1_EDUCATION_RECORD: "granted" });
    expect((await checkProcessing(appDb, owner(), sid, "M1_EDUCATION_RECORD")).allowed).toBe(true);
  });
});
