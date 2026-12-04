import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../../src/db/context.ts";
import type { TenantContext } from "../../../src/modules/authz/index.ts";
import { NOTIFICATION_TEMPLATES, notifyUser } from "../../../src/modules/platform/index.ts";
import { signIn } from "../../support/auth.ts";
import { dbAs } from "../../support/db.ts";
import { addMember, createOrg, createUser, type OrgFixture } from "../../support/fixtures.ts";
import { Browser, createTestApp } from "../../support/http.ts";

// T031 — R2-18, FR-030, FR-072: in-app notifications; fixed templates without child data; own rows only.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let a: OrgFixture;
let b: OrgFixture;
let env: Awaited<ReturnType<typeof createTestApp>>;

const ctxOf = (o: OrgFixture, userId: string): TenantContext => ({
  userId,
  organizationId: o.orgId,
  activeRole: "owner",
  scopes: [{ kind: "org" }],
  requestId: "t-notify",
  mfaVerified: true,
  lastAuthAt: new Date(),
});
const notify = (o: OrgFixture, from: string, input: Parameters<typeof notifyUser>[2]) =>
  withDbContext(appDb, { organizationId: o.orgId, userId: from }, (trx) =>
    notifyUser(trx, ctxOf(o, from), input),
  );

beforeAll(async () => {
  a = await createOrg(admin, "NotiA");
  b = await createOrg(admin, "NotiB");
  env = await createTestApp(appDb);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("notifyUser", () => {
  it("templates are fixed Vietnamese text with no placeholders (no child data can be interpolated)", () => {
    for (const [kind, t] of Object.entries(NOTIFICATION_TEMPLATES)) {
      expect(kind).toMatch(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){1,3}$/);
      expect(t.title.length).toBeGreaterThan(3);
      expect(`${t.title}${t.body}`).not.toMatch(/[{}$%]/);
    }
  });

  it("notifies an active member of the same organization; refuses unknown kinds, non-members, other tenants", async () => {
    await notify(a, a.ownerUserId, {
      userId: a.teacherAUserId,
      kind: "import.finished",
      refType: "import_batch",
      refId: a.branchA,
    });
    expect(
      await admin
        .selectFrom("in_app_notifications")
        .select("kind")
        .where("user_id", "=", a.teacherAUserId)
        .execute(),
    ).toHaveLength(1);
    await expect(
      notify(a, a.ownerUserId, {
        userId: a.teacherAUserId,
        kind: "made.up_kind" as never,
        refType: "x_y",
        refId: a.branchA,
      }),
    ).rejects.toThrow();
    // A user of org B is not a member of org A.
    await expect(
      notify(a, a.ownerUserId, {
        userId: b.teacherAUserId,
        kind: "import.finished",
        refType: "import_batch",
        refId: a.branchA,
      }),
    ).rejects.toThrow();
    const deactivated = await createUser(admin, "NotiOff");
    await addMember(admin, a.orgId, deactivated, [{ role: "teacher", branchId: a.branchA }], "deactivated");
    await expect(
      notify(a, a.ownerUserId, {
        userId: deactivated,
        kind: "import.finished",
        refType: "import_batch",
        refId: a.branchA,
      }),
    ).rejects.toThrow();
  });
});

describe("GET /me/notifications, POST /me/notifications/:id/read", () => {
  it("lists only the caller's own notifications with template text; marks read; others' ids → 404", async () => {
    await notify(a, a.ownerUserId, {
      userId: a.managerAUserId,
      kind: "transfer.pending",
      refType: "branch_transfer",
      refId: a.branchB,
    });
    await notify(b, b.ownerUserId, {
      userId: b.managerAUserId,
      kind: "transfer.pending",
      refType: "branch_transfer",
      refId: b.branchB,
    });
    const managerA = await signIn(admin, new Browser(env.app), env.clock, a.managerAUserId);
    const list = await managerA.get("/api/v1/me/notifications");
    expect(list.statusCode, list.body).toBe(200);
    const body = list.json() as {
      items: { id: string; kind: string; title: string; body: string; readAt: string | null }[];
      unreadCount: number;
    };
    expect(body.items).toHaveLength(1);
    expect(body.items[0]!.title).toBe(NOTIFICATION_TEMPLATES["transfer.pending"].title);
    expect(body.unreadCount).toBe(1);
    expect(list.body).not.toContain(b.branchB);

    const id = body.items[0]!.id;
    expect((await managerA.post(`/api/v1/me/notifications/${id}/read`, {})).statusCode).toBe(204);
    expect((await managerA.post(`/api/v1/me/notifications/${id}/read`, {})).statusCode).toBe(204); // idempotent
    const after = (await managerA.get("/api/v1/me/notifications")).json() as typeof body;
    expect(after.unreadCount).toBe(0);
    expect(after.items[0]!.readAt).not.toBeNull();

    const foreignId = (
      await admin
        .selectFrom("in_app_notifications")
        .select("id")
        .where("user_id", "=", b.managerAUserId)
        .executeTakeFirstOrThrow()
    ).id;
    expect((await managerA.post(`/api/v1/me/notifications/${foreignId}/read`, {})).statusCode).toBe(404);
    const colleague = await signIn(admin, new Browser(env.app), env.clock, a.teacherAUserId);
    expect((await colleague.post(`/api/v1/me/notifications/${id}/read`, {})).statusCode).toBe(404);
    expect((await new Browser(env.app).get("/api/v1/me/notifications")).statusCode).toBe(401);
    const unchanged = await admin
      .selectFrom("in_app_notifications")
      .select("read_at")
      .where("id", "=", foreignId)
      .executeTakeFirstOrThrow();
    expect(unchanged.read_at).toBeNull();
  });
});
