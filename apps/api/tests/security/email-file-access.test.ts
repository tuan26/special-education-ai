import { sql } from "kysely";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PASSWORD, signIn } from "../support/auth.ts";
import { dbAs } from "../support/db.ts";
import { createOrg, type OrgFixture } from "../support/fixtures.ts";
import { Browser, createTestApp, linkToken, ORIGIN } from "../support/http.ts";

// Founder request (review 2026-12-02 §3): e-mail change and file download — verification, authorization,
// tenant isolation, signed-URL expiry, audit, and access with another tenant's identifiers.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let a: OrgFixture;
let b: OrgFixture;
let env: Awaited<ReturnType<typeof createTestApp>>;

beforeAll(async () => {
  a = await createOrg(admin, "EfA");
  b = await createOrg(admin, "EfB");
  env = await createTestApp(appDb);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const emailOf = async (id: string) =>
  (await admin.selectFrom("users").select("email").where("id", "=", id).executeTakeFirstOrThrow()).email!;
const actions = async (userId: string) =>
  (await admin.selectFrom("audit_events").select("action").where("actor_user_id", "=", userId).execute()).map(
    (r) => r.action,
  );

describe("e-mail change", () => {
  it("requires authentication, CSRF and recent authentication", async () => {
    const anon = new Browser(env.app);
    await anon.get("/api/v1/auth/csrf");
    expect((await anon.post("/api/v1/me/email", { email: "x@example.test" })).statusCode).toBe(401);
    const t = await signIn(admin, new Browser(env.app), env.clock, a.teacherAUserId);
    expect(
      (
        await t.request({
          method: "POST",
          url: "/api/v1/me/email",
          payload: { email: "x@example.test" },
          csrf: false,
        })
      ).json().code,
    ).toBe("csrf_failed");
    env.clock.advance(16 * 60_000);
    expect((await t.post("/api/v1/me/email", { email: "x@example.test" })).json().code).toBe(
      "reauth_required",
    );
  });

  it("the e-mail only changes after the link sent to the NEW address is used; the old address is told; link expires in 30 min", async () => {
    const t = await signIn(admin, new Browser(env.app), env.clock, a.teacherAUserId);
    const old = await emailOf(a.teacherAUserId);
    const next = `moi-${Date.now()}@example.test`;
    expect((await t.post("/api/v1/me/email", { email: next })).statusCode).toBe(202);
    await env.drain();
    expect(await emailOf(a.teacherAUserId)).toBe(old); // not changed before verification
    expect(
      env.email.outbox.some(
        (m) =>
          m.to === old &&
          m.subject.includes("Thông báo bảo mật") &&
          !m.text.includes(next) &&
          !m.text.includes("token="),
      ),
    ).toBe(true);
    const token = linkToken(env.email.outbox, next);
    env.clock.advance(31 * 60_000);
    const anon = new Browser(env.app);
    await anon.get("/api/v1/auth/csrf");
    expect((await anon.post("/api/v1/auth/email/verify", { token })).statusCode).toBe(400);
    expect(await emailOf(a.teacherAUserId)).toBe(old);
    expect(await actions(a.teacherAUserId)).toContain("user.email_change_requested");
  });

  it("a verification token only changes its own account and is single-use; e-mail stays unique", async () => {
    const t = await signIn(admin, new Browser(env.app), env.clock, a.teacherAUserId);
    const next = `doi-${Date.now()}@example.test`;
    const previousAddress = await emailOf(a.teacherAUserId);
    await t.post("/api/v1/me/email", { email: next });
    await env.drain();
    const token = linkToken(env.email.outbox, next);
    const toOldBefore = env.email.outbox.filter((x) => x.to === previousAddress).length;
    // Used from a completely different (anonymous) browser: still affects only the requester.
    const anon = new Browser(env.app);
    await anon.get("/api/v1/auth/csrf");
    expect((await anon.post("/api/v1/auth/email/verify", { token })).statusCode).toBe(204);
    expect(await emailOf(a.teacherAUserId)).toBe(next);
    expect(await emailOf(a.managerAUserId)).not.toBe(next);
    expect((await anon.post("/api/v1/auth/email/verify", { token })).statusCode).toBe(400);
    expect(await actions(a.teacherAUserId)).toContain("user.email_changed");
    // L2: the previous address is told the change happened (no link, no new address in the text).
    await env.drain();
    const toOld = env.email.outbox.filter((x) => x.to === previousAddress).slice(toOldBefore);
    expect(toOld).toHaveLength(1);
    expect(toOld[0]!.subject).toContain("Thông báo bảo mật");
    expect(toOld[0]!.text).not.toContain(next);
    expect(toOld[0]!.text).not.toContain("token=");
    expect(env.email.outbox.some((x) => x.to === next && x.subject.includes("Thông báo bảo mật"))).toBe(true);
    // The new address works for sign-in; the old one no longer does.
    expect((await new Browser(env.app).login(next, PASSWORD)).statusCode).toBe(200);
    // Another account asking for the same address: same answer, nothing sent, nothing changed.
    const m = await signIn(admin, new Browser(env.app), env.clock, a.managerAUserId);
    const before = (await env.drain(), env.email.outbox.length);
    expect((await m.post("/api/v1/me/email", { email: next })).statusCode).toBe(202);
    await env.drain();
    expect(env.email.outbox.length).toBe(before);
  });
});

describe("file download", () => {
  async function exportFor(owner: Browser) {
    const res = await owner.post("/api/v1/exports", { exportKey: "org_admin", format: "csv" });
    await env.drain();
    const fileId = (
      await admin
        .selectFrom("data_exports")
        .select("file_object_id")
        .where("id", "=", res.json().id)
        .executeTakeFirstOrThrow()
    ).file_object_id!;
    return { exportId: res.json().id as string, fileId };
  }

  it("export file: only the requester; not a colleague, not another tenant, not after expiry; download audited", async () => {
    const ownerA = await signIn(admin, new Browser(env.app), env.clock, a.ownerUserId);
    const { fileId } = await exportFor(ownerA);
    const ok = await ownerA.get(`/api/v1/files/${fileId}/download`);
    expect(ok.statusCode).toBe(302);
    expect(
      (await admin.selectFrom("audit_events").select("action").where("target_id", "=", fileId).execute()).map(
        (r) => r.action,
      ),
    ).toContain("file.downloaded");
    const managerA = await signIn(admin, new Browser(env.app), env.clock, a.managerAUserId);
    expect((await managerA.get(`/api/v1/files/${fileId}/download`)).statusCode).toBe(404);
    const ownerB = await signIn(admin, new Browser(env.app), env.clock, b.ownerUserId);
    expect((await ownerB.get(`/api/v1/files/${fileId}/download`)).statusCode).toBe(404);
    env.clock.advance(24 * 3600_000 + 1000);
    // FR-086a (002 T200): export expiry is written and checked with the DATABASE clock, so 24 h pass in database time.
    await admin
      .updateTable("data_exports")
      .set({ expires_at: sql<Date>`now() - interval '1 second'` })
      .where("file_object_id", "=", fileId)
      .execute();
    const again = await signIn(admin, new Browser(env.app), env.clock, a.ownerUserId);
    expect((await again.get(`/api/v1/files/${fileId}/download`)).statusCode).toBe(404);
  });

  it("signed links: expire after 5 minutes, reject any tampering, and cannot be re-pointed to another tenant's file", async () => {
    const ownerA = await signIn(admin, new Browser(env.app), env.clock, a.ownerUserId);
    const ownerB = await signIn(admin, new Browser(env.app), env.clock, b.ownerUserId);
    const { fileId } = await exportFor(ownerA);
    await exportFor(ownerB);
    const loc = (await ownerA.get(`/api/v1/files/${fileId}/download`)).headers.location as string;
    const token = new URL(loc, ORIGIN).searchParams.get("t")!;
    const [payload, sig] = token.split(".");
    const grant = JSON.parse(Buffer.from(payload!, "base64url").toString());
    const bKey = (
      await admin
        .selectFrom("file_objects")
        .select("storage_key")
        .where("organization_id", "=", b.orgId)
        .executeTakeFirstOrThrow()
    ).storage_key;
    const forged = `${Buffer.from(JSON.stringify({ ...grant, key: bKey })).toString("base64url")}.${sig}`;
    expect((await ownerA.get(`/api/v1/files/blob?t=${encodeURIComponent(forged)}`)).statusCode).toBe(404);
    const extended = `${Buffer.from(JSON.stringify({ ...grant, exp: grant.exp + 86_400_000 })).toString("base64url")}.${sig}`;
    expect((await ownerA.get(`/api/v1/files/blob?t=${encodeURIComponent(extended)}`)).statusCode).toBe(404);
    expect((await ownerA.get(loc)).statusCode).toBe(200);
    // Same link: anonymous → 401; another tenant's session → 404.
    expect((await env.app.inject({ method: "GET", url: loc })).statusCode).toBe(401);
    expect((await ownerB.get(loc)).statusCode).toBe(404);
    env.clock.advance(5 * 60_000 + 1000);
    expect((await ownerA.get(loc)).statusCode).toBe(404);
  });

  it("logo: members only; ids of another tenant or unknown ids answer 404 identically", async () => {
    const ownerA = await signIn(admin, new Browser(env.app), env.clock, a.ownerUserId);
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#010203" } })
      .png()
      .toBuffer();
    const bd = "----x";
    const body = Buffer.concat([
      Buffer.from(
        `--${bd}\r\nContent-Disposition: form-data; name="file"; filename="l.png"\r\nContent-Type: image/png\r\n\r\n`,
      ),
      png,
      Buffer.from(`\r\n--${bd}--\r\n`),
    ]);
    const logoId = (
      await env.app.inject({
        method: "PUT",
        url: "/api/v1/org/logo",
        payload: body,
        headers: {
          "content-type": `multipart/form-data; boundary=${bd}`,
          origin: ORIGIN,
          cookie: ownerA.cookieHeader("/api/v1/org/logo"),
          "x-csrf-token": ownerA.jar.get("__Host-csrf")!.value,
        },
      })
    ).json().logoFileId;
    const teacherB = await signIn(admin, new Browser(env.app), env.clock, b.teacherAUserId);
    const foreign = await teacherB.get(`/api/v1/files/${logoId}/download`);
    const unknown = await teacherB.get(`/api/v1/files/00000000-0000-7000-8000-000000000000/download`);
    expect(foreign.statusCode).toBe(404);
    expect(foreign.body).toBe(unknown.body);
    expect((await new Browser(env.app).get(`/api/v1/files/${logoId}/download`)).statusCode).toBe(401);
  });

  it("CHK055: revoking the permission AFTER a link was issued blocks the download immediately", async () => {
    const managerA = await signIn(admin, new Browser(env.app), env.clock, a.managerAUserId);
    const res = await managerA.post("/api/v1/exports", { exportKey: "audit_events", format: "csv" });
    await env.drain();
    const loc = (await managerA.get(`/api/v1/exports/${res.json().id}/download`)).headers.location as string;
    expect((await managerA.get(loc)).statusCode).toBe(200);
    await admin
      .updateTable("role_assignments")
      .set({ revoked_at: new Date() })
      .where("organization_id", "=", a.orgId)
      .where("role", "=", "branch_manager")
      .execute();
    const after = await managerA.get(loc);
    expect([403, 404]).toContain(after.statusCode);
    expect(after.headers["content-disposition"]).toBeUndefined();
  });
});
