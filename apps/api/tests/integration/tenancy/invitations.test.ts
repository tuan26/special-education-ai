import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPlatformAdmin, enrolMfa, PASSWORD } from "../../support/auth.ts";
import { dbAs } from "../../support/db.ts";
import { Browser, createTestApp, linkToken } from "../../support/http.ts";

// TC-19 (invitation part): expired / used / unknown links get the same answer and reveal nothing.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let env: Awaited<ReturnType<typeof createTestApp>>;
let platform: Browser;

beforeAll(async () => {
  env = await createTestApp(appDb);
  const qt = await createPlatformAdmin(admin, "qtinv");
  platform = new Browser(env.app);
  await platform.login(qt.email, PASSWORD);
  await enrolMfa(platform, env.clock);
  await platform.post("/api/v1/session/context", { platform: true });
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

async function invite(): Promise<{ email: string; token: string }> {
  const email = `moi-${Math.random().toString(36).slice(2, 10)}@example.test`;
  const res = await platform.post("/api/v1/platform/organizations", {
    name: `TT ${email}`,
    ownerEmail: email,
  });
  expect(res.statusCode).toBe(201);
  await env.drain();
  return { email, token: linkToken(env.email.outbox, email) };
}

describe("invitation links", () => {
  it("expire after 7 days with the same generic answer as an unknown link", async () => {
    const { token } = await invite();
    const b = new Browser(env.app);
    await b.get("/api/v1/auth/csrf");
    env.clock.advance(7 * 24 * 3600 * 1000 + 1000);
    const body = { token, displayName: "Người được mời", newPassword: PASSWORD, acceptPrivacyNotice: true };
    const expired = await b.post("/api/v1/auth/activate", body);
    const unknown = await b.post("/api/v1/auth/activate", { ...body, token: "A".repeat(43) });
    expect(expired.statusCode).toBe(400);
    expect(expired.json()).toEqual(unknown.json());
    expect(JSON.stringify(expired.json())).not.toMatch(/example\.test|Trung tâm|TT /);
    expect((await b.post("/api/v1/auth/activation/preview", { token })).json()).toEqual({ valid: false });
    env.clock.advance(-(7 * 24 * 3600 * 1000 + 1000));
  });

  it("cannot be used twice, including concurrently", async () => {
    const { token } = await invite();
    const body = { token, displayName: "Người được mời", newPassword: PASSWORD, acceptPrivacyNotice: true };
    const [a, c] = [new Browser(env.app), new Browser(env.app)];
    await a.get("/api/v1/auth/csrf");
    await c.get("/api/v1/auth/csrf");
    const results = await Promise.all([
      a.post("/api/v1/auth/activate", body),
      c.post("/api/v1/auth/activate", body),
    ]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 400]);
  });

  it("only the hash of the link is stored; the queue never carries the link", async () => {
    const { email, token } = await invite();
    const rows = await admin
      .selectFrom("invitations")
      .select(["token_hash"])
      .where("email", "=", email)
      .execute();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.token_hash.toString("utf8")).not.toContain(token);
    expect(JSON.stringify(env.queue.sent)).not.toContain(token);
  });
});
