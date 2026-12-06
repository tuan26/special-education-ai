import {
  ConsentFormVersionsResponse,
  ConsentPurposesResponse,
  OutdatedConsentsResponse,
} from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";
import { childWithVerified, consentBody, createFormVersionApi } from "../../support/us3.ts";

// T072 (FR-015, FR-019): purposes catalog (sample texts, legal status), consent form versions (owner only, sample
// label until NB-03), a new version supersedes the old one, old consents stay valid, managers list the children whose
// current consent uses an older version.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;

beforeAll(async () => {
  w = await us1World(admin, appDb, "PhienBan");
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("purposes and form versions", () => {
  it("purposes catalog: 5 purposes, sample wording, M5 marked as AI processing", async () => {
    const res = await (await w.as("adminStaff")).get("/api/v1/consent/purposes");
    expect(res.statusCode).toBe(200);
    const { items } = ConsentPurposesResponse.parse(res.json());
    expect(items.map((p) => p.code)).toEqual([
      "M1_EDUCATION_RECORD",
      "M2_HEALTH_RECORD",
      "M3_CHILD_PHOTO",
      "M4_GUARDIAN_ONLINE_SHARING",
      "M5_AI_PROCESSING",
    ]);
    expect(
      items.every((p) => p.legalStatus === "sample" && p.descriptionVi.includes("MẪU — CHƯA DUYỆT PHÁP LÝ")),
    ).toBe(true);
    expect(items.filter((p) => p.isAiProcessing).map((p) => p.code)).toEqual(["M5_AI_PROCESSING"]);
  });

  it("only the owner creates a version (sample by default); managers and admin staff read; audited", async () => {
    const owner = await w.as("owner");
    const id = await createFormVersionApi(owner, "MAU-V1");
    expect(await auditRows(admin, w.org.orgId, "consent.form_version_created", id)).toHaveLength(1);
    for (const role of ["managerA", "adminStaff"] as const) {
      const b = await w.as(role);
      const list = ConsentFormVersionsResponse.parse((await b.get("/api/v1/consent/form-versions")).json());
      expect(list.items.find((f) => f.id === id)).toMatchObject({ isSample: true, versionLabel: "MAU-V1" });
      const create = await b.post("/api/v1/consent/form-versions", {
        versionLabel: `X-${role}`,
        bodyText: "MẪU (GIẢ LẬP)",
        purposeVersions: [{ code: "M1_EDUCATION_RECORD", version: 1 }],
        effectiveFrom: "2026-01-01",
      });
      expect(create.statusCode, role).toBe(404);
    }
    expect((await (await w.as("teacherA")).get("/api/v1/consent/form-versions")).statusCode).toBe(404);
  });

  it("unknown purpose version or duplicate label → refused", async () => {
    const owner = await w.as("owner");
    const bad = await owner.post("/api/v1/consent/form-versions", {
      versionLabel: "MAU-SAI",
      bodyText: "MẪU (GIẢ LẬP)",
      purposeVersions: [{ code: "M1_EDUCATION_RECORD", version: 9 }],
      effectiveFrom: "2026-01-01",
    });
    expect(bad.statusCode).toBe(400);
    await createFormVersionApi(owner, "MAU-TRUNG");
    const dup = await owner.post("/api/v1/consent/form-versions", {
      versionLabel: "MAU-TRUNG",
      bodyText: "MẪU (GIẢ LẬP)",
      purposeVersions: [{ code: "M1_EDUCATION_RECORD", version: 1 }],
      effectiveFrom: "2026-01-01",
    });
    expect(dup.statusCode).toBe(409);
  });
});

describe("children with consent under an older version (FR-019)", () => {
  it("new version supersedes the old; old consents stay granted; outdated list shows them (owner, manager in scope)", async () => {
    const owner = await w.as("owner");
    const m = await w.as("managerA");
    const v1 = await createFormVersionApi(owner, "MAU-CU");
    const oldA = await childWithVerified(admin, w, "Đồng Ý Cũ");
    const oldB = await childWithVerified(admin, w, "Đồng Ý Cũ B", 1, { branchId: w.org.branchB });
    for (const c of [oldA, oldB]) {
      const r = await owner.post(
        `/api/v1/students/${c.sid}/consents`,
        consentBody(c.rels[0]!, v1, { M1_EDUCATION_RECORD: "granted", M3_CHILD_PHOTO: "granted" }),
      );
      expect(r.statusCode, r.body).toBe(201);
    }
    const v2 = await createFormVersionApi(owner, "MAU-MOI");
    const fresh = await childWithVerified(admin, w, "Đồng Ý Mới");
    await owner.post(
      `/api/v1/students/${fresh.sid}/consents`,
      consentBody(fresh.rels[0]!, v2, { M1_EDUCATION_RECORD: "granted" }),
    );
    const versions = ConsentFormVersionsResponse.parse(
      (await owner.get("/api/v1/consent/form-versions")).json(),
    );
    expect(versions.items.find((f) => f.id === v1)!.supersededAt).not.toBeNull();
    expect(versions.items.find((f) => f.id === v2)!.supersededAt).toBeNull();
    // Old consent still valid.
    const st = (await owner.get(`/api/v1/students/${oldA.sid}/consents`)).json().states;
    expect(st.M1_EDUCATION_RECORD).toEqual({ state: "granted", formVersionId: v1 });

    const out = OutdatedConsentsResponse.parse((await owner.get("/api/v1/consent/outdated")).json());
    expect(out.currentFormVersionId).toBe(v2);
    const a = out.items.find((i) => i.studentId === oldA.sid);
    expect(a).toMatchObject({ formVersionId: v1, formVersionLabel: "MAU-CU", isSynthetic: true });
    expect(a!.purposes).toEqual(["M1_EDUCATION_RECORD", "M3_CHILD_PHOTO"]);
    expect(out.items.some((i) => i.studentId === oldB.sid)).toBe(true);
    expect(out.items.some((i) => i.studentId === fresh.sid)).toBe(false);

    const mine = OutdatedConsentsResponse.parse((await m.get("/api/v1/consent/outdated")).json());
    expect(mine.items.some((i) => i.studentId === oldA.sid)).toBe(true);
    expect(mine.items.some((i) => i.studentId === oldB.sid)).toBe(false); // branch B out of scope

    const vsV1 = OutdatedConsentsResponse.parse(
      (await owner.get(`/api/v1/consent/outdated?formVersionId=${v1}`)).json(),
    );
    expect(vsV1.items.some((i) => i.studentId === fresh.sid)).toBe(true);
    expect(vsV1.items.some((i) => i.studentId === oldA.sid)).toBe(false);
  });

  it("admin staff and teacher cannot list outdated consents (404)", async () => {
    for (const role of ["adminStaff", "teacherA"] as const)
      expect((await (await w.as(role)).get("/api/v1/consent/outdated")).statusCode, role).toBe(404);
  });
});
