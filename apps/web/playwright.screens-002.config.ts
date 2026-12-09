import { defineConfig, devices } from "@playwright/test";

/**
 * Founder-review screenshots for Feature 002 (T183–T189) → docs/screenshots/002/<nhóm>/.
 * Synthetic adapter only: build first with
 *   NEXT_PUBLIC_APP_ENV=test NEXT_PUBLIC_STUDENT_DATA_SOURCE=mock pnpm exec next build
 * Not part of the normal e2e run (playwright.config.ts ignores tests/e2e/screenshots).
 */
const PORT = Number(process.env.SCREENS_PORT ?? 3500);

export default defineConfig({
  testDir: "tests/e2e/screenshots",
  // These two groups need the real API (consent, records): playwright.full-002.config.ts.
  testIgnore: /002-(dong-y-va-yeu-cau-du-lieu|ho-so-kham)\.spec\.ts/,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  reporter: [["list"]],
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: "off", locale: "vi-VN", timezoneId: "Asia/Ho_Chi_Minh" },
  projects: [
    {
      name: "mobile-360",
      use: { ...devices["Pixel 5"], viewport: { width: 360, height: 780 }, deviceScaleFactor: 2 },
    },
    {
      name: "desktop-1280",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 },
    },
  ],
  webServer: {
    command: `pnpm exec next start --port ${PORT} --hostname 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}/dang-nhap`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
