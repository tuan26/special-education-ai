import { timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { ForbiddenError } from "../errors.ts";

/**
 * CSRF protection for state-changing requests (T036, SR-3, TC-57): SameSite cookies + exact Origin match +
 * double-submit token (cookie `__Host-csrf` must equal header `X-CSRF-Token`). Fails closed.
 */
const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

function equal(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function registerCsrf(
  app: FastifyInstance,
  opts: { allowedOrigin: string; cookieName: string },
): void {
  const allowed = new URL(opts.allowedOrigin).origin;
  app.addHook("onRequest", async (req) => {
    if (SAFE.has(req.method)) return;
    const origin = req.headers.origin;
    if (!origin || origin !== allowed) throw ForbiddenError("csrf_failed");
    const cookie = req.cookies[opts.cookieName];
    const header = req.headers["x-csrf-token"];
    if (!cookie || typeof header !== "string" || cookie.length < 32 || !equal(cookie, header))
      throw ForbiddenError("csrf_failed");
  });
}
