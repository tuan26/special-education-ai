import { describe, expect, it } from "vitest";
import { parseDate } from "../../../src/modules/imports/domain/dates.ts";
import type { BatchMapping, ImportField } from "../../../src/modules/imports/domain/fields.ts";
import { checkMapping, headerKey, suggestMapping } from "../../../src/modules/imports/domain/mapping.ts";
import {
  splitNameAndPhone,
  validateRow,
  type ValidationLookups,
} from "../../../src/modules/imports/domain/validate.ts";
import { normalizePhoneVN, normalizeVietnameseName } from "../../../src/modules/students/index.ts";
import { buildSpreadsheet } from "../../fixtures/imports/build.ts";
import { spreadsheetReader } from "../../../src/modules/imports/infra/xlsx-reader.ts";

// T123 (FR-057, US7-1, US7-5): suggestions from headers without accents / abbreviations, "Họ" + "Tên" merged,
// "Họ tên mẹ – SĐT" split, dates dd/mm/yyyy, yyyy-mm-dd, Excel serials, ambiguous dates, diagnosis columns refused.
const fieldsOf = (headers: string[]) => suggestMapping(headers).columns.map((c) => c.field);

describe("suggestMapping", () => {
  it("US7-1: “Họ và tên bé”, “NS”, “SĐT mẹ”", () => {
    expect(fieldsOf(["Họ và tên bé", "NS", "SĐT mẹ"])).toEqual([
      "student.fullName",
      "student.dateOfBirth",
      "guardian.phone",
    ]);
  });

  it.each(["A", "B", "C"] as const)("maps every column of fixture style %s", async (style) => {
    const f = await buildSpreadsheet(style);
    const sheet = await spreadsheetReader.readSheet(f.buffer, style === "C" ? "csv" : "xlsx", {});
    expect(fieldsOf(sheet.header)).toEqual([
      "student.fullName",
      "student.dateOfBirth",
      "student.gender",
      "enrollment.branch",
      "enrollment.startsOn",
      "guardian.fullName",
      "guardian.phone",
      "guardian.relation",
      "profile.interest",
      "profile.strength",
    ] satisfies ImportField[]);
  });

  it("“Họ” + “Tên” columns, “Họ tên mẹ – SĐT”, unknown columns left unmapped, a field suggested once", () => {
    expect(fieldsOf(["Họ", "Tên", "Họ tên mẹ – SĐT", "Ghi chú", "Ngày sinh", "Ngay sinh"])).toEqual([
      "student.lastName",
      "student.givenName",
      "guardian.nameAndPhone",
      null,
      "student.dateOfBirth",
      null,
    ]);
  });

  it("US7-5: diagnosis / medical columns are never suggested and flagged forbidden", () => {
    const s = suggestMapping(["Chẩn đoán", "Chuan doan", "Kết quả khám", "Họ tên"]);
    expect(s.columns.map((c) => [c.field, c.forbidden])).toEqual([
      [null, true],
      [null, true],
      [null, true],
      ["student.fullName", false],
    ]);
    const headers = ["Họ tên", "Ngày sinh", "Chi nhánh", "Ngày bắt đầu", "Chẩn đoán"];
    const cols = headers.map((header, index) => ({
      index,
      header,
      field: (index === 4
        ? "profile.supportNeed"
        : suggestMapping(headers).columns[index]!.field) as ImportField,
    }));
    expect(checkMapping(cols, headers)).toContain(
      "Cột chẩn đoán/hồ sơ khám không thể nhập; cột này sẽ bị bỏ qua",
    );
  });

  it("headerKey strips accents, đ, punctuation and case", () => {
    expect(headerKey("  SĐT Mẹ / Bố ")).toBe("sdt me bo");
  });

  it("checkMapping requires name, birth date, branch and start date", () => {
    expect(checkMapping([{ index: 0, header: "Họ tên", field: "student.fullName" }], ["Họ tên"])).toEqual([
      "Cần ánh xạ cột cho trường bắt buộc: Ngày sinh",
      "Cần ánh xạ cột cho trường bắt buộc: Chi nhánh",
      "Cần ánh xạ cột cho trường bắt buộc: Ngày bắt đầu học",
    ]);
    expect(checkMapping([{ index: 0, header: "Họ", field: "student.lastName" }], ["Họ"])).toContain(
      "Cần ánh xạ cả cột Họ và cột Tên",
    );
  });
});

