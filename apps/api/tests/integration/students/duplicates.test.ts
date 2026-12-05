import { DuplicateCandidate } from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { newChild, us1World, type Us1World } from "../../support/us1.ts";

// T041 (TC-16, FR-005): duplicate warning over the WHOLE organization by (a) normalized name + birth date
// (or month/year), (b) student code, (c) guardian phone + birth year. Out-of-scope candidates expose only code +
// branch; saving needs `duplicateAcknowledged`; never merged automatically.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let firstId: string;
let firstCode: string;

beforeAll(async () => {
  w = await us1World(admin, appDb, "Trung");
  const owner = await w.as("owner");
  const res = await owner.post(
    "/api/v1/students",
    newChild(w.org.branchB, {
      fullName: "Hoàng Minh Đức (GIẢ LẬP)",
      dateOfBirth: "2020-04-21",
      guardian: { fullName: "Hoàng Văn Bố (GIẢ LẬP)", phone: "0987654321", relationType: "father" },
    }),
  );
  expect(res.statusCode, res.body).toBe(201);
  firstId = res.json().id;
  firstCode = res.json().studentCode;
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const candidatesOf = (body: { candidates?: unknown }) => DuplicateCandidate.array().parse(body.candidates);

describe("duplicates (FR-005)", () => {
  it("same name with other diacritics/case/spacing + same birth date → 409 possible_duplicate (in scope: id)", async () => {
    const owner = await w.as("owner");
    const res = await owner.post(
      "/api/v1/students",
      newChild(w.org.branchA, { fullName: "  hoang   MINH duc (gia lap) ", dateOfBirth: "2020-04-21" }),
    );
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json().code).toBe("possible_duplicate");
    expect(candidatesOf(res.json())).toEqual([
      { studentId: firstId, studentCode: firstCode, branchName: expect.any(String), inScope: true },
    ]);
  });

  it("NFD input of the same name is detected", async () => {
    const owner = await w.as("owner");
    const res = await owner.post(
      "/api/v1/students",
      newChild(w.org.branchA, {
        fullName: "Hoàng Minh Đức (GIẢ LẬP)".normalize("NFD"),
        dateOfBirth: "2020-04-21",
      }),
    );
    expect(res.statusCode).toBe(409);
  });

  it("month precision: same name + same month/year matches", async () => {
    const owner = await w.as("owner");
    const res = await owner.post(
      "/api/v1/students",
      newChild(w.org.branchA, {
        fullName: "Hoang Minh Duc (GIA LAP)",
        dateOfBirth: "2020-04-01",
        dobPrecision: "month",
      }),
    );
    expect(res.statusCode).toBe(409);
  });

  it("guardian phone + birth year matches even with another name", async () => {
    const owner = await w.as("owner");
    const res = await owner.post(
      "/api/v1/students",
      newChild(w.org.branchA, {
        fullName: "Tên Khác Hẳn (GIẢ LẬP)",
        dateOfBirth: "2020-11-30",
        guardian: { fullName: "Người khác (GIẢ LẬP)", phone: "+84 987 654 321", relationType: "mother" },
      }),
    );
    expect(res.statusCode).toBe(409);
  });

  it("out of scope (manager of branch A, child in branch B): only code + branch name, no id", async () => {
    const managerA = await w.as("managerA");
    const res = await managerA.post(
      "/api/v1/students",
      newChild(w.org.branchA, { fullName: "Hoàng Minh Đức (GIẢ LẬP)", dateOfBirth: "2020-04-21" }),
    );
    expect(res.statusCode).toBe(409);
    const [c] = candidatesOf(res.json());
    expect(c).toEqual({ studentCode: firstCode, branchName: expect.any(String), inScope: false });
    expect(JSON.stringify(res.json())).not.toContain(firstId);
    expect(JSON.stringify(res.json())).not.toContain("Hoàng Minh");
  });

  it("different birth date and no phone match → created without warning", async () => {
    const owner = await w.as("owner");
    const res = await owner.post(
      "/api/v1/students",
      newChild(w.org.branchA, { fullName: "Hoàng Minh Đức (GIẢ LẬP)", dateOfBirth: "2021-04-21" }),
    );
    expect(res.statusCode, res.body).toBe(201);
  });

  it("duplicateAcknowledged: true ('Đây là trẻ khác') saves a new record; nothing is merged", async () => {
    const managerA = await w.as("managerA");
    const res = await managerA.post(
      "/api/v1/students",
      newChild(w.org.branchA, {
        fullName: "Hoàng Minh Đức (GIẢ LẬP)",
        dateOfBirth: "2020-04-21",
        duplicateAcknowledged: true,
      }),
    );
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json().id).not.toBe(firstId);
    const first = await admin
      .selectFrom("students")
      .select(["enrollment_status", "merged_into_id"])
      .where("id", "=", firstId)
      .executeTakeFirstOrThrow();
    expect(first).toEqual({ enrollment_status: "intake", merged_into_id: null });
  });
});
