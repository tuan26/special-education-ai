import { beforeEach, describe, expect, it } from "vitest";
import { validateChild, validateGuardian } from "@/components/students/create-wizard/validation";
import { chooseDataSourceKind } from "@/lib/students/data-source";
import { ageLabel, initials } from "@/lib/students/format";
import { createMockStudentData, resetMockStore } from "@/lib/students/mock-adapter";
import { MOCK_BRANCHES, MOCK_STAFF, MOCK_STUDENTS } from "@/lib/students/mock-fixtures";
import { normalizeForSearch } from "@/lib/students/search";

describe("adapter selection (synthetic data never in production)", () => {
  it("uses the synthetic adapter only in development/test builds that ask for it", () => {
    expect(
      chooseDataSourceKind({ NEXT_PUBLIC_STUDENT_DATA_SOURCE: "mock", NEXT_PUBLIC_APP_ENV: "test" }),
    ).toBe("mock");
    expect(
      chooseDataSourceKind({ NEXT_PUBLIC_STUDENT_DATA_SOURCE: "mock", NEXT_PUBLIC_APP_ENV: "development" }),
    ).toBe("mock");
  });
  it("falls back to the real API in production, staging or an unset environment", () => {
    for (const env of ["production", "staging", undefined, ""])
      expect(
        chooseDataSourceKind({ NEXT_PUBLIC_STUDENT_DATA_SOURCE: "mock", NEXT_PUBLIC_APP_ENV: env }),
      ).toBe("http");
    expect(chooseDataSourceKind({ NEXT_PUBLIC_APP_ENV: "test" })).toBe("http");
  });
});

describe("helpers", () => {
  it("searches without accents (FR-009)", () => {
    expect(normalizeForSearch("Đặng  Quốc Anh")).toBe("dang quoc anh");
    expect(normalizeForSearch("Lê Ngọc Hân")).toBe("le ngoc han");
  });
  it("age from birth month; months under 3 years", () => {
    const today = new Date(2026, 11, 4);
    expect(ageLabel("2020-03-01", today)).toBe("6 tuổi");
    expect(ageLabel("2024-08-01", today)).toBe("2 tuổi 4 tháng");
    expect(ageLabel("2026-05-01", today)).toBe("7 tháng");
  });
  it("initials ignore the synthetic suffix", () => {
    expect(initials("Trần Gia Bảo")).toBe("GB");
    expect(initials("Cô Mai Anh (GIẢ LẬP)")).toBe("MA");
  });
});

describe("create form validation (FR-001, FR-082)", () => {
  const now = new Date("2026-12-04T00:00:00Z");
  const ok = {
    fullName: "A",
    dateOfBirth: "2020-01-02",
    monthOnly: false,
    branchId: "b",
    startsOn: "2026-12-04",
    preferredName: "",
  };
  it("requires exactly the 4 child fields", () => {
    expect(validateChild(ok, now)).toEqual({});
    expect(
      Object.keys(
        validateChild({ ...ok, fullName: "", dateOfBirth: "", branchId: "", startsOn: "" }, now),
      ).sort(),
    ).toEqual(["branchId", "dateOfBirth", "fullName", "startsOn"]);
    expect(validateChild({ ...ok, preferredName: "" }, now)).toEqual({});
  });
  it("rejects a birth date in the future, accepts month precision", () => {
    expect(validateChild({ ...ok, dateOfBirth: "2027-01-01" }, now).dateOfBirth).toBe(
      "Ngày sinh không thể ở tương lai.",
    );
    expect(validateChild({ ...ok, dateOfBirth: "2020-05", monthOnly: true }, now)).toEqual({});
  });
  it("guardian step: empty = skipped; started = all 3 fields", () => {
    expect(validateGuardian({ fullName: "", phone: "", relationType: "" })).toEqual({});
    expect(Object.keys(validateGuardian({ fullName: "X", phone: "", relationType: "" })).sort()).toEqual([
      "guardianPhone",
      "relationType",
    ]);
    expect(
      validateGuardian({ fullName: "X", phone: "123", relationType: "mother" }).guardianPhone,
    ).toBeDefined();
    expect(validateGuardian({ fullName: "X", phone: "0900 000 000", relationType: "mother" })).toEqual({});
  });
});

