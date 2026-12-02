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
    expect(menuFor("owner", ["students"]).map((i) => i.key)).toEqual(["overview", "students", "profile"]);
  });
  it("core management items are gated by permission and stay hidden while not available", () => {
    const all = ["branch.read", "member.read", "org.update", "audit.read"];
    // Pages not built yet: hidden even with every permission.
    expect(menuFor("owner", [], all).map((i) => i.key)).toEqual(["overview", "profile"]);
    const flipped = MENUS.management.map((i) => ({ ...i, available: true }));
    const visible = (perms: string[]) =>
      flipped
        .filter((i) => i.module === null && (!i.permission || i.permission.some((p) => perms.includes(p))))
        .map((i) => i.key);
    expect(visible(all)).toEqual(["overview", "branches", "staff", "settings", "profile"]);
    expect(visible(["audit.read"])).toEqual(["overview", "settings", "profile"]);
    expect(visible([])).toEqual(["overview", "profile"]);
  });
  it("branches, staff and settings declare their permissions", () => {
    const byKey = Object.fromEntries(MENUS.management.map((i) => [i.key, i]));
    expect(byKey.branches?.permission).toEqual(["branch.read"]);
    expect(byKey.staff?.permission).toEqual(["member.read"]);
    expect(byKey.settings?.permission).toEqual(["org.update", "audit.read"]);
    for (const k of ["branches", "staff", "settings"]) expect(byKey[k]?.available).toBe(false);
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
