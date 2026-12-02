import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, createNonce, securityOptionsFromEnv } from "./lib/security/headers";

/**
 * Per-request nonce-based Content-Security-Policy (T033, FR-035c).
 * Next.js reads the nonce from the CSP request header and tags its own scripts with it.
 */
export function proxy(request: NextRequest) {
  const nonce = createNonce();
  const csp = buildCsp(nonce, securityOptionsFromEnv());

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!api/|_next/static|_next/image|fonts/|icons/|favicon.ico|manifest.webmanifest|sw.js).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
