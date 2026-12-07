import { GuardianRelationship, RelationshipStateResponse } from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { newChild, us1World, type Us1World } from "../../support/us1.ts";

// Lane H (b): the intake flow (T082) must be completable through the UI only. The create wizard may set the consent
// authority / contact flag of the first guardian (FR-012), and the guardians read model carries `version` so the
// guardian card can PATCH /guardian-relationships/{rid} with optimistic locking (FR-012, FR-028).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;

beforeAll(async () => {
  w = await us1World(admin, appDb, "TiepNhanUi");
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("guardian intake through the UI contract", () => {
  it("create with hasConsentAuthority + mayBeContacted stores the flags (still unverified)", async () => {
    const owner = await w.as("owner");
    const res = await owner.post(
      "/api/v1/students",
      newChild(w.org.branchA, {
        fullName: "Bé Tiếp Nhận (GIẢ LẬP)",
        dateOfBirth: "2019-03-03",
        guardian: {
          fullName: "Mẹ Tiếp Nhận (GIẢ LẬP)",
          phone: "0907777001",
          relationType: "mother",
          hasConsentAuthority: true,
          mayBeContacted: false,
        },
      }),
    );
    expect(res.statusCode, res.body).toBe(201);
    const list = await owner.get(`/api/v1/students/${res.json().id}/guardians`);
    const [rel] = GuardianRelationship.array().parse(list.json());
    expect(rel).toMatchObject({
      hasConsentAuthority: true,
      mayBeContacted: false,
      isPrimaryContact: true,
      verificationStatus: "unverified",
      version: 1,
    });
  });

  it("create without the flags keeps the previous defaults (no authority, may be contacted)", async () => {
    const owner = await w.as("owner");
    const res = await owner.post(
      "/api/v1/students",
      newChild(w.org.branchA, {
        fullName: "Bé Mặc Định (GIẢ LẬP)",
        dateOfBirth: "2019-04-04",
        guardian: { fullName: "Bố Mặc Định (GIẢ LẬP)", phone: "0907777002", relationType: "father" },
      }),
    );
    expect(res.statusCode, res.body).toBe(201);
    const [rel] = GuardianRelationship.array().parse(
      (await owner.get(`/api/v1/students/${res.json().id}/guardians`)).json(),
    );
    expect(rel).toMatchObject({ hasConsentAuthority: false, mayBeContacted: true });
  });

  it("PATCH with the version from the read model; a stale version → 409", async () => {
    const m = await w.as("managerA");
    const res = await m.post(
      "/api/v1/students",
      newChild(w.org.branchA, {
        fullName: "Bé Sửa Quan Hệ (GIẢ LẬP)",
        dateOfBirth: "2019-05-05",
        guardian: { fullName: "Bà Sửa (GIẢ LẬP)", phone: "0907777003", relationType: "grandparent" },
      }),
    );
    expect(res.statusCode, res.body).toBe(201);
    const sid = res.json().id as string;
    const [rel] = GuardianRelationship.array().parse(
      (await m.get(`/api/v1/students/${sid}/guardians`)).json(),
    );
    const p = await m.patch(`/api/v1/guardian-relationships/${rel!.id}`, {
      relationType: "legal_guardian",
      hasConsentAuthority: true,
      version: rel!.version,
    });
    expect(p.statusCode, p.body).toBe(200);
    const st = RelationshipStateResponse.parse(p.json());
    expect(st.version).toBe(rel!.version + 1);
    const [after] = GuardianRelationship.array().parse(
      (await m.get(`/api/v1/students/${sid}/guardians`)).json(),
    );
    expect(after).toMatchObject({
      relationType: "legal_guardian",
      hasConsentAuthority: true,
      version: st.version,
    });
    const stale = await m.patch(`/api/v1/guardian-relationships/${rel!.id}`, {
      mayBeContacted: false,
      version: rel!.version,
    });
    expect(stale.statusCode).toBe(409);
  });
});
