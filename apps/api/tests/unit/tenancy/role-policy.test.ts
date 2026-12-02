import { describe, expect, it } from "vitest";
import type { TenantContext } from "../../../src/modules/authz/index.ts";
import { canAssign, canManageMember, scopeValid } from "../../../src/modules/tenancy/domain/role-policy.ts";

// TC-06, TC-10 (FR-010, FR-010a): no privilege escalation.
const ctx = (activeRole: TenantContext["activeRole"], branches: string[] | "org"): TenantContext => ({
  userId: "u",
  organizationId: "o",
  activeRole,
  requestId: "r",
  mfaVerified: true,
  lastAuthAt: new Date(),
  scopes: branches === "org" ? [{ kind: "org" }] : branches.map((branchId) => ({ kind: "branch", branchId })),
});
const owner = ctx("owner", "org");
const mgrA = ctx("branch_manager", ["A"]);

describe("role assignment policy", () => {
  it("enforces valid scopes per role", () => {
    expect(scopeValid({ role: "owner", branchId: "A" })).toBe(false);
    expect(scopeValid({ role: "teacher", branchId: null })).toBe(false);
    expect(scopeValid({ role: "branch_manager", branchId: null })).toBe(false);
    expect(scopeValid({ role: "specialist", branchId: null })).toBe(true);
  });
  it("owner may assign every role with a valid scope", () => {
    for (const r of [
      { role: "owner", branchId: null },
      { role: "branch_manager", branchId: "B" },
      { role: "parent", branchId: null },
    ] as const)
      expect(canAssign(owner, r)).toBe(true);
  });
  it("branch manager may assign only teacher/specialist/admin_staff/parent in own branch", () => {
    expect(canAssign(mgrA, { role: "teacher", branchId: "A" })).toBe(true);
    expect(canAssign(mgrA, { role: "parent", branchId: "A" })).toBe(true);
    expect(canAssign(mgrA, { role: "teacher", branchId: "B" })).toBe(false);
    expect(canAssign(mgrA, { role: "specialist", branchId: null })).toBe(false);
    expect(canAssign(mgrA, { role: "branch_manager", branchId: "A" })).toBe(false);
    expect(canAssign(mgrA, { role: "owner", branchId: null })).toBe(false);
  });
  it("other roles may assign nothing", () => {
    for (const role of ["specialist", "teacher", "parent", "admin_staff"] as const)
      expect(canAssign(ctx(role, ["A"]), { role: "teacher", branchId: "A" })).toBe(false);
  });
  it("FR-010a: manager acts only on people entirely inside the branch and not in management", () => {
    expect(
      canManageMember(mgrA, [
        { role: "teacher", branchId: "A" },
        { role: "parent", branchId: "A" },
      ]),
    ).toBe(true);
    expect(
      canManageMember(mgrA, [
        { role: "teacher", branchId: "A" },
        { role: "teacher", branchId: "B" },
      ]),
    ).toBe(false);
    expect(canManageMember(mgrA, [{ role: "specialist", branchId: null }])).toBe(false);
    expect(canManageMember(mgrA, [{ role: "branch_manager", branchId: "A" }])).toBe(false);
    expect(canManageMember(mgrA, [])).toBe(false);
    expect(canManageMember(owner, [{ role: "owner", branchId: null }])).toBe(true);
  });
});
