"use client";

import { createApiClient } from "./client";

/** App-wide API client. When the session can no longer be refreshed, go back to the login page. */
export const api = createApiClient({
  onSessionExpired: () => {
    if (typeof window !== "undefined" && !window.location.pathname.startsWith("/dang-nhap")) {
      window.location.assign("/dang-nhap?het-phien=1");
    }
  },
});

/** Makes sure the readable CSRF cookie exists before a public form posts (login, activation, reset). */
export function ensureCsrf(): Promise<void> {
  return api.get("/auth/csrf").then(
    () => undefined,
    () => undefined,
  );
}
