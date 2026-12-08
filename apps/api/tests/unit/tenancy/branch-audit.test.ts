import { describe, expect, it } from "vitest";
import { redactSnapshot } from "../../../src/modules/audit/index.ts";
import "../../../src/modules/tenancy/audit.ts";

// 002 T191 (FR-078a): the branch code (old → new) is kept in branch snapshots; every other "code" key stays dropped.
describe("branch audit snapshots", () => {
  it("keeps branchCode, drops secrets named *code*", () => {
    expect(redactSnapshot("branch", { branchCode: "CN001", name: "CN (giả lập)" })).toEqual({
      branchCode: "CN001",
      name: "CN (giả lập)",
    });
    expect(
      redactSnapshot("branch", { code: "x", activationCode: "y", recoveryCode: "z", xbranchCode: "w" }),
    ).toEqual({});
  });
});
