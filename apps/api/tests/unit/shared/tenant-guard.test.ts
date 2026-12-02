import { describe, expect, it } from "vitest";
import { findForeignOrganizationId } from "../../../src/shared/http/tenant-guard.ts";

// TC-44 (input part): forged organization identifiers in body/query are detected.
const ORG = "0193a0b0-0000-7000-8000-000000000001";
describe("findForeignOrganizationId", () => {
  it("accepts input without organization identifiers or with the same one", () => {
    expect(findForeignOrganizationId({ name: "x" }, ORG)).toBeNull();
    expect(findForeignOrganizationId({ organizationId: ORG }, ORG)).toBeNull();
  });
  it("detects a different organization id at any nesting level and key spelling", () => {
    expect(findForeignOrganizationId({ orgId: "other" }, ORG)).toBe("other");
    expect(findForeignOrganizationId({ filter: { organization_id: "x2" } }, ORG)).toBe("x2");
    expect(findForeignOrganizationId([{ a: [{ org_id: "x3" }] }], ORG)).toBe("x3");
  });
});