describe("parseDate", () => {
  it.each([
    ["17/05/2020", "dmy", "2020-05-17"],
    ["7/5/2020", "dmy", "2020-05-07"],
    ["2020-05-17", "dmy", "2020-05-17"],
    ["2020-05-17", "auto", "2020-05-17"],
    ["05/17/2020", "mdy", "2020-05-17"],
    ["17/05/2020", "auto", "2020-05-17"],
    ["43968", "dmy", "2020-05-17"],
    ["43968.0", "auto", "2020-05-17"],
  ] as const)("%s (%s) → %s", (v, f, out) => {
    expect(parseDate(v, f)).toEqual({ ok: true, date: out });
  });

  it.each([
    ["31/02/2020", "dmy", "invalid_date"],
    ["2019-02-30", "dmy", "invalid_date"],
    ["không rõ", "dmy", "invalid_date"],
    ["03/04/2020", "auto", "ambiguous_date"],
    ["60", "dmy", "invalid_date"],
  ] as const)("%s (%s) → %s", (v, f, codeOut) => {
    expect(parseDate(v, f)).toEqual({ ok: false, code: codeOut });
  });
});

describe("validateRow", () => {
  const lookups: ValidationLookups = {
    branches: new Map([
      [headerKey("Chi nhánh 1"), { id: "b1", inScope: true, active: true }],
      [headerKey("Chi nhánh 2"), { id: "b2", inScope: false, active: true }],
    ]),
    today: "2026-12-06",
    normalizePhone: normalizePhoneVN,
    normalizeEmail: (v) => (v.includes("@") ? v.toLowerCase() : null),
    normalizeName: normalizeVietnameseName,
  };
  const mapping = (fields: (ImportField | null)[]): BatchMapping => ({
    columns: fields.map((field, index) => ({ index, header: `c${index}`, field })),
    dateFormat: "dmy",
    s2SourceCodes: { "profile.interest": "N4_PARENT_REPORTED" },
  });
  const cells = (...v: string[]) => Object.fromEntries(v.map((x, i) => [String(i), x]));
  const base: ImportField[] = [
    "student.lastName",
    "student.givenName",
    "student.dateOfBirth",
    "enrollment.branch",
    "enrollment.startsOn",
  ];

  it("merges Họ + Tên, normalizes dates, keeps S2 values apart", () => {
    const r = validateRow(
      cells("Nguyễn  Văn", "An (GIẢ LẬP)", "17/05/2020", "chi nhanh 1", "2025-09-01", "xếp khối"),
      mapping([...base, "profile.interest"]),
      lookups,
      { hasFormula: false },
    );
    expect(r.issues).toEqual([]);
    expect(r.normalized).toEqual({
      student: { fullName: "Nguyễn Văn An (GIẢ LẬP)", dateOfBirth: "2020-05-17" },
      enrollment: { branchId: "b1", startsOn: "2025-09-01" },
    });
    expect(r.s2).toEqual([{ field: "profile.interest", column: 5, content: "xếp khối" }]);
  });

  it("splits “Họ tên mẹ – SĐT” into guardian name + phone (needs a relation)", () => {
    expect(splitNameAndPhone("Trần Thị Mẹ (GIẢ LẬP) – 0912 345 678")).toEqual({
      name: "Trần Thị Mẹ (GIẢ LẬP)",
      phone: "0912 345 678",
    });
    expect(splitNameAndPhone("Trần Thị Mẹ")).toBeNull();
    const r = validateRow(
      cells(
        "Lê",
        "Bé (GIẢ LẬP)",
        "01/01/2021",
        "Chi nhánh 1",
        "01/09/2025",
        "Trần Thị Mẹ (GIẢ LẬP) - 0912345678",
        "Mẹ",
      ),
      mapping([...base, "guardian.nameAndPhone", "guardian.relation"]),
      lookups,
      { hasFormula: false },
    );
    expect(r.normalized?.guardian).toEqual({
      fullName: "Trần Thị Mẹ (GIẢ LẬP)",
      phone: "+84912345678",
      relationType: "mother",
    });
  });

  it("errors carry the column and a Vietnamese reason; the cell value is never repeated", () => {
    const r = validateRow(
      cells(
        "Lê",
        "Bé (GIẢ LẬP)",
        "31/02/2020",
        "Chi nhánh 2",
        "",
        "Trần Thị X (GIẢ LẬP)",
        "12345",
        "Hàng xóm",
      ),
      mapping([...base, "guardian.fullName", "guardian.phone", "guardian.relation"]),
      lookups,
      { hasFormula: true },
    );
    expect(r.normalized).toBeNull();
    expect(r.issues.map((i) => [i.code, i.column, i.severity])).toEqual([
      ["invalid_date", 2, "error"],
      ["required", 4, "error"],
      ["branch_out_of_scope", 3, "error"],
      ["invalid_phone", 6, "error"],
      ["unknown_relation", 7, "error"],
      ["formula", null, "warning"],
    ]);
    expect(r.issues[0]!.messageVi).toMatch(/Ngày sinh không hợp lệ/);
    expect(JSON.stringify(r.issues)).not.toMatch(/31\/02|12345|Hàng xóm/);
  });
});
