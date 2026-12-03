import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TENANT_ROUTES } from "../../src/modules/tenancy/index.ts";
import { signIn } from "../support/auth.ts";
import { dbAs } from "../support/db.ts";
import { twoOrgs, type IsolationOrg } from "../support/fixtures/two-orgs.ts";
import { Browser, createTestApp } from "../support/http.ts";

// TC-44 (FR-022b): a client-supplied organization id that differs from the session context is rejected on
// EVERY tenant route, whether it comes in the query, the body or the X-Organization-Id header; it is audited.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let a: IsolationOrg;
let b: IsolationOrg;
let ownerA: Browser;

beforeAll(async () => {
  ({ a, b } = await twoOrgs(admin, "Forge"));
  const env = await createTestApp(appDb);
  ownerA = await signIn(admin, new Browser(env.app), env.clock, a.ownerUserId);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("forged organization context", () => {
  it("is rejected on every tenant route and channel", async () => {
    const routes = [...new Map(TENANT_ROUTES.map((r) => [`${r.method} ${r.url}`, r])).values()];
    expect(routes.length).toBeGreaterThanOrEqual(15);
    const before = await admin
      .selectFrom("audit_events")
      .select("id")
      .where("organization_id", "=", a.orgId)
      .where("action", "=", "tenant.context_rejected")
      .execute();
    let attempts = 0;
    for (const r of routes) {
      const url = r.url.replace(":assignmentId", a.assignmentId).replace(":id", a.branchA);
      const sep = url.includes("?") ? "&" : "?";
      const variants = [
        { url: `${url}${sep}orgId=${b.orgId}`, payload: {} },
        { url, headers: { "x-organization-id": b.orgId }, payload: {} },
        ...(r.method === "GET" ? [] : [{ url, payload: { organizationId: b.orgId, name: "x" } }]),
      ];
      for (const v of variants) {
        const res = await ownerA.request({ method: r.method, ...v });
        attempts++;
        expect(res.statusCode, `${r.method} ${v.url}`).toBe(403);
        expect(res.json().code).toBe("tenant_context_mismatch");
      }
    }
    const after = await admin
      .selectFrom("audit_events")
      .select("id")
      .where("organization_id", "=", a.orgId)
      .where("action", "=", "tenant.context_rejected")
      .execute();
    expect(after.length - before.length).toBe(attempts);
  });

  it("the session's own organization id in the payload is accepted (not a forgery)", async () => {
    expect((await ownerA.get(`/api/v1/branches?orgId=${a.orgId}`)).statusCode).toBe(200);
  });
});
