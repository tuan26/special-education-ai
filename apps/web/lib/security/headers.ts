/**
 * Security headers for the web app (T033 web half, FR-035c).
 *
 * - Content-Security-Policy is per-request (nonce) and is set in `proxy.ts`; Next.js reads the
 *   nonce from the CSP request header and applies it to its own scripts.
 * - Every other header is static and set in `next.config.ts` via `headers()`.
 *
 * Kept free of Next.js imports so it can be used by next.config.ts, proxy.ts and unit tests.
 */

export interface SecurityOptions {
  /** `next dev` needs 'unsafe-eval' for React debugging; never in production builds. */
  isDev: boolean;
  /** Only when served over HTTPS in production (APP_ENV=production): HSTS + upgrade-insecure-requests. */
  enforceHttps: boolean;
}

export function securityOptionsFromEnv(
  env: Record<string, string | undefined> = process.env,
): SecurityOptions {
  return {
    isDev: env.NODE_ENV === "development",
    enforceHttps: env.APP_ENV === "production",
  };
}

/**
 * Strict nonce-based CSP. `'strict-dynamic'` lets Next's nonce-tagged bootstrap load its chunks.
 * Style attributes (used by Radix primitives for positioning) are allowed through
 * `style-src-attr 'unsafe-inline'`; `<style>` elements still need the nonce.
 */
export function buildCsp(nonce: string, options: SecurityOptions): string {
  const directives: string[] = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${options.isDev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' 'nonce-${nonce}'`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self'",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "frame-src 'none'",
  ];
  if (options.enforceHttps) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}

export function staticSecurityHeaders(options: SecurityOptions): { key: string; value: string }[] {
  const headers = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      // Microphone stays available to our own origin for voice notes (Release 2); everything else off.
      value:
        "camera=(), microphone=(self), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), " +
        "magnetometer=(), gyroscope=(), accelerometer=(), browsing-topics=(), interest-cohort=()",
    },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  ];
  if (options.enforceHttps) {
    headers.push({ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" });
  }
  return headers;
}

/** 128-bit random nonce, base64. Uses Web Crypto (available in Node 22 and the proxy runtime). */
export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}
