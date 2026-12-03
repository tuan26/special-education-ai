import { afterAll, describe, expect, it } from "vitest";
import { dbAs } from "../support/db.ts";
import { createTestApp } from "../support/http.ts";

// TC-56 (header part, FR-035c).
const appDb = dbAs("app_user");
afterAll(() => appDb.destroy());

describe("API security headers", () => {
  it("sends strict CSP, HSTS, nosniff, no-store and no framework fingerprint", async () => {
    const { app } = await createTestApp(appDb);
    const res = await app.inject({ method: "GET", url: "/api/v1/health/live" });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-security-policy"]).toContain("default-src 'none'");
    expect(res.headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(res.headers["strict-transport-security"]).toMatch(/max-age=\d+/);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["referrer-policy"]).toBe("no-referrer");
    expect(res.headers["x-ratelimit-limit"]).toBe("600");
  });

  it("errors are problem+json without stack traces", async () => {
    const { app } = await createTestApp(appDb);
    const res = await app.inject({ method: "GET", url: "/api/v1/khong-ton-tai" });
    expect(res.statusCode).toBe(404);
    expect(res.headers["content-type"]).toContain("application/problem+json");
    expect(res.json()).toMatchObject({ code: "not_found", status: 404 });
    expect(res.body).not.toContain("stack");
  });
});
