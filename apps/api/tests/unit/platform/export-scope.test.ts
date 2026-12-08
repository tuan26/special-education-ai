import { describe, expect, it } from "vitest";
import type { TenantContext } from "../../../src/modules/authz/index.ts";
import {
  buildScopeStamp,
  parseStamp,
  scopeChangeReason,
} from "../../../src/modules/platform/export/scope.ts";

// 002 T193 (FR-065a): pure part of the shared export check — stamp shape and role/scope coverage.
const A = "0190b5a0-0000-7000-8000-00000000000a";
const B = "0190b5a0-0000-7000-8000-00000000000b";
const ctx = (role: TenantContext["activeRole"], branches: string[] | "org"): TenantContext => ({
  userId: "u1",
  organizationId: "o1",
  activeRole: role,
  scopes: branches === "org" ? [{ kind: "org" }] : branches.map((branchId) => ({ kind: "branch", branchId })),
  requestId: "r",
  mfaVerified: true,
  lastAuthAt: new Date(),
});

describe("buildScopeStamp", () => {
  it("org-wide owner → scope org; manager → its branches, or the branch filter / child's branch only", () => {
    expect(buildScopeStamp(ctx("owner", "org"), "org_admin", "export.org_admin")).toMatchObject({
      scope: "org",
      role: "owner",
      requestedBy: "u1",
    });
    const m = ctx("branch_manager", [B, A]);
    expect(buildScopeStamp(m, "audit_events", "export.audit_events").scope).toEqual([A, B].sort());
    expect(buildScopeStamp(m, "students.list", "export.students_list", { branchId: A })).toMatchObject({
      scope: [A],
      branchId: A,
    });
    expect(
      buildScopeStamp(m, "students.full_bundle", "export.student_bundle", { narrowTo: B }).scope,
    ).toEqual([B]);
  });
});

describe("scopeChangeReason", () => {
  const m2 = ctx("branch_manager", [A, B]);
  const stamp = buildScopeStamp(m2, "audit_events", "export.audit_events");
  it("covered while role and scope still hold (a wider scope is fine)", () => {
    expect(scopeChangeReason(m2, stamp, "export.audit_events", "audit_events")).toBeNull();
    expect(
      scopeChangeReason(ctx("branch_manager", [A, B, "c"]), stamp, "export.audit_events", "audit_events"),
    ).toBeNull();
  });
  it("role switched, role lost, scope narrowed, branch filter out of scope, wrong key", () => {
    expect(scopeChangeReason(ctx("teacher", [A]), stamp, "export.audit_events", "audit_events")).toBe(
      "role_switched",
    );
    expect(scopeChangeReason(ctx("branch_manager", []), stamp, "export.audit_events", "audit_events")).toBe(
      "role_lost",
    );
    expect(scopeChangeReason(ctx("branch_manager", [A]), stamp, "export.audit_events", "audit_events")).toBe(
      "scope_narrowed",
    );
    const perBranch = buildScopeStamp(m2, "students.list", "export.students_list", { branchId: B });
    expect(
      scopeChangeReason(ctx("branch_manager", [A]), perBranch, "export.students_list", "students.list"),
    ).toBe("branch_out_of_scope");
    expect(
      scopeChangeReason(ctx("branch_manager", [B]), perBranch, "export.students_list", "students.list"),
    ).toBeNull();
    expect(scopeChangeReason(m2, stamp, "export.audit_events", "org_admin")).toBe("export_key");
    expect(scopeChangeReason(m2, stamp, undefined, "audit_events")).toBe("export_key");
  });
  it("org stamp needs an org-wide requester now", () => {
    const o = buildScopeStamp(ctx("owner", "org"), "org_admin", "export.org_admin");
    expect(scopeChangeReason(ctx("owner", "org"), o, "export.org_admin", "org_admin")).toBeNull();
  });
  it("parseStamp rejects anything malformed (fail closed)", () => {
    expect(parseStamp(null)).toBeNull();
    expect(parseStamp({ v: 2 })).toBeNull();
    expect(parseStamp({ v: 1, requestedBy: "u", exportKey: "k", scope: 3 })).toBeNull();
    expect(parseStamp(stamp)).toEqual(stamp);
  });
});
