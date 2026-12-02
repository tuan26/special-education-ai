import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ACTIONS,
  ROLES,
  can,
  grantFor,
  type Action,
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
  it("contains exactly the same actions", () => {
    expect(new Set(rows.map((r) => r.action))).toEqual(new Set(ACTIONS));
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