describe("synthetic adapter imitates the access rules of the contract", () => {
  beforeEach(() => resetMockStore());

  it("fixtures are synthetic and marked", () => {
    expect(MOCK_BRANCHES.every((b) => b.name.includes("(GIẢ LẬP)"))).toBe(true);
    expect(Object.values(MOCK_STAFF).every((s) => s.displayName.includes("(GIẢ LẬP)"))).toBe(true);
    expect(MOCK_STUDENTS.length).toBeGreaterThan(10);
  });

  it("owner sees everyone, every row synthetic, sorted by given name (not by progress)", async () => {
    const r = await createMockStudentData({ role: "owner" }).search({});
    expect(r.items).toHaveLength(MOCK_STUDENTS.length);
    expect(r.items.every((s) => s.isSynthetic)).toBe(true);
    const given = r.items.map((s) => s.fullName.split(" ").at(-1)!);
    expect(given).toEqual([...given].sort((a, b) => a.localeCompare(b, "vi")));
  });

  it("branch manager only sees their branch; teacher only assigned children without management flags", async () => {
    const mgr = await createMockStudentData({
      role: "branch_manager",
      branchId: MOCK_BRANCHES[1]!.id,
    }).search({});
    expect(mgr.items.every((s) => s.branchId === MOCK_BRANCHES[1]!.id)).toBe(true);
    const teacher = await createMockStudentData({ role: "teacher" }).search({});
    expect(teacher.items.length).toBeGreaterThan(0);
    expect(
      teacher.items.every((s) => s.assignees.some((a) => a.membershipId === MOCK_STAFF.maiAnh.membershipId)),
    ).toBe(true);
    expect(teacher.items.every((s) => s.completeness === undefined && s.flags === undefined)).toBe(true);
  });

  it("parents get nothing; out-of-scope reads answer not found", async () => {
    expect((await createMockStudentData({ role: "parent" }).search({})).items).toEqual([]);
    const notAssigned = MOCK_STUDENTS.find(
      (s) => !s.assignees.some((a) => a.membershipId === MOCK_STAFF.maiAnh.membershipId),
    )!;
    await expect(
      createMockStudentData({ role: "teacher" }).getTeacherCard(notAssigned.id),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      createMockStudentData({ role: "teacher" }).getSpecialistOverview(MOCK_STUDENTS[0]!.id),
    ).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      createMockStudentData({ role: "teacher" }).listGuardians(MOCK_STUDENTS[0]!.id),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("search needs ≥ 2 characters, accent-insensitive; flags filter", async () => {
    const src = createMockStudentData({ role: "owner" });
    expect((await src.search({ q: "b" })).items).toHaveLength(MOCK_STUDENTS.length);
    expect((await src.search({ q: "gia bao" })).items.map((s) => s.fullName)).toEqual(["Trần Gia Bảo"]);
    const unassigned = await src.search({ flags: ["no_assignee"] });
    expect(unassigned.items.length).toBeGreaterThan(0);
    expect(unassigned.items.every((s) => s.assignees.length === 0)).toBe(true);
  });

  it("tabs follow the role (hidden, not disabled)", async () => {
    const id = MOCK_STUDENTS[0]!.id;
    expect((await createMockStudentData({ role: "owner" }).getStudent(id)).tabs).toHaveLength(7);
    const teacher = await createMockStudentData({ role: "teacher" }).getStudent(id);
    expect(teacher.tabs).not.toContain("guardians");
    expect(teacher.tabs).not.toContain("external_records");
    expect(teacher.dateOfBirth).toBeUndefined();
  });

  it("duplicate check on create, then create after acknowledgement", async () => {
    const src = createMockStudentData({ role: "owner" });
    const input = {
      fullName: "Trần Gia Bảo",
      dateOfBirth: "2020-03-14",
      dobPrecision: "day" as const,
      branchId: MOCK_BRANCHES[0]!.id,
      startsOn: "2026-12-04",
    };
    const first = await src.createStudent(input);
    expect(first.kind).toBe("possible_duplicate");
    const second = await src.createStudent({ ...input, duplicateAcknowledged: true });
    expect(second.kind).toBe("created");
  });

  it("assignments: one lead per role; ending removes access", async () => {
    const src = createMockStudentData({ role: "owner" });
    const id = MOCK_STUDENTS[0]!.id;
    await expect(
      src.addAssignment(id, {
        membershipId: MOCK_STAFF.quang.membershipId,
        careRole: "lead_teacher",
        startsOn: "2026-12-04",
      }),
    ).rejects.toMatchObject({ status: 409 });
    const lead = (await src.listAssignments(id)).find((a) => a.careRole === "lead_teacher" && !a.endsOn)!;
    await src.endAssignment(lead.id, { endsOn: "2026-12-04", reasonCode: "manual" });
    const teacherView = await createMockStudentData({ role: "teacher" }).search({});
    expect(teacherView.items.some((s) => s.id === id)).toBe(false);
  });

  it("import preview: rejected fields carry position and reason, never the value (FQ-3)", async () => {
    const src = createMockStudentData({ role: "owner" });
    const s = await src.getMappingSuggestion("b");
    const mapping = Object.fromEntries(s.columns.map((c) => [c.column, c.suggested]));
    const preview = await src.confirmMapping("b", mapping);
    const rejected = preview.rows.flatMap((r) => r.rejectedFields);
    expect(rejected.length).toBeGreaterThan(0);
    for (const f of rejected) expect(Object.keys(f).sort()).toEqual(["column", "field", "reason"]);
    await expect(src.confirmMapping("b", { ...mapping, "Họ tên trẻ": null })).rejects.toMatchObject({
      status: 422,
    });
  });
});

describe("interactive demo session", () => {
  it("is never active in a build without the synthetic flags (unit tests run as such a build)", async () => {
    const demo = await import("@/lib/students/demo-session");
    expect(demo.demoAvailable()).toBe(false);
    demo.setDemoRole("chu-tt");
    expect(demo.readDemoSession()).toBeNull();
  });
});
