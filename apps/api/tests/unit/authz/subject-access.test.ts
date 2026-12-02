import { afterEach, describe, expect, it } from "vitest";
import {
  canAccessSubject,
  registerSubjectAccessProvider,
  resetSubjectAccessProviders,
  type TenantContext,
} from "../../../src/modules/authz/index.ts";

// TC-41, TC-46 (FR-008, FR-008a): per-child access is default-deny; the parent role alone grants nothing;
// revocation takes effect on the very next check (no caching).
const parent: TenantContext = {
  userId: "p1",
  organizationId: "o1",
  activeRole: "parent",
  scopes: [{ kind: "org" }],
  requestId: "r",
  mfaVerified: false,
  lastAuthAt: new Date(),
};
const owner: TenantContext = { ...parent, userId: "o", activeRole: "owner" };
afterEach(() => resetSubjectAccessProviders());

describe("subject access", () => {
  it("denies every role, including owner and parent, when no provider is registered", async () => {
    for (const ctx of [parent, owner])
      expect(await canAccessSubject(ctx, "child", "c1", "child.read")).toBe(false);
  });

  it("parent access exists only for verified guardianship and disappears immediately when revoked", async () => {
    const verified = new Set(["p1:c1"]);
    registerSubjectAccessProvider({
      subjectType: "child",
      canAccess: async (ctx, id) => verified.has(`${ctx.userId}:${id}`),
    });
    expect(await canAccessSubject(parent, "child", "c1", "child.read")).toBe(true);
    expect(await canAccessSubject(parent, "child", "c2", "child.read")).toBe(false);
    verified.delete("p1:c1");
    expect(await canAccessSubject(parent, "child", "c1", "child.read")).toBe(false);
  });

  it("refuses double registration and unknown subject types", async () => {
    registerSubjectAccessProvider({ subjectType: "child", canAccess: async () => true });
    expect(() =>
      registerSubjectAccessProvider({ subjectType: "child", canAccess: async () => true }),
    ).toThrow();
    expect(await canAccessSubject(owner, "file", "f1", "x")).toBe(false);
  });
});
