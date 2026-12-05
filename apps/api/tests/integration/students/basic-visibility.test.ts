import { StudentDetail, StudentSearchResponse } from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { assign, insertStudent } from "../../support/students-fixtures.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";

// T042 (TC-01, US1-4, US1-5, SC-003): admin staff sees S0/S1 only; a manager of another branch gets 404 + audited
// access.denied; search never returns children outside the caller's scope.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let childA: string;
let childB: string;

beforeAll(async () => {
  w = await us1World(admin, appDb, "PhamVi");
  childA = await insertStudent(admin, w.org, { label: "Tìm Kiếm A" });
  childB = await insertStudent(admin, w.org, { branchId: w.org.branchB, label: "Tìm Kiếm B" });
  await assign(admin, w.org, childA, w.staff.teacherAMembershipId, "lead_teacher");
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const search = async (role: Parameters<Us1World["as"]>[0], body: Record<string, unknown>) => {
  const b = await w.as(role);
  const res = await b.post("/api/v1/students/search", body);
  expect(res.statusCode, res.body).toBe(200);
  return StudentSearchResponse.parse(res.json());
};

describe("basic visibility", () => {
  it("admin staff (HC) reads S0 + S1 only: guardians tab yes, professional tabs no", async () => {
    const hc = await w.as("adminStaff");
    const res = await hc.get(`/api/v1/students/${childA}`);
    expect(res.statusCode, res.body).toBe(200);
    const d = StudentDetail.parse(res.json());
    expect(d.dateOfBirth).toBe("2020-03-14");
    expect(d.tabs.sort()).toEqual(["documents", "guardians", "history", "overview"].sort());
    expect(d.tabs).not.toContain("development");
    expect(d.tabs).not.toContain("external_records");
  });

  it("teacher assigned: S0 + S2 — no S1 fields (absent, not null)", async () => {
    const t = await w.as("teacherA");
    const res = await t.get(`/api/v1/students/${childA}`);
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    expect("dateOfBirth" in body).toBe(false);
    expect("adminNote" in body).toBe(false);
    expect(body.tabs).toContain("strengths_needs");
    expect(body.tabs).not.toContain("external_records");
  });

  it("branch-scoped specialist without assignment sees S0 only (overview tab only)", async () => {
    const sp = await w.as("freeSpecialist");
    const res = await sp.get(`/api/v1/students/${childA}`);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().tabs).toEqual(["overview"]);
    expect("dateOfBirth" in res.json()).toBe(false);
  });

  it("manager of branch B opening a child of branch A → 404 like a missing child + audit access.denied", async () => {
    const mb = await w.as("managerB");
    const before = (await auditRows(admin, w.org.orgId, "access.denied", childA)).length;
    const res = await mb.get(`/api/v1/students/${childA}`);
    expect(res.statusCode).toBe(404);
    const missing = await mb.get(`/api/v1/students/0190aaaa-0000-7000-8000-000000000000`);
    expect(missing.statusCode).toBe(404);
    expect(res.body).toBe(missing.body);
    const after = await auditRows(admin, w.org.orgId, "access.denied", childA);
    expect(after.length).toBe(before + 1);
  });

  it("unassigned teacher → 404", async () => {
    const t = await w.as("freeTeacher");
    expect((await t.get(`/api/v1/students/${childA}`)).statusCode).toBe(404);
  });

  it("search by name (≥ 2 chars, no diacritics) only returns children in scope", async () => {
    const mb = await w.as("managerB");
    const r1 = await search("managerB", { q: "tim kiem" });
    expect(r1.items.map((i) => i.id)).toEqual([childB]);
    const r2 = await search("managerA", { q: "Tìm Kiếm" });
    expect(r2.items.map((i) => i.id)).toEqual([childA]);
    const r3 = await search("owner", { q: "tim KIEM" });
    expect(r3.items.map((i) => i.id).sort()).toEqual([childA, childB].sort());
    // the teacher sees only the assigned child
    const r4 = await search("teacherA", {});
    expect(r4.items.map((i) => i.id)).toEqual([childA]);
    // branch filter outside scope returns nothing (not an error that confirms existence)
    const r5 = await search("managerA", { branchId: w.org.branchB });
    expect(r5.items).toEqual([]);
    expect((await mb.post("/api/v1/students/search", { q: "x" })).statusCode).toBe(400);
  });

  it("search by student code and filters (status, no_assignee)", async () => {
    const code = (
      await admin
        .selectFrom("students")
        .select("student_code")
        .where("id", "=", childB)
        .executeTakeFirstOrThrow()
    ).student_code;
    const byCode = await search("owner", { q: code });
    expect(byCode.items.map((i) => i.id)).toEqual([childB]);
    const noAssignee = await search("owner", { q: "tim kiem", flags: ["no_assignee"] });
    expect(noAssignee.items.map((i) => i.id)).toEqual([childB]);
    const intake = await search("owner", { q: "tim kiem", status: ["intake"] });
    expect(intake.items).toEqual([]);
    const listed = await search("owner", { q: "tim kiem a" });
    expect(listed.items[0]!.assignees).toEqual([
      {
        membershipId: w.staff.teacherAMembershipId,
        displayName: expect.any(String),
        careRole: "lead_teacher",
      },
    ]);
  });

  it("parent role cannot use the staff list (empty) and cannot open the child without a verified link", async () => {
    const p = await w.as("parent");
    const r = await p.post("/api/v1/students/search", {});
    expect(r.statusCode).toBe(404);
    expect((await p.get(`/api/v1/students/${childA}`)).statusCode).toBe(404);
  });
});
