import { describe, expect, it } from "vitest";
import { headerKey } from "../../../src/modules/imports/domain/mapping.ts";
import { branchLookup } from "../../../src/modules/imports/domain/validate.ts";

// 002 T192 (FR-078a): the Excel branch column accepts the branch code or its name; ambiguous keys are refused.
describe("branchLookup", () => {
  const ref = (id: string) => ({ id, inScope: true, active: true });
  it("finds a branch by code or by name, case/accent-insensitive", () => {
    const m = branchLookup([
      { code: "CN001", name: "Chi nhánh Hoa Sen (giả lập)", ref: ref("b1") },
      { code: "Q7-HCM", name: "Chi nhánh Quận 7 (giả lập)", ref: ref("b2") },
    ]);
    expect(m.get(headerKey("cn001"))?.id).toBe("b1");
    expect(m.get(headerKey("chi nhanh hoa sen (gia lap)"))?.id).toBe("b1");
    expect(m.get(headerKey("q7-hcm"))?.id).toBe("b2");
    expect(m.get(headerKey("CN002"))).toBeUndefined();
  });
  it("drops a key that would name two branches (no guess)", () => {
    const m = branchLookup([
      { code: "CN001", name: "CN002", ref: ref("b1") },
      { code: "CN002", name: "Chi nhánh B", ref: ref("b2") },
    ]);
    expect(m.get(headerKey("CN002"))).toBeUndefined();
    expect(m.get(headerKey("CN001"))?.id).toBe("b1");
    expect(m.get(headerKey("Chi nhánh B"))?.id).toBe("b2");
  });
});
