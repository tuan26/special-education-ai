import { describe, expect, it } from "vitest";
import { filterBranches } from "@/lib/org/branch-search";

// 002 T192 (FR-078a): branch list search by code or name.
describe("filterBranches", () => {
  const items = [
    { code: "CN001", name: "Chi nhánh Đống Đa (giả lập)" },
    { code: "Q7-HCM", name: "Cơ sở Quận 7 (giả lập)" },
  ];
  it("matches the code case-insensitively", () => {
    expect(filterBranches(items, "q7-h").map((b) => b.code)).toEqual(["Q7-HCM"]);
    expect(filterBranches(items, "cn001").map((b) => b.code)).toEqual(["CN001"]);
  });
  it("matches the name without accents; empty query keeps all", () => {
    expect(filterBranches(items, "dong da").map((b) => b.code)).toEqual(["CN001"]);
    expect(filterBranches(items, "  ")).toHaveLength(2);
    expect(filterBranches(items, "xyz")).toEqual([]);
  });
});
