import type { FastifyReply, FastifyRequest } from "fastify";
import type { IssuedTokens } from "../infra/sessions.ts";
import type { RequestMeta } from "../application/auth.ts";
import { newToken } from "../domain/tokens.ts";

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

export function requestMeta(req: FastifyRequest): RequestMeta {
  return {
    ip: req.ip,
    userAgent: req.headers["user-agent"] ?? null,
    requestId: req.id,
    deviceId: req.cookies[COOKIE.device] ?? null,
  };
}

/** Ensures a device cookie exists (used for "known device" and refresh race detection, never as proof of identity). */
export function ensureDevice(req: FastifyRequest, reply: FastifyReply): RequestMeta {
  const meta = requestMeta(req);
  if (meta.deviceId) return meta;
  const deviceId = newToken();
  reply.setCookie(COOKIE.device, deviceId, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: DEVICE_MAX_AGE,
  });
  return { ...meta, deviceId };
}

/** Persistent cookies only for "remember device" sessions; otherwise browser-session cookies. */
export function setTokenCookies(reply: FastifyReply, t: IssuedTokens, now: Date, persistent: boolean) {
  const maxAge = Math.max(0, Math.floor((t.refreshExpiresAt.getTime() - now.getTime()) / 1000));
  reply.setCookie(COOKIE.access, t.accessToken, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    ...(persistent ? { maxAge } : {}),
  });
  reply.setCookie(COOKIE.refresh, t.refreshToken, {
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    path: REFRESH_PATH,
    ...(persistent ? { maxAge } : {}),
  });
}

export function clearTokenCookies(reply: FastifyReply) {
  reply.clearCookie(COOKIE.access, { httpOnly: true, secure: true, sameSite: "lax", path: "/" });
  reply.clearCookie(COOKIE.refresh, { httpOnly: true, secure: true, sameSite: "strict", path: REFRESH_PATH });
}
