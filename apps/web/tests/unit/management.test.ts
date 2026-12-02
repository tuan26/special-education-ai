import { describe, expect, it } from "vitest";
import { auditActionLabel, auditOutcomeLabel, auditRange, AUDIT_GROUPS } from "@/lib/audit";
import { assignableRoles, branchChoices, branchRule, canAssign, canManageMember } from "@/lib/org/roles";
import { sheetFields } from "@/lib/org/sheet";
import { vi } from "@/messages/vi";

const B1 = "b1";
const B2 = "b2";
const BRANCHES = [
  { id: B1, name: "CN 1 (giả lập)", status: "active" },
  { id: B2, name: "CN 2 (giả lập)", status: "active" },
  { id: "b3", name: "CN 3 (giả lập)", status: "inactive" },
];
const ALL = ["member.invite", "member.create_username", "member.assign_role"];
const owner = { activeRole: "owner" as const, scopes: [{ kind: "org" as const }], permissions: ALL };
const manager = {
  activeRole: "branch_manager" as const,
  scopes: [{ kind: "branch" as const, branchId: B1 }],
  permissions: ALL,
};

describe("role options per permission", () => {
  it("owner may offer every role; username accounts only teacher/parent/admin staff", () => {
    expect(assignableRoles(owner, "invite")).toEqual([
      "teacher",
      "specialist",
      "parent",
      "admin_staff",
      "branch_manager",
      "owner",
    ]);
    expect(assignableRoles(owner, "username")).toEqual(["teacher", "parent", "admin_staff"]);
  });
  it("branch manager: only teacher/specialist/parent/admin staff", () => {
    expect(assignableRoles(manager, "assign")).toEqual(["teacher", "specialist", "parent", "admin_staff"]);
    expect(assignableRoles(manager, "username")).toEqual(["teacher", "parent", "admin_staff"]);
  });
  it("nothing without the matching permission", () => {
    expect(assignableRoles({ ...owner, permissions: ["member.invite"] }, "username")).toEqual([]);
    expect(assignableRoles({ ...owner, activeRole: "teacher" }, "invite")).toEqual([]);
  });
  it("branch rules: owner org-wide only, manager and teacher need a branch", () => {
    expect(branchRule("owner")).toBe("none");
    expect(branchRule("branch_manager")).toBe("required");
    expect(branchRule("teacher")).toBe("required");
    expect(branchRule("specialist")).toBe("optional");
    expect(canAssign(owner, { role: "owner", branchId: B1 })).toBe(false);
    expect(canAssign(owner, { role: "teacher", branchId: null })).toBe(false);
    expect(canAssign(owner, { role: "parent", branchId: null })).toBe(true);
  });
  it("branch choices: manager only own active branches, never org-wide", () => {
    expect(branchChoices(manager, "specialist", BRANCHES)).toEqual({
      orgWide: false,
      branches: [BRANCHES[0]],
    });
    expect(branchChoices(owner, "specialist", BRANCHES)).toEqual({
      orgWide: true,
      branches: [BRANCHES[0], BRANCHES[1]],
    });
    expect(branchChoices(owner, "owner", BRANCHES)).toEqual({ orgWide: true, branches: [] });
  });
  it("branch manager manages only non-management people fully inside their branches", () => {
    expect(canManageMember(manager, [{ role: "teacher", branchId: B1 }])).toBe(true);
    expect(canManageMember(manager, [{ role: "teacher", branchId: B2 }])).toBe(false);
    expect(canManageMember(manager, [{ role: "branch_manager", branchId: B1 }])).toBe(false);
    expect(canManageMember(manager, [])).toBe(false);
    expect(canManageMember(owner, [])).toBe(true);
  });
});

describe("audit labels", () => {
  it("maps known codes, falls back to the group, then to a generic label", () => {
    expect(auditActionLabel("role.granted")).toBe("Gán vai trò");
    expect(auditActionLabel("auth.login.failed")).toBe("Đăng nhập không thành công");
    expect(auditActionLabel("branch.something_new")).toBe(vi.audit.groups.branch);
    expect(auditActionLabel("weird")).toBe(vi.auditActions.unknown);
    expect(auditActionLabel("constructor")).toBe(vi.auditActions.unknown);
  });
  it("every group has a label and outcomes have text", () => {
    for (const g of AUDIT_GROUPS) expect(vi.audit.groups[g].length).toBeGreaterThan(2);
    expect(auditOutcomeLabel("denied")).toEqual({ label: "Bị từ chối", tone: "danger" });
    expect(auditOutcomeLabel("success").label).toBe("Thành công");
  });
  it("date filter covers whole days in UTC+7", () => {
    expect(auditRange("2026-12-01", "2026-12-02")).toEqual({
      from: "2026-11-30T17:00:00.000Z",
      to: "2026-12-02T17:00:00.000Z",
      invalid: false,
    });
    expect(auditRange("2026-12-03", "2026-12-01").invalid).toBe(true);
    expect(auditRange("", "")).toEqual({ invalid: false });
  });
});

describe("activation sheet", () => {
  it("prints expiry in centre time and the activation URL", () => {
    const f = sheetFields(
      {
        orgName: "TT (giả lập)",
        displayName: "Cô Lan (giả lập)",
        username: "lan.gv",
        activationCode: "K7QM-2XPA",
        recoveryCodes: ["A", "B"],
        expiresAt: "2026-12-05T07:05:00Z",
      },
      "https://app.vi-du.invalid/",
    );
    expect(f).toEqual({
      expiresDate: "05/12/2026",
      expiresTime: "14:05",
      activationUrl: "https://app.vi-du.invalid/kich-hoat",
      recoveryCodes: ["A", "B"],
    });
  });
  it("resend sheets have no recovery codes", () => {
    const f = sheetFields(
      { orgName: "x", displayName: "y", username: "z", activationCode: "c", expiresAt: "bad" },
      "http://x",
    );
    expect(f.recoveryCodes).toEqual([]);
    expect(f.expiresDate).toBe("");
  });
});
