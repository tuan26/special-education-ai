/**
 * CSRF double-submit (R-05). The CSRF cookie is the ONLY cookie JavaScript can read; access and
 * refresh tokens are HttpOnly and never touched here.
 *
 * The cookie name must match the API (apps/api identity module). `__Host-` requires HTTPS; local
 * HTTP development can override the name with NEXT_PUBLIC_CSRF_COOKIE_NAME.
 */
export const CSRF_COOKIE_NAME = process.env.NEXT_PUBLIC_CSRF_COOKIE_NAME ?? "__Host-csrf";
export const CSRF_HEADER_NAME = "X-CSRF-Token";

export function readCookie(cookieString: string, name: string): string | undefined {
  for (const part of cookieString.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      const raw = part.slice(index + 1).trim();
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return undefined;
}

export function readCsrfTokenFromDocument(): string | undefined {
  if (typeof document === "undefined") return undefined;
  return readCookie(document.cookie, CSRF_COOKIE_NAME);
}
