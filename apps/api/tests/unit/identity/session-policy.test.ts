import { describe, expect, it } from "vitest";
import { computeSessionPolicy } from "../../../src/modules/identity/domain/session-policy.ts";

// FR-017 / D-17c table.
const H = 3600,
  D = 86400;
describe("computeSessionPolicy", () => {
  it("normal session is 12h/12h for every org role", () => {
    for (const role of [
      "teacher",
      "specialist",
      "parent",
      "admin_staff",
      "owner",
      "branch_manager",
    ] as const) {
      expect(
        computeSessionPolicy({ roles: [role], platformContext: false, rememberRequested: false }),
      ).toEqual({ idleSeconds: 12 * H, absoluteSeconds: 12 * H, rememberDevice: false });
    }
  });
  it("remember device gives 7d idle / 30d absolute only for teacher, specialist, parent", () => {
    expect(
      computeSessionPolicy({ roles: ["teacher"], platformContext: false, rememberRequested: true }),
    ).toEqual({ idleSeconds: 7 * D, absoluteSeconds: 30 * D, rememberDevice: true });
    expect(
      computeSessionPolicy({ roles: ["admin_staff"], platformContext: false, rememberRequested: true })
        .rememberDevice,
    ).toBe(false);
    expect(
      computeSessionPolicy({ roles: ["owner"], platformContext: false, rememberRequested: true })
        .rememberDevice,
    ).toBe(false);
  });
  it("strictest role wins: a teacher who is also branch manager cannot use remember device", () => {
    expect(
      computeSessionPolicy({
        roles: ["teacher", "branch_manager"],
        platformContext: false,
        rememberRequested: true,
      }),
    ).toEqual({ idleSeconds: 12 * H, absoluteSeconds: 12 * H, rememberDevice: false });
  });
  it("platform admin context is 1h/8h without remember", () => {
    expect(computeSessionPolicy({ roles: [], platformContext: true, rememberRequested: true })).toEqual({
      idleSeconds: 1 * H,
      absoluteSeconds: 8 * H,
      rememberDevice: false,
    });
  });
  it("organization may disable remember and may only shorten durations", () => {
    expect(
      computeSessionPolicy({
        roles: ["parent"],
        platformContext: false,
        rememberRequested: true,
        orgAllowsRemember: false,
      }).rememberDevice,
    ).toBe(false);
    expect(
      computeSessionPolicy({
        roles: ["parent"],
        platformContext: false,
        rememberRequested: true,
        orgMaxIdleSeconds: 2 * D,
      }).idleSeconds,
    ).toBe(2 * D);
    expect(
      computeSessionPolicy({
        roles: ["parent"],
        platformContext: false,
        rememberRequested: false,
        orgMaxIdleSeconds: 30 * D,
      }).idleSeconds,
    ).toBe(12 * H);
  });
});
