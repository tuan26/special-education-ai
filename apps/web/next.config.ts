import type { NextConfig } from "next";
import { securityOptionsFromEnv, staticSecurityHeaders } from "./lib/security/headers";

/**
 * API origin for the same-origin proxy (/api/* → API). Rewrites are resolved at build time,
 * so API_ORIGIN must be set when running `next build` for a deployment.
 */
const apiOrigin = (process.env.API_ORIGIN ?? "http://127.0.0.1:3001").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  // Container image build (infra/docker/web.Dockerfile) sets NEXT_OUTPUT=standalone.
  ...(process.env.NEXT_OUTPUT === "standalone" ? { output: "standalone" as const } : {}),
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ["@sea/contracts"],
  async headers() {
    const options = securityOptionsFromEnv();
    return [
      { source: "/:path*", headers: staticSecurityHeaders(options) },
      {
        // Authenticated API responses must never be cached by the browser or the service worker.
        source: "/api/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiOrigin}/api/:path*` }];
  },
};

export default nextConfig;
