import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ACCESS_LEVELS,
  computeStudentLevels,
  type AccessLevel,
  type StudentAccessFacts,
} from "../../../src/modules/students/access/levels.ts";
import {
  NEGATIVE_RELATIONS,
  RELATION_ROLE,
  TABLE_ROWS,
  factsOf,
  scenarios,
  type RelationKey,
  type Scenario,
} from "../../support/student-levels-scenarios.ts";

// T009 (TC-05, TC-21, TC-27): computeStudentLevels against specs/002-student-profile/contracts/permissions.md §3,
// every role × relation × child status × reason session × consent M1/M2 (withdrawn/conflict/refused/none) × handler.
const md = readFileSync(
  new URL("../../../../../specs/002-student-profile/contracts/permissions.md", import.meta.url),
  "utf8",
);
const section = md.split("## 3.")[1]!.split("## 4.")[0]!;
const header = section
  .split("\n")
  .find((l) => l.startsWith("| Vai trò"))!
  .split("|")
  .map((c) => c.trim())
  .slice(3, -1);
const tableLines = section
  .split("\n")
  .filter((l) => l.startsWith("| ") && !l.startsWith("| Vai trò") && !l.startsWith("|---"))
  .map((l) =>
    l
      .split("|")
      .map((c) => c.trim())
      .slice(1, -1),
  );

type Cell = "yes" | "reason" | "no";
const baseRows = new Map<RelationKey, Record<AccessLevel, Cell>>();
for (const cells of tableLines) {
  const [role, relation, ...levelCells] = cells;
  if (role === "bất kỳ") continue; // withdrawn footnote row — encoded as a rule below
  const keys = TABLE_ROWS[`${role}|${relation}`];
  if (!keys)
    throw new Error(`§3 row not mapped in tests/support/student-levels-scenarios.ts: ${role} | ${relation}`);
  const row = Object.fromEntries(
    header.map((lvl, i) => [lvl, levelCells[i] === "✔" ? "yes" : levelCells[i] === "R" ? "reason" : "no"]),
  ) as Record<AccessLevel, Cell>;
  for (const k of keys) baseRows.set(k, row);
}

/** Independent statement of the rule (§3 + footnotes + data-model §3.1) used as the oracle. */
function expected(s: Scenario): Set<AccessLevel> {
  if (NEGATIVE_RELATIONS.includes(s.relation)) return new Set();
  const row = baseRows.get(s.relation)!;
  const role = RELATION_ROLE[s.relation]!;
  const out = new Set<AccessLevel>();
  for (const lvl of ACCESS_LEVELS) {
    if (row[lvl] === "yes" || (row[lvl] === "reason" && s.session)) out.add(lvl);
  }
  // "trẻ withdrawn (FR-007a): GV/CG/HC mất mọi mức; PH mất P0" (+ parent only for intake/active/paused, §3.1).
  if (s.child.status === "withdrawn" && ["teacher", "specialist", "admin_staff", "parent"].includes(role))
    return new Set();
  if (s.child.status === "merged" && role === "parent") return new Set();
  // Consent withdrawal (FR-018c): M1 → S2, S2F; M2 → S3M, S3; except owner and the follow-up handler.
  const handler = s.child.handler === s.relation;
  if (role !== "owner" && !handler) {
    if (["withdrawn", "conflict"].includes(s.child.consent.M1))
      ["S2", "S2F"].forEach((l) => out.delete(l as AccessLevel));
    if (["withdrawn", "conflict"].includes(s.child.consent.M2))
      ["S3M", "S3"].forEach((l) => out.delete(l as AccessLevel));
  }
  return out;
}

const sorted = (s: Iterable<AccessLevel>) => [...s].sort();

describe("levels matrix from permissions.md §3 (T009)", () => {
  it("parses the §3 header and every relation row", () => {
    expect(header).toEqual(["S0", "S1", "S2", "S2F", "S3M", "S3", "P0"]);
    expect(new Set(baseRows.keys())).toEqual(new Set(Object.values(TABLE_ROWS).flat()));
  });

  it("every scenario cell equals the contract (role × relation × status × session × consent × handler)", () => {
    let n = 0;
    const mismatches: string[] = [];
    for (const s of scenarios()) {
      n++;
      const got = sorted(computeStudentLevels(factsOf(s)));
      const want = sorted(expected(s));
      if (got.join() !== want.join())
        mismatches.push(`${s.relation} ${s.child.key} session=${s.session}: got [${got}] want [${want}]`);
    }
    expect(n).toBeGreaterThan(1000);
    expect(mismatches).toEqual([]);
  });
});

describe("computeStudentLevels — edge rules", () => {
  const base: StudentAccessFacts = factsOf({
    relation: "sp_lead",
    child: { key: "x", status: "active", consent: { M1: "granted", M2: "granted" }, handler: null },
    session: false,
  });

  it("fails closed: missing child, inactive membership, no role, role not covering the branch → ∅", () => {
    expect(computeStudentLevels({ ...base, student: null }).size).toBe(0);
    expect(computeStudentLevels({ ...base, membershipActive: false }).size).toBe(0);
    expect(computeStudentLevels({ ...base, activeRole: null }).size).toBe(0);
    expect(computeStudentLevels({ ...base, activeRoleCoversBranch: false }).size).toBe(0);
  });

  it("care roles of the other role family do not count (teacher assignment does not help a specialist)", () => {
    expect(sorted(computeStudentLevels({ ...base, careRoles: ["lead_teacher"] }))).toEqual(["S0"]);
    expect(
      computeStudentLevels({ ...base, activeRole: "teacher", careRoles: ["lead_specialist"] }).size,
    ).toBe(0);
  });

  it("a reason session never adds S3 for teacher, admin staff, parent or an unassigned specialist (FQ-2)", () => {
    for (const k of ["t_lead", "hc_in", "parent_ok", "sp_none"] as const) {
      const f = factsOf({
        relation: k,
        child: { key: "x", status: "active", consent: { M1: "granted", M2: "granted" }, handler: null },
        session: true,
      });
      expect(computeStudentLevels(f).has("S3"), k).toBe(false);
    }
  });

  it("applyConsent=false returns the base levels (FR-018c exception, consent state functions)", () => {
    const f = {
      ...base,
      consent: { M1_EDUCATION_RECORD: "withdrawn", M2_HEALTH_RECORD: "conflict" },
    } as const;
    expect(sorted(computeStudentLevels(f))).toEqual(["S0", "S1"]);
    expect(sorted(computeStudentLevels(f, { applyConsent: false }))).toEqual([
      "S0",
      "S1",
      "S2",
      "S2F",
      "S3",
      "S3M",
    ]);
  });

  it("refused / none consent does not hide existing data (only withdrawn or conflict does)", () => {
    const f = { ...base, consent: { M1_EDUCATION_RECORD: "refused", M2_HEALTH_RECORD: "none" } } as const;
    expect(computeStudentLevels(f).size).toBe(6);
  });
});
