import { afterAll, describe, expect, it } from "vitest";
import { dbAs } from "../support/db.ts";
import { Browser, createTestApp, ORIGIN } from "../support/http.ts";

// TC-57 (SR-3, TH-09): state-changing requests need a matching CSRF token AND a same-site Origin.
const appDb = dbAs("app_user");
afterAll(() => appDb.destroy());

const body = { identifier: "khong-ai@example.test", password: "mật khẩu bất kỳ 123" };

describe("CSRF protection", () => {
  it("issues a JS-readable CSRF cookie (the only non-HttpOnly cookie)", async () => {
    const { app } = await createTestApp(appDb);
    const res = await app.inject({ method: "GET", url: "/api/v1/auth/csrf" });
    const c = (
      res.cookies as {
        name: string;
        httpOnly?: boolean;
        secure?: boolean;
        path?: string;
        sameSite?: string;
      }[]
    ).find((x) => x.name === "__Host-csrf");
    expect(c).toMatchObject({ secure: true, path: "/", sameSite: "Strict" });
    expect(c?.httpOnly).toBeFalsy();
  });

  it("rejects a mutating request without the CSRF header", async () => {
    const { app } = await createTestApp(appDb);
    const b = new Browser(app);
    await b.get("/api/v1/auth/csrf");
    const res = await b.request({ method: "POST", url: "/api/v1/auth/login", payload: body, csrf: false });
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe("csrf_failed");
  });

  it("rejects a header that does not match the cookie", async () => {
    const { app } = await createTestApp(appDb);
    const b = new Browser(app);
    await b.get("/api/v1/auth/csrf");
    const res = await b.request({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: body,
      csrf: false,
      headers: { "x-csrf-token": "forged-token-value" },
    });
    expect(res.json().code).toBe("csrf_failed");
  });

  it("rejects a foreign or missing Origin even with a valid token", async () => {
    const { app } = await createTestApp(appDb);
    const b = new Browser(app);
    await b.get("/api/v1/auth/csrf");
    const foreign = await b.request({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: body,
      headers: { origin: "https://evil.example" },
    });
    expect(foreign.statusCode).toBe(403);
    expect(foreign.json().code).toBe("csrf_failed");
    const csrf = b.jar.get("__Host-csrf")!.value;
    const noOrigin = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: body,
      headers: { cookie: `__Host-csrf=${csrf}`, "x-csrf-token": csrf },
    });
    expect(noOrigin.statusCode).toBe(403);
  });

  it("accepts a same-origin request with a matching token (reaches the handler)", async () => {
    const { app } = await createTestApp(appDb);
    const b = new Browser(app);
    await b.get("/api/v1/auth/csrf");
    const res = await b.post("/api/v1/auth/login", body);
    expect(res.statusCode).toBe(401);
    expect(ORIGIN).toBeTruthy();
  });

  it("logout and refresh are CSRF-protected too", async () => {
    const { app } = await createTestApp(appDb);
    for (const url of ["/api/v1/auth/logout", "/api/v1/auth/refresh"]) {
      const res = await app.inject({ method: "POST", url, headers: { origin: ORIGIN } });
      expect(res.statusCode).toBe(403);
    }
  });
});
