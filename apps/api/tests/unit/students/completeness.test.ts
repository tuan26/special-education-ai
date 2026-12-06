import { describe, expect, it } from "vitest";
import { completenessWarning } from "../../../src/modules/students/core/completeness.ts";
import { completenessOf } from "../../../src/modules/students/core/read-model.ts";
import type { AccessLevel } from "../../../src/modules/students/access/levels.ts";

// T102 (FR-043a): 8 required groups counted only over what the viewer may see; an ACTIVE child missing a visible
// group gets the "thiếu nhóm cần thiết" warning; never a judgement about the child.
const all = {
  guardian_with_authority: true,
  consent_m1: true,
  assignees: true,
  safety_notes: true,
  strength: true,
  interest: true,
  support_need: true,
  development_domains: true,
};
const L = (...l: AccessLevel[]) => new Set<AccessLevel>(l);

describe("completeness (T102)", () => {
  it("all 8 groups done for a manager → 8/8, no warning", () => {
    const c = completenessOf(all, L("S0", "S1", "S2", "S2F", "S3M"));
    expect(c).toEqual({ done: 8, total: 8, missing: [] });
    expect(completenessWarning("active", c)).toBeNull();
  });

  it("missing groups listed with an action hint; teacher sees only S0/S2 groups (no guardian / consent groups)", () => {
    const values = { ...all, guardian_with_authority: false, strength: false };
    const manager = completenessOf(values, L("S0", "S1", "S2"));
    expect(manager.done).toBe(6);
    expect(manager.missing.map((m) => m.group)).toEqual(["guardian_with_authority", "strength"]);
    expect(manager.missing[1]!.actionHint).toMatch(/điểm mạnh/);
    const teacher = completenessOf(values, L("S0", "S2"));
    expect(teacher.missing.map((m) => m.group)).toEqual(["strength"]);
    expect(teacher.done).toBe(5);
  });

  it("warning only for an ACTIVE child with missing visible groups", () => {
    const c = completenessOf({ ...all, interest: false }, L("S0", "S2"));
    expect(completenessWarning("active", c)).toBe("incomplete_required_groups");
    expect(completenessWarning("intake", c)).toBeNull();
    expect(completenessWarning("paused", c)).toBeNull();
  });
});
