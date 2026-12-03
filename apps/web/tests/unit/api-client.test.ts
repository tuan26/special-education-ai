import { describe, expect, it, vi as mock } from "vitest";
import { createApiClient } from "@/lib/api/client";

// T038 / TC-51 client part: CSRF header, single shared refresh, retry once, no token storage.
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const expired = () => json(401, { type: "x", title: "x", status: 401, code: "access_token_expired" });

describe("api client", () => {
  it("sends FormData as multipart (no JSON content type, body untouched)", async () => {
    const fetch = mock.fn(
      async (_url: RequestInfo | URL, _init?: RequestInit) => new Response(null, { status: 204 }),
    );
    const api = createApiClient({ fetch, getCsrfToken: () => "csrf-123" });
    const form = new FormData();
    form.append("file", new Blob(["x"], { type: "image/png" }), "logo.png");
    await api.put("/org/logo", { body: form });
    const init = fetch.mock.calls[0]![1] as RequestInit;
    expect((init.headers as Record<string, string>)["Content-Type"]).toBeUndefined();
    expect((init.headers as Record<string, string>)["X-CSRF-Token"]).toBe("csrf-123");
    expect(init.body).toBe(form);
  });

  it("sends the CSRF header on unsafe methods only, with credentials and no-store", async () => {
    const fetch = mock.fn(
      async (_url: RequestInfo | URL, _init?: RequestInit) => new Response(null, { status: 204 }),
    );
    const api = createApiClient({ fetch, getCsrfToken: () => "csrf-123" });
    await api.post("/x", { body: { a: 1 } });
    await api.get("/y");
    const [post, get] = fetch.mock.calls.map((c) => c[1] as RequestInit);
    expect((post!.headers as Record<string, string>)["X-CSRF-Token"]).toBe("csrf-123");
    expect((get!.headers as Record<string, string>)["X-CSRF-Token"]).toBeUndefined();
    expect(post!.credentials).toBe("include");
    expect(post!.cache).toBe("no-store");
  });

  it("refreshes once for concurrent 401 access_token_expired and retries each request once", async () => {
    let refreshed = false;
    let refreshCalls = 0;
    const fetch = mock.fn(async (url: RequestInfo | URL) => {
      const u = String(url);
      if (u.endsWith("/auth/refresh")) {
        refreshCalls++;
        await new Promise((r) => setTimeout(r, 10));
        refreshed = true;
        return new Response(null, { status: 204 });
      }
      return refreshed ? json(200, { ok: true }) : expired();
    });
    const api = createApiClient({ fetch });
    const { z } = await import("zod");
    const schema = z.object({ ok: z.boolean() });
    const results = await Promise.all([
      api.get("/a", { schema }),
      api.get("/b", { schema }),
      api.get("/c", { schema }),
    ]);
    expect(results).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(refreshCalls).toBe(1);
  });

  it("treats a 409 refresh race (another tab refreshed) as success", async () => {
    let n = 0;
    const fetch = mock.fn(async (url: RequestInfo | URL) => {
      if (String(url).endsWith("/auth/refresh"))
        return json(409, { type: "x", title: "x", status: 409, code: "conflict" });
      return n++ === 0 ? expired() : new Response(null, { status: 204 });
    });
    await expect(createApiClient({ fetch }).get("/a")).resolves.toBeUndefined();
  });

  it("calls onSessionExpired when refresh fails and never refreshes for login", async () => {
    const onSessionExpired = mock.fn();
    const fetch = mock.fn(async (url: RequestInfo | URL) =>
      String(url).endsWith("/auth/refresh")
        ? json(401, { type: "x", title: "x", status: 401, code: "unauthenticated" })
        : expired(),
    );
    const api = createApiClient({ fetch, onSessionExpired });
    await expect(api.get("/a")).rejects.toMatchObject({ status: 401 });
    expect(onSessionExpired).toHaveBeenCalledTimes(1);

    fetch.mockClear();
    await expect(api.post("/auth/login", { body: {} })).rejects.toMatchObject({ status: 401 });
    expect(fetch.mock.calls.some((c) => String(c[0]).endsWith("/auth/refresh"))).toBe(false);
  });

  it("maps network failures and problem codes to Vietnamese messages", async () => {
    const api = createApiClient({
      fetch: async () => {
        throw new TypeError("Failed to fetch");
      },
    });
    await expect(api.get("/a")).rejects.toMatchObject({
      code: "network_error",
      message: expect.stringContaining("mạng"),
    });
    const api2 = createApiClient({
      fetch: async () => json(429, { type: "x", title: "Too many", status: 429, code: "rate_limited" }),
    });
    await expect(api2.get("/a")).rejects.toMatchObject({
      code: "rate_limited",
      message: expect.stringContaining("quá nhiều"),
    });
  });

  it("source never touches web storage", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const dir = new URL("../../lib/api/", import.meta.url);
    for (const f of readdirSync(dir)) {
      // Strip comments: documentation may name the forbidden APIs.
      const src = readFileSync(new URL(f, dir), "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      expect(src).not.toMatch(/localStorage|sessionStorage|indexedDB|caches\./);
    }
  });
});
