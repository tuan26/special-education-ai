import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPlatformAdmin, enrolMfa, PASSWORD, signIn } from "../../support/auth.ts";
import { dbAs } from "../../support/db.ts";
import { createOrg, type OrgFixture } from "../../support/fixtures.ts";
import { Browser, createTestApp, linkToken, ORIGIN } from "../../support/http.ts";

// POST /me/email (FR-011, FR-016b), GET /files/{id}/download (FR-031), CHK013 (MFA role granted mid-session),
// CHK022/SC-004 (suspending an organization revokes access at the next request).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let org: OrgFixture;
let env: Awaited<ReturnType<typeof createTestApp>>;

beforeAll(async () => {
  org = await createOrg(admin, "Gates");
  env = await createTestApp(appDb);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("account e-mail", () => {
  it("a username account adds an e-mail after verifying it; the address can then reset the password", async () => {
    const owner = await signIn(admin, new Browser(env.app), env.clock, org.ownerUserId);
    const ua = (
      await owner.post("/api/v1/members/username-accounts", {
        displayName: "Phụ huynh có email (giả lập)",
        roles: [{ role: "parent", branchId: org.branchA }],
      })
    ).json();
    const p = new Browser(env.app);
    await p.get("/api/v1/auth/csrf");
    await p.post("/api/v1/auth/activate", {
      username: ua.username,
      activationCode: ua.activationCode,
      newPassword: PASSWORD,
      acceptPrivacyNotice: true,
    });
    const email = `ph-${Date.now()}@example.test`;
    expect((await p.post("/api/v1/me/email", { email })).statusCode).toBe(202);
    await env.drain();
    const token = linkToken(env.email.outbox, email);
    expect((await p.post("/api/v1/auth/email/verify", { token })).statusCode).toBe(204);
    expect((await p.post("/api/v1/auth/email/verify", { token })).statusCode).toBe(400);
    expect((await p.get("/api/v1/session")).json().user.email).toBe(email);
    const notes = (
      await admin
        .selectFrom("security_notifications as n")
        .innerJoin("users as u", "u.id", "n.user_id")
        .select("n.event_type")
        .where("u.email", "=", email)
        .execute()
    ).map((n) => n.event_type);
    expect(notes).toContain("email_added");
    // Taking someone else's address answers the same, sends nothing.
    const ownerEmail = (
      await admin
        .selectFrom("users")
        .select("email")
        .where("id", "=", org.ownerUserId)
        .executeTakeFirstOrThrow()
    ).email!;
    await env.drain();
    const before = env.email.outbox.length;
    expect((await p.post("/api/v1/me/email", { email: ownerEmail })).statusCode).toBe(202);
    await env.drain();
    expect(env.email.outbox.length).toBe(before);
  });
});

describe("generic file download", () => {
  it("logo: any member gets a 5-minute link; other organizations get 404", async () => {
    const owner = await signIn(admin, new Browser(env.app), env.clock, org.ownerUserId);
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#abcdef" } })
      .png()
      .toBuffer();
    const boundary = "----g";
    const body = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n`,
      ),
      png,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const up = await env.app.inject({
      method: "PUT",
      url: "/api/v1/org/logo",
      payload: body,
      headers: {
        "content-type": `multipart/form-data; boundary=${boundary}`,
        origin: ORIGIN,
        cookie: owner.cookieHeader("/api/v1/org/logo"),
        "x-csrf-token": owner.jar.get("__Host-csrf")!.value,
      },
    });
    const fileId = up.json().logoFileId;
    const teacher = await signIn(admin, new Browser(env.app), env.clock, org.teacherAUserId);
    const res = await teacher.get(`/api/v1/files/${fileId}/download`);
    expect(res.statusCode).toBe(302);
    expect((await env.app.inject({ method: "GET", url: res.headers.location as string })).statusCode).toBe(
      200,
    );
    const other = await createOrg(admin, "GatesOther");
    const outsider = await signIn(admin, new Browser(env.app), env.clock, other.teacherAUserId);
    expect((await outsider.get(`/api/v1/files/${fileId}/download`)).statusCode).toBe(404);
  });
});

describe("revocation takes effect at the next request", () => {
  it("CHK013: granting an MFA-mandatory role during a session blocks admin endpoints until MFA is set up", async () => {
    const owner = await signIn(admin, new Browser(env.app), env.clock, org.ownerUserId);
    const t = await signIn(admin, new Browser(env.app), env.clock, org.teacherAUserId);
    expect((await t.get("/api/v1/branches")).statusCode).toBe(200);
    const m = (
      await admin
        .selectFrom("memberships")
        .select("id")
        .where("user_id", "=", org.teacherAUserId)
        .where("organization_id", "=", org.orgId)
        .executeTakeFirstOrThrow()
    ).id;
    expect(
      (await owner.post(`/api/v1/members/${m}/roles`, { role: "branch_manager", branchId: org.branchB }))
        .statusCode,
    ).toBe(201);
    expect((await t.get("/api/v1/branches")).json().code).toBe("mfa_required");
    expect((await t.get("/api/v1/session")).json()).toMatchObject({
      mfaPending: true,
      mfa: { setupRequired: true },
    });
  });

  it("CHK022/SC-004: suspending the organization ends sessions working in it immediately", async () => {
    const o2 = await createOrg(admin, "Suspend");
    const teacher = await signIn(admin, new Browser(env.app), env.clock, o2.teacherAUserId);
    expect((await teacher.get("/api/v1/branches")).statusCode).toBe(200);
    const qt = await createPlatformAdmin(admin, "qtsus");
    const p = new Browser(env.app);
    await p.login(qt.email, PASSWORD);
    await enrolMfa(p, env.clock);
    await p.post("/api/v1/session/context", { platform: true });
    const row = (await p.get("/api/v1/platform/organizations?limit=100"))
      .json()
      .items.find((o: { id: string }) => o.id === o2.orgId);
    expect(
      (
        await p.patch(`/api/v1/platform/organizations/${o2.orgId}/status`, {
          status: "suspended",
          reason: "Kiểm thử tạm ngừng",
          version: row.version,
        })
      ).statusCode,
    ).toBe(200);
    expect((await teacher.get("/api/v1/branches")).statusCode).toBe(401);
    const again = new Browser(env.app);
    const email = (
      await admin
        .selectFrom("users")
        .select("email")
        .where("id", "=", o2.teacherAUserId)
        .executeTakeFirstOrThrow()
    ).email!;
    await again.login(email, PASSWORD);
    expect((await again.get("/api/v1/session")).json()).toMatchObject({ roles: [], activeOrg: null });
  });
});
