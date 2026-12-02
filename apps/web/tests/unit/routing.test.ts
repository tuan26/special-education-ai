import { describe, expect, it } from "vitest";
import {
  afterSignInPath,
  canSwitchRole,
  decideGate,
  mfaMandatory,
  roleChoices,
  type GateSession,
} from "@/lib/auth/routing";

const ORG_A = "00000000-0000-7000-8000-0000000000aa";
const ORG_B = "00000000-0000-7000-8000-0000000000ab";

const base: GateSession = {
  mfaPending: false,
  mfa: { setupRequired: false },
  isPlatformAdmin: false,
  platformContext: false,
  activeOrg: null,
  activeRole: null,
  roles: [],
};
const teacher = {
  orgId: ORG_A,
  orgName: "TT A (giả lập)",
  role: "teacher" as const,
  branchId: "b1",
  branchName: "CN 1",
};

describe("afterSignInPath", () => {
  it("sends to MFA setup, MFA verify or home", () => {
    expect(afterSignInPath({ mfaRequired: false, mfaSetupRequired: true })).toBe("/thiet-lap-xac-thuc");
    expect(afterSignInPath({ mfaRequired: true, mfaSetupRequired: false })).toBe("/xac-thuc");
    expect(afterSignInPath({ mfaRequired: false, mfaSetupRequired: false })).toBe("/");
  });
});

describe("roleChoices", () => {
  it("merges branches of the same org+role and adds the platform choice last", () => {
    const choices = roleChoices({
      isPlatformAdmin: true,
      roles: [
        teacher,
        { ...teacher, branchId: "b2", branchName: "CN 2" },
        { ...teacher, role: "specialist" },
      ],
    });
    expect(choices.map((c) => c.key)).toEqual([`${ORG_A}|teacher`, `${ORG_A}|specialist`, "platform"]);
    expect(choices[0]).toMatchObject({ branchNames: ["CN 1", "CN 2"] });
  });
  it("an org-wide assignment covers the whole organization", () => {
    const [c] = roleChoices({
      isPlatformAdmin: false,
      roles: [teacher, { ...teacher, branchId: null, branchName: null }],
    });
    expect(c).toMatchObject({ branchNames: [] });
  });
  it("switching is offered only with more than one choice", () => {
    expect(canSwitchRole({ isPlatformAdmin: false, roles: [teacher, { ...teacher, branchId: "b2" }] })).toBe(
      false,
    );
    expect(canSwitchRole({ isPlatformAdmin: false, roles: [teacher, { ...teacher, orgId: ORG_B }] })).toBe(
      true,
    );
    expect(canSwitchRole({ isPlatformAdmin: true, roles: [teacher] })).toBe(true);
  });
});

describe("decideGate", () => {
  it("MFA pending goes to setup or verify, whatever the page", () => {
    expect(decideGate({ ...base, mfaPending: true, mfa: { setupRequired: true } }, "app", "/")).toEqual({
      kind: "redirect",
      to: "/thiet-lap-xac-thuc",
    });
    expect(decideGate({ ...base, mfaPending: true }, "platform", "/nen-tang")).toEqual({
      kind: "redirect",
      to: "/xac-thuc",
    });
  });
  it("no context with choices goes to the role picker; none renders the app (no-org state)", () => {
    const multi = { ...base, roles: [teacher, { ...teacher, orgId: ORG_B }] };
    expect(decideGate(multi, "app", "/")).toEqual({ kind: "redirect", to: "/chon-vai-tro" });
    expect(decideGate(base, "app", "/")).toEqual({ kind: "render", shell: "app" });
  });
  it("active context renders the app shell", () => {
    const s = {
      ...base,
      roles: [teacher],
      activeOrg: { id: ORG_A, name: "A" },
      activeRole: "teacher" as const,
    };
    expect(decideGate(s, "app", "/ca-nhan")).toEqual({ kind: "render", shell: "app" });
    expect(decideGate(s, "platform", "/nen-tang")).toEqual({ kind: "redirect", to: "/" });
  });
  it("platform context: platform area renders, app pages go to /nen-tang except the profile", () => {
    const s = { ...base, isPlatformAdmin: true, platformContext: true };
    expect(decideGate(s, "platform", "/nen-tang")).toEqual({ kind: "render", shell: "platform" });
    expect(decideGate(s, "app", "/")).toEqual({ kind: "redirect", to: "/nen-tang" });
    expect(decideGate(s, "app", "/ca-nhan")).toEqual({ kind: "render", shell: "platform" });
  });
  it("platform admin without platform context is sent to the picker from the platform area", () => {
    expect(decideGate({ ...base, isPlatformAdmin: true }, "platform", "/nen-tang")).toEqual({
      kind: "redirect",
      to: "/chon-vai-tro",
    });
  });
});

describe("mfaMandatory", () => {
  it("owners, branch managers and platform admins must keep MFA", () => {
    expect(mfaMandatory({ isPlatformAdmin: false, roles: [teacher] })).toBe(false);
    expect(mfaMandatory({ isPlatformAdmin: false, roles: [{ ...teacher, role: "owner" }] })).toBe(true);
    expect(mfaMandatory({ isPlatformAdmin: true, roles: [] })).toBe(true);
  });
});
