import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ACTIONS,
  ACTIONS_002,
  ROLES,
  can,
  grantFor,
  grantRuleFor,
  requiresMfa,
  requiresRecentAuth,
  type Action,
  type GrantCell,
  type GrantQualifier,
  type TenantContext,
} from "../../../src/modules/authz/index.ts";

// TC-03 / TC-11: the code matrix must equal contracts/permissions.md §2, cell by cell.
const contractPath = new URL(
  "../../../../../specs/001-foundation-auth-tenancy/contracts/permissions.md",
  import.meta.url,
);
const markdown = readFileSync(contractPath, "utf8");
const section = markdown.split("## 2.")[1]!.split("## 3.")[0]!;
const rows = section
  .split("\n")
  .filter((l) => l.startsWith("| `"))
  .map((l) => l.split("|").map((c) => c.trim()))
  .map((cells) => ({ action: cells[1]!.match(/`([^`]+)`/)![1]!, cells: cells.slice(2, 8) }));

const toGrant = (cell: string) => (cell === "—" ? null : cell);

describe("permission matrix mirrors contracts/permissions.md (TC-03)", () => {
  it("contains exactly the same actions (002 adds its own, checked below)", () => {
    const a002 = new Set<string>(ACTIONS_002);
    expect(new Set(rows.map((r) => r.action))).toEqual(new Set(ACTIONS.filter((a) => !a002.has(a))));
  });
  for (const row of rows) {
    it(`${row.action}: every role cell matches`, () => {
      ROLES.forEach((role, i) =>
        expect(grantFor(row.action as Action, role), `${row.action}/${role}`).toBe(toGrant(row.cells[i]!)),
      );
    });
  }
});

const ctx = (over: Partial<TenantContext>): TenantContext => ({
  userId: "u1",
  organizationId: "o1",
  activeRole: "teacher",
  scopes: [],
  requestId: "r",
  mfaVerified: true,
  lastAuthAt: new Date(),
  ...over,
});

describe("active-role evaluation (TC-11, FR-007)", () => {
  const multi = {
    specialist: [
      { kind: "branch", branchId: "b1" },
      { kind: "branch", branchId: "b2" },
    ],
  } as const;
  it("specialist on b1+b2 sees both branches but not b3", () => {
    const c = ctx({ activeRole: "specialist", scopes: multi.specialist });
    expect(can(c, "member.read", { branchId: "b1" }).allowed).toBe(true);
    expect(can(c, "member.read", { branchId: "b2" }).allowed).toBe(true);
    expect(can(c, "member.read", { branchId: "b3" })).toEqual({ allowed: false, reason: "out_of_scope" });
  });
  it("permissions of other roles are not added: as teacher on b3 the same person cannot read members", () => {
    const c = ctx({ activeRole: "teacher", scopes: [{ kind: "branch", branchId: "b3" }] });
    expect(can(c, "member.read", { branchId: "b3" })).toEqual({ allowed: false, reason: "no_permission" });
  });
  it("member management requires a verified second factor", () => {
    const c = ctx({
      activeRole: "branch_manager",
      scopes: [{ kind: "branch", branchId: "b1" }],
      mfaVerified: false,
    });
    expect(can(c, "member.invite", { branchId: "b1" })).toEqual({ allowed: false, reason: "mfa_required" });
  });
  it("self-only actions reject other users' resources", () => {
    const c = ctx({ activeRole: "parent" });
    expect(can(c, "session.manage_own", { ownerUserId: "u1" }).allowed).toBe(true);
    expect(can(c, "session.manage_own", { ownerUserId: "u2" }).allowed).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// T011 (002): specs/002-student-profile/contracts/permissions.md §2 — action × role × grant (PC/PCL/PCT/LK/R),
// re-authentication (🔐) and the extended MFA rule. Every cell is compared.
// ---------------------------------------------------------------------------------------------------------------
const contract002 = readFileSync(
  new URL("../../../../../specs/002-student-profile/contracts/permissions.md", import.meta.url),
  "utf8",
);
const section002 = contract002.split("## 2.")[1]!.split("## 3.")[0]!;
const QUALIFIERS: Record<string, GrantQualifier> = {
  "chỉ S0": "s0_only",
  "trẻ của mình": "own_child",
  nguồn: "source_branch",
  đích: "target_branch",
};
function parseCell002(raw: string): GrantCell {
  const cell = raw.trim();
  if (cell === "—") return null;
  if (cell === "theo mức" || cell === "") return "by_level";
  return cell.split(";").map((alt) => {
    const q = alt.match(/\(([^)]+)\)/);
    const grants = alt
      .replace(/\([^)]*\)/g, "")
      .trim()
      .split("+")
      .map((g) => g.trim());
    if (q && !(q[1]! in QUALIFIERS)) throw new Error(`unknown qualifier in contract: ${q[1]}`);
    return q ? { grants, qualifier: QUALIFIERS[q[1]!]! } : { grants };
  }) as GrantCell;
}
const rows002 = section002
  .split("\n")
  .filter((l) => l.startsWith("| `"))
  .map((l) => l.split("|").map((c) => c.trim()))
  .map((cells) => ({
    action: cells[1]!.match(/`([^`]+)`/)![1]!,
    reauth: cells[1]!.includes("🔐"),
    cells: cells.slice(2, 8),
  }));
const mfaSentence = section002.split("Bắt buộc MFA (D-16) mở rộng:")[1]!.split("(vai trò")[0]!;
const mfaPatterns = [...mfaSentence.matchAll(/`([^`]+)`/g)].map((m) => m[1]!);
const mfaListed = (a: string) =>
  mfaPatterns.some((p) => (p.endsWith(".*") ? a.startsWith(p.slice(0, -1)) : a === p));

describe("002 permission matrix mirrors 002 contracts/permissions.md §2 (T011, TC-05)", () => {
  it("the table is parsed (sanity) and ACTIONS = 001 actions ∪ 002 actions, disjoint", () => {
    expect(rows002.length).toBeGreaterThan(40);
    const a001 = new Set(rows.map((r) => r.action));
    const a002 = new Set(rows002.map((r) => r.action));
    for (const a of a002) expect(a001.has(a), a).toBe(false);
    expect(new Set(ACTIONS)).toEqual(new Set([...a001, ...a002]));
    expect(new Set(ACTIONS_002)).toEqual(a002);
  });
  for (const row of rows002) {
    it(`${row.action}: every role cell, 🔐 and MFA match`, () => {
      // document.read: "theo mức" applies to every role (decided by the child's level).
      const byLevelRow = row.cells[0] === "theo mức";
      ROLES.forEach((role, i) =>
        expect(grantRuleFor(row.action as Action, role), `${row.action}/${role}`).toEqual(
          byLevelRow ? "by_level" : parseCell002(row.cells[i]!),
        ),
      );
      expect(requiresRecentAuth(row.action as Action), `${row.action} 🔐`).toBe(row.reauth);
      expect(requiresMfa(row.action as Action), `${row.action} MFA`).toBe(mfaListed(row.action));
    });
  }
});

describe("can() with per-child grants (T011)", () => {
  const b1 = [{ kind: "branch", branchId: "b1" }] as const;
  it("PC / PCL / PCT / LK / R pass at role level (per-child check happens in assertStudentLevel)", () => {
    expect(can(ctx({ activeRole: "teacher", scopes: b1 }), "profile.read").allowed).toBe(true);
    expect(can(ctx({ activeRole: "specialist", scopes: b1 }), "profile.edit_domains").allowed).toBe(true);
    expect(can(ctx({ activeRole: "parent" }), "guardian.read_my_children").allowed).toBe(true);
    expect(can(ctx({ activeRole: "owner", scopes: [{ kind: "org" }] }), "s3.read_content").allowed).toBe(
      true,
    );
    expect(can(ctx({ activeRole: "specialist", scopes: b1 }), "s3.read_content").allowed).toBe(true);
  });
  it("— denies: teacher cannot read S2F, open sensitive access, or read S3 content; parent cannot read S0", () => {
    const t = ctx({ activeRole: "teacher", scopes: b1 });
    for (const a of [
      "profile.read_family",
      "sensitive_access.open",
      "s3.read_content",
      "student.read_admin",
    ] as const)
      expect(can(t, a), a).toEqual({ allowed: false, reason: "no_permission" });
    expect(can(ctx({ activeRole: "parent" }), "student.read_minimal")).toEqual({
      allowed: false,
      reason: "no_permission",
    });
  });
  it("B grants keep branch scope: manager of b1 cannot record consent for a child of b2", () => {
    const m = ctx({ activeRole: "branch_manager", scopes: b1 });
    expect(can(m, "consent.record", { branchId: "b1" }).allowed).toBe(true);
    expect(can(m, "consent.record", { branchId: "b2" })).toEqual({ allowed: false, reason: "out_of_scope" });
  });
  it("specialist read_minimal: PC (any branch, per child) or B (S0 only) — role level passes", () => {
    const s = ctx({ activeRole: "specialist", scopes: b1 });
    expect(can(s, "student.read_minimal", { branchId: "b2" }).allowed).toBe(true); // PC alternative
  });
  it("002 MFA actions require a verified second factor", () => {
    const o = ctx({ activeRole: "owner", scopes: [{ kind: "org" }], mfaVerified: false });
    for (const a of [
      "student.merge",
      "guardian.verify_relationship",
      "guardian_link.decide",
      "export.student_bundle",
    ] as const)
      expect(can(o, a), a).toEqual({ allowed: false, reason: "mfa_required" });
  });
  it("self grants (import.undo by the importer) still compare the owner", () => {
    const m = ctx({ activeRole: "branch_manager", scopes: b1 });
    expect(can(m, "import.undo", { ownerUserId: "u1" }).allowed).toBe(true);
    expect(can(m, "import.undo", { ownerUserId: "u2" }).allowed).toBe(false);
  });
});
