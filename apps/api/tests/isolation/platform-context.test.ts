import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashPassword } from "../../src/modules/identity/index.ts";
import { requireTenantContext } from "../../src/modules/tenancy/index.ts";
import { createPlatformAdmin, enrolMfa, PASSWORD } from "../support/auth.ts";
import { dbAs } from "../support/db.ts";
import { createOrg, type OrgFixture } from "../support/fixtures.ts";
import { Browser, createTestApp } from "../support/http.ts";

// TC-20 (FR-025), TC-59 (FR-025a): platform administrators see administration data only — enforced in the API
// AND in the database role app_platform; /platform/* only works in platform context.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let org: OrgFixture;
// TC-59 split out of platform-admin.test.ts for traceability (T043).

beforeAll(async () => {
  org = await createOrg(admin, "PlatIso");
  await admin
    .updateTable("users")
    .set({ password_hash: await hashPassword(PASSWORD) })
    .where("id", "=", org.teacherAUserId)
    .execute();
});
afterAll(async () => {
  await Promise.all([admin.destroy(), appDb.destroy()]);
});

describe("platform context in the API", () => {
  it("platform admin in platform context cannot use tenant endpoints or switch into an organization without membership", async () => {
    const { app, clock } = await createTestApp(appDb);
    app.register(async (r) => {
      r.addHook("preHandler", requireTenantContext({ db: appDb, clock }));
      r.get("/api/v1/_test/tenant", async () => ({ ok: true }));
    });
    const qt = await createPlatformAdmin(admin, "qtiso");
    const b = new Browser(app);
    await b.login(qt.email, PASSWORD);
    await enrolMfa(b, clock);
    await b.post("/api/v1/session/context", { platform: true });
    expect((await b.get("/api/v1/platform/organizations")).statusCode).toBe(200);
    expect((await b.get("/api/v1/_test/tenant")).json().code).toBe("tenant_context_required");
    expect((await b.post("/api/v1/session/context", { orgId: org.orgId, role: "owner" })).statusCode).toBe(
      404,
    );
    const list = (await b.get("/api/v1/platform/organizations?limit=100")).json();
    const row = list.items.find((o: { id: string }) => o.id === org.orgId);
    expect(Object.keys(row).sort()).toEqual([
      "branchCount",
      "createdAt",
      "id",
      "isSynthetic",
      "memberCount",
      "name",
      "status",
      "version",
    ]);
  });

  it("platform context uses the 1 h / 8 h session policy", async () => {
    const { app, clock } = await createTestApp(appDb);
    const qt = await createPlatformAdmin(admin, "qtttl");
    const b = new Browser(app);
    await b.login(qt.email, PASSWORD);
    await enrolMfa(b, clock);
    await b.post("/api/v1/session/context", { platform: true });
    const s = await admin
      .selectFrom("sessions")
      .select(["idle_timeout_seconds", "absolute_expires_at", "created_at"])
      .where("user_id", "=", qt.id)
      .where("revoked_at", "is", null)
      .executeTakeFirstOrThrow();
    expect(s.idle_timeout_seconds).toBe(3600);
    expect(s.absolute_expires_at.getTime() - s.created_at.getTime()).toBeLessThanOrEqual(8 * 3600 * 1000);
    clock.advance(61 * 60 * 1000);
    expect((await b.get("/api/v1/platform/organizations")).statusCode).toBe(401);
  });

  it("an organization member (even an owner in org context) is refused on /platform/*", async () => {
    const { app } = await createTestApp(appDb);
    const email = (
      await admin
        .selectFrom("users")
        .select("email")
        .where("id", "=", org.teacherAUserId)
        .executeTakeFirstOrThrow()
    ).email!;
    const b = new Browser(app);
    await b.login(email, PASSWORD);
    expect((await b.get("/api/v1/session")).json()).toMatchObject({ activeRole: "teacher" });
    expect((await b.get("/api/v1/platform/organizations")).statusCode).toBe(403);
    expect((await b.post("/api/v1/session/context", { platform: true })).statusCode).toBe(403);
  });
});
