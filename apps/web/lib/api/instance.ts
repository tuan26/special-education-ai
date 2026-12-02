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
