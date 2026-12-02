import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Kysely } from "kysely";
import { z } from "zod";
import type { DB } from "../../../db/types.ts";
import type { Clock } from "../../../shared/clock.ts";
import { newToken } from "../domain/tokens.ts";
import { authenticate, login, logout, refresh, sessionView, type RequestMeta } from "../application/auth.ts";
import type { IssuedTokens } from "../infra/sessions.ts";

/**
 * Cookie names (R-05, FR-017). `__Host-` cookies are Secure, Path=/ and host-only. The refresh token must be
 * scoped to its endpoint, which `__Host-` forbids (it requires Path=/), so it uses `__Secure-` + Path.
 */
export const COOKIE = {
  access: "__Host-at",
  refresh: "__Secure-rt",
  csrf: "__Host-csrf",
  device: "__Host-did",
} as const;
export const REFRESH_PATH = "/api/v1/auth/refresh";
const DEVICE_MAX_AGE = 400 * 24 * 3600;

const LoginBody = z.object({
  identifier: z.string().trim().min(3).max(254),
  password: z.string().min(1).max(1024),
  rememberDevice: z.boolean().optional().default(false),
});

export function requestMeta(req: FastifyRequest): RequestMeta {
  return {
    ip: req.ip,
    userAgent: req.headers["user-agent"] ?? null,
    requestId: req.id,
    deviceId: req.cookies[COOKIE.device] ?? null,
  };
}

function setTokenCookies(reply: FastifyReply, t: IssuedTokens, now: Date, persistent: boolean) {
  const refreshMaxAge = Math.max(0, Math.floor((t.refreshExpiresAt.getTime() - now.getTime()) / 1000));
  reply.setCookie(COOKIE.access, t.accessToken, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    ...(persistent ? { maxAge: refreshMaxAge } : {}),
  });
  reply.setCookie(COOKIE.refresh, t.refreshToken, {
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    path: REFRESH_PATH,
    ...(persistent ? { maxAge: refreshMaxAge } : {}),
  });
}

function clearTokenCookies(reply: FastifyReply) {
  reply.clearCookie(COOKIE.access, { httpOnly: true, secure: true, sameSite: "lax", path: "/" });
  reply.clearCookie(COOKIE.refresh, { httpOnly: true, secure: true, sameSite: "strict", path: REFRESH_PATH });
}

export function identityRoutes(app: FastifyInstance, deps: { db: Kysely<DB>; clock: Clock }) {
  const { db, clock } = deps;

  app.get("/api/v1/auth/csrf", async (req, reply) => {
    const existing = req.cookies[COOKIE.csrf];
    const token = existing && existing.length >= 32 ? existing : newToken();
    reply.setCookie(COOKIE.csrf, token, { httpOnly: false, secure: true, sameSite: "strict", path: "/" });
    return { csrfToken: token };
  });

  app.post("/api/v1/auth/login", async (req, reply) => {
    const body = LoginBody.parse(req.body);
    const now = clock.now();
    let meta = requestMeta(req);
    if (!meta.deviceId) {
      const deviceId = newToken();
      reply.setCookie(COOKIE.device, deviceId, {
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        path: "/",
        maxAge: DEVICE_MAX_AGE,
      });
      meta = { ...meta, deviceId };
    }
    const result = await login(db, body, meta, now);
    setTokenCookies(reply, result, now, result.rememberDevice);
    return { mfaRequired: result.mfaRequired, mfaSetupRequired: result.mfaSetupRequired };
  });

  app.post("/api/v1/auth/refresh", async (req, reply) => {
    const now = clock.now();
    try {
      const tokens = await refresh(db, req.cookies[COOKIE.refresh], requestMeta(req), now);
      // A refreshed session keeps its persistence: persistent cookies only when the refresh outlives a browser session.
      setTokenCookies(
        reply,
        tokens,
        now,
        tokens.refreshExpiresAt.getTime() - now.getTime() > 24 * 3600 * 1000,
      );
      return reply.code(204).send();
    } catch (err) {
      if ((err as { status?: number }).status === 401) clearTokenCookies(reply);
      throw err;
    }
  });

  app.post("/api/v1/auth/logout", async (req, reply) => {
    await logout(db, req.cookies[COOKIE.access], requestMeta(req), clock.now());
    clearTokenCookies(reply);
    return reply.code(204).send();
  });

  app.get("/api/v1/session", async (req) => {
    const s = await authenticate(db, req.cookies[COOKIE.access], clock.now());
    return sessionView(db, s);
  });
}
