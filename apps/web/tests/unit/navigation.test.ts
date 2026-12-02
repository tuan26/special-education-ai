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
    expect(menuFor("owner", ["org_admin"]).map((i) => i.key)).toEqual([
      "overview",
      "branches",
      "staff",
      "settings",
      "profile",
    ]);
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
