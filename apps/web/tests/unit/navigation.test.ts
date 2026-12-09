import { describe, expect, it } from "vitest";
import { MENUS, groupForRole, menuFor, splitForBottomBar } from "@/lib/navigation";

// T037 / FR-036: four interface groups per Master Requirements §5.2–5.5.
describe("navigation", () => {
  it("maps the six organization roles to four groups", () => {
    expect(groupForRole("teacher")).toBe("teacher");
    expect(groupForRole("specialist")).toBe("specialist");
    expect(groupForRole("parent")).toBe("parent");
    for (const r of ["owner", "branch_manager", "admin_staff"] as const)
      expect(groupForRole(r)).toBe("management");
  });
  it("menus follow §5.2–5.5 order", () => {
    expect(MENUS.teacher.map((i) => i.key)).toEqual(["today", "students", "record", "reports", "profile"]);
    expect(MENUS.parent.map((i) => i.key)).toEqual([
      "child",
      "progress",
      "reports",
      "home",
      "messages",
      "profile",
    ]);
    expect(MENUS.management.map((i) => i.key)).toEqual([
      "overview",
      "branches",
      "students",
      "dataRequests",
      "staff",
      "schedule",
      "quality",
      "finance",
      "settings",
      "profile",
    ]);
  });
  it("hides items whose module is not enabled (never offers unbuilt features)", () => {
    expect(menuFor("teacher", []).map((i) => i.key)).toEqual(["today", "profile"]);
    expect(menuFor("owner", [], ["student.read_minimal"]).map((i) => i.key)).toEqual([
      "overview",
      "students",
      "profile",
    ]);
  });
  it("core management items are gated by permission", () => {
    const all = ["branch.read", "member.read", "org.update", "audit.read"];
    expect(menuFor("owner", [], all).map((i) => i.key)).toEqual([
      "overview",
      "branches",
      "staff",
      "settings",
      "profile",
    ]);
    // Branch manager: branches, staff, audit (settings) but not org.update.
    expect(
      menuFor("branch_manager", [], ["branch.read", "member.read", "audit.read"]).map((i) => i.key),
    ).toEqual(["overview", "branches", "staff", "settings", "profile"]);
    expect(menuFor("admin_staff", [], ["branch.read", "member.read"]).map((i) => i.key)).toEqual([
      "overview",
      "branches",
      "staff",
      "profile",
    ]);
    expect(menuFor("owner", [], []).map((i) => i.key)).toEqual(["overview", "profile"]);
  });
  it("data requests (US3) are core (spec 002: student records belong to `core`) and need dsr.record or dsr.process", () => {
    expect(menuFor("branch_manager", [], ["dsr.process"]).map((i) => i.key)).toEqual([
      "overview",
      "dataRequests",
      "profile",
    ]);
    expect(menuFor("admin_staff", [], ["dsr.record"]).map((i) => i.key)).toEqual([
      "overview",
      "dataRequests",
      "profile",
    ]);
    expect(menuFor("admin_staff", [], []).map((i) => i.key)).toEqual(["overview", "profile"]);
  });
  it("students menu is core: shown without any module switch, still gated by student.read_minimal", () => {
    for (const role of ["teacher", "specialist", "owner"] as const) {
      expect(menuFor(role, [], ["student.read_minimal"]).map((i) => i.key)).toContain("students");
      expect(menuFor(role, [], []).map((i) => i.key)).not.toContain("students");
    }
    for (const group of Object.values(MENUS))
      for (const item of group)
        if (item.key === "students" || item.key === "dataRequests") expect(item.module).toBeNull();
  });
  it("branches, staff and settings declare their permissions and are available", () => {
    const byKey = Object.fromEntries(MENUS.management.map((i) => [i.key, i]));
    expect(byKey.branches?.permission).toEqual(["branch.read"]);
    expect(byKey.staff?.permission).toEqual(["member.read"]);
    expect(byKey.settings?.permission).toEqual(["org.update", "audit.read"]);
    for (const k of ["branches", "staff", "settings"]) expect(byKey[k]?.available).not.toBe(false);
  });
  it("bottom bar keeps at most 5 items", () => {
    const { bar, overflow } = splitForBottomBar(MENUS.management);
    expect(bar).toHaveLength(4);
    expect(overflow.length).toBe(MENUS.management.length - 4);
  });
  it("every item has a Vietnamese label and a route", () => {
    for (const items of Object.values(MENUS))
      for (const i of items) {
        expect(i.label.length).toBeGreaterThan(1);
        expect(i.href.startsWith("/")).toBe(true);
      }
  });
});
