import { GuardianLookupResponse, GuardianRelationship } from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { assign } from "../../support/students-fixtures.ts";
import { auditRows, newChild, us1World, type Us1World } from "../../support/us1.ts";

// T045 (FR-011, FR-012): reuse a guardian by phone/e-mail within the caller's scope; outside the scope the lookup
// only says `existsOutOfScope` (no detail). New relationships are always `unverified`; one primary contact.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let siblingA: string; // branch A, guardian phone 0901111222
let siblingB: string; // branch B, guardian phone 0903333444
let guardianA: string;

beforeAll(async () => {
  w = await us1World(admin, appDb, "GiamHo");
  const owner = await w.as("owner");
  const a = await owner.post(
    "/api/v1/students",
    newChild(w.org.branchA, {
      fullName: "Anh Cả (GIẢ LẬP)",
      dateOfBirth: "2017-01-01",
      guardian: { fullName: "Mẹ Chung (GIẢ LẬP)", phone: "0901111222", relationType: "mother" },
    }),
  );
  siblingA = a.json().id;
  const b = await owner.post(
    "/api/v1/students",
    newChild(w.org.branchB, {
      fullName: "Chị Hai (GIẢ LẬP)",
      dateOfBirth: "2016-01-01",
      guardian: { fullName: "Bố Khác (GIẢ LẬP)", phone: "0903333444", relationType: "father" },
    }),
  );
  siblingB = b.json().id;
  guardianA = (
    await admin
      .selectFrom("guardian_relationships")
      .select("guardian_id")
      .where("student_id", "=", siblingA)
      .executeTakeFirstOrThrow()
  ).guardian_id;
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("guardian reuse", () => {
  it("lookup in scope returns the guardian (any phone format)", async () => {
    const m = await w.as("managerA");
    const res = await m.post("/api/v1/guardians/lookup", { phone: "+84 901 111 222" });
    expect(res.statusCode, res.body).toBe(200);
    const body = GuardianLookupResponse.parse(res.json());
    expect(body.inScope.map((g) => g.id)).toEqual([guardianA]);
    expect(body.existsOutOfScope).toBe(false);
  });

  it("lookup out of scope only says existsOutOfScope (no name, no id)", async () => {
    const m = await w.as("managerA");
    const res = await m.post("/api/v1/guardians/lookup", { phone: "0903333444" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ inScope: [], existsOutOfScope: true });
    const none = await m.post("/api/v1/guardians/lookup", { phone: "0909999999" });
    expect(none.json()).toEqual({ inScope: [], existsOutOfScope: false });
  });

  it("teacher cannot look up guardians", async () => {
    await assign(admin, w.org, siblingA, w.staff.teacherAMembershipId, "teacher");
    const t = await w.as("teacherA");
    expect((await t.post("/api/v1/guardians/lookup", { phone: "0901111222" })).statusCode).toBe(404);
  });

  it("creating a sibling with guardianId reuses the record (no duplicate guardian row)", async () => {
    const m = await w.as("managerA");
    const res = await m.post(
      "/api/v1/students",
      newChild(w.org.branchA, {
        fullName: "Em Út (GIẢ LẬP)",
        dateOfBirth: "2021-06-06",
        guardian: {
          fullName: "Mẹ Chung (GIẢ LẬP)",
          phone: "0901111222",
          relationType: "mother",
          guardianId: guardianA,
        },
      }),
    );
    expect(res.statusCode, res.body).toBe(201);
    const rows = await admin
      .selectFrom("guardians")
      .select("id")
      .where("organization_id", "=", w.org.orgId)
      .where("phone_e164", "=", "+84901111222")
      .execute();
    expect(rows).toHaveLength(1);
  });

  it("a guardianId outside the caller's scope is refused like a missing guardian (404)", async () => {
    const outGuardian = (
      await admin
        .selectFrom("guardian_relationships")
        .select("guardian_id")
        .where("student_id", "=", siblingB)
        .executeTakeFirstOrThrow()
    ).guardian_id;
    const m = await w.as("managerA");
    const res = await m.post(`/api/v1/students/${siblingA}/guardians`, {
      guardianId: outGuardian,
      relationType: "other_caregiver",
    });
    expect(res.statusCode).toBe(404);
  });

  it("POST /students/{id}/guardians adds a second guardian (unverified); only one primary contact", async () => {
    const m = await w.as("managerA");
    const res = await m.post(`/api/v1/students/${siblingA}/guardians`, {
      guardian: { fullName: "Bà Ngoại (GIẢ LẬP)", phone: "0905555666", email: "Ba.Ngoai@Example.test" },
      relationType: "grandparent",
      hasConsentAuthority: false,
      isPrimaryContact: true,
    });
    expect(res.statusCode, res.body).toBe(201);
    const rel = GuardianRelationship.parse(res.json());
    expect(rel.verificationStatus).toBe("unverified");
    expect(rel.isPrimaryContact).toBe(true);
    expect(rel.guardian.email).toBe("ba.ngoai@example.test");
    const list = await m.get(`/api/v1/students/${siblingA}/guardians`);
    expect(list.statusCode).toBe(200);
    const rels = GuardianRelationship.array().parse(list.json());
    expect(rels).toHaveLength(2);
    expect(rels.filter((r) => r.isPrimaryContact)).toHaveLength(1);
    expect(await auditRows(admin, w.org.orgId, "guardian.relationship.created", siblingA)).toHaveLength(2);
    // the same guardian twice for the same child → 409 conflict
    const dup = await m.post(`/api/v1/students/${siblingA}/guardians`, {
      guardianId: rel.guardian.id,
      relationType: "grandparent",
    });
    expect(dup.statusCode).toBe(409);
  });

  it("teacher view of guardians: primary contact name + restricted flag only", async () => {
    const t = await w.as("teacherA");
    const res = await t.get(`/api/v1/students/${siblingA}/guardians`);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ primaryContactName: "Bà Ngoại (GIẢ LẬP)", hasRestrictedGuardian: false });
  });
});
