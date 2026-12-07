import { describe, expect, it } from "vitest";
import { toCsv } from "../../../src/modules/platform/index.ts";
import { pseudonymize, PSEUDONYMIZED_NOTE, type PseudoInput } from "../../../src/modules/students/index.ts";

// T151 (US11, SC-010, FR-067): pseudonymized export — 0 direct identifiers, 0 free text, age in months, a new random
// code per export, categories with fewer than 5 children merged into "khác", note "vẫn là dữ liệu cá nhân".
const child = (i: number, over: Partial<PseudoInput> = {}): PseudoInput => ({
  ageMonths: 30 + i,
  gender: i % 2 ? "Nam" : "Nữ",
  branch: i < 12 ? "Chi nhánh A (GIẢ LẬP)" : "Chi nhánh nhỏ (GIẢ LẬP)",
  status: "Đang học",
  domains: { COMMUNICATION: "Có dữ liệu" },
  consents: { M1_EDUCATION_RECORD: "Đồng ý" },
  profileItemCount: i % 3,
  ...over,
});
const children = Array.from({ length: 14 }, (_, i) => child(i));

/** The only values a categorical cell may take (fixed vocabularies), plus "khác". */
const VOCAB = new Set([
  "khác",
  "Nam",
  "Nữ",
  "Khác",
  "Không ghi",
  "Chi nhánh A (GIẢ LẬP)",
  "Chi nhánh nhỏ (GIẢ LẬP)",
  "Tiếp nhận",
  "Đang học",
  "Tạm nghỉ",
  "Đã nghỉ",
  "Có dữ liệu",
  "Chưa rõ",
  "Chưa đánh giá",
  "Chưa có dữ liệu",
  "Đồng ý",
  "Từ chối",
  "Đã rút",
  "Mâu thuẫn",
  "Chưa có",
]);

describe("pseudonymize", () => {
  it("has the personal-data note and only code, age in months, categories and counts", () => {
    const [note, data] = pseudonymize(children);
    expect(note!.columns[0]!.header).toBe(PSEUDONYMIZED_NOTE);
    expect(PSEUDONYMIZED_NOTE).toBe("Dữ liệu bí danh hóa — vẫn là dữ liệu cá nhân, không phải ẩn danh");
    const headers = data!.columns.map((c) => c.header.toLowerCase());
    for (const banned of [
      "họ tên",
      "tên thường gọi",
      "mã học sinh",
      "ngày sinh",
      "giám hộ",
      "địa chỉ",
      "điện thoại",
      "phụ trách",
      "ghi chú",
      "nội dung",
      "mô tả",
    ])
      expect(headers.join("|")).not.toContain(banned);
    // A photo column would be named "Ảnh"; "Đồng ý: Ảnh của trẻ" is only the consent state of that purpose.
    expect(headers.filter((h) => h.includes("ảnh") && !h.startsWith("đồng ý:"))).toEqual([]);
    expect(data!.rows).toHaveLength(14);
    for (const row of data!.rows) {
      for (const [k, v] of Object.entries(row)) {
        if (k === "code") expect(v).toMatch(/^[A-Z2-9]{10}$/);
        else if (k === "age" || k === "items") expect(typeof v).toBe("number");
        else expect(VOCAB.has(String(v)), `${k}=${String(v)}`).toBe(true); // 0 free text
      }
    }
    expect(data!.rows.map((r) => r.age).sort()).toEqual(children.map((c) => c.ageMonths).sort());
  });

  it("merges groups of fewer than 5 children into 'khác'", () => {
    const [, data] = pseudonymize(children);
    const branches = data!.rows.map((r) => r.branch);
    expect(branches.filter((b) => b === "Chi nhánh A (GIẢ LẬP)")).toHaveLength(12);
    expect(branches.filter((b) => b === "khác")).toHaveLength(2); // the 2-child branch is not shown
    const one = pseudonymize([...children.slice(0, 13), child(13, { status: "Tạm nghỉ" })])[1]!;
    expect(one.rows.map((r) => r.status)).not.toContain("Tạm nghỉ");
  });

  it("uses a new random code for every export and never keeps the input order", () => {
    const a = pseudonymize(children)[1]!.rows.map((r) => r.code);
    const b = pseudonymize(children)[1]!.rows.map((r) => r.code);
    expect(new Set(a).size).toBe(14);
    expect(a.filter((c) => b.includes(c))).toEqual([]);
    const orders = new Set(
      Array.from({ length: 5 }, () =>
        pseudonymize(children)[1]!
          .rows.map((r) => r.age)
          .join(","),
      ),
    );
    expect(orders.size).toBeGreaterThan(1);
  });

  it("CSV output starts with the note", () => {
    const csv = toCsv(pseudonymize(children)).toString("utf8");
    expect(csv.slice(0, 300)).toContain(PSEUDONYMIZED_NOTE);
  });
});
