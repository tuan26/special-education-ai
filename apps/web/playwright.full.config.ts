import { defineConfig, devices } from "@playwright/test";

/**
 * FULL-STACK E2E (not stubbed): real web + API + worker + PostgreSQL + Mailpit. Run with:
 *   pnpm --filter @sea/web exec next build && pnpm --filter @sea/web test:e2e:full -- --trace off
 * Requires Docker. Stubbed UI tests live in playwright.config.ts (tests/e2e/stub-*.spec.ts, auth.spec.ts).
 */
export default defineConfig({
  testDir: "tests/e2e",
  testMatch: /full-.*\.spec\.ts/,
  // full-002-* needs the synthetic seed and per-role sign-in (playwright.full-002.config.ts).
  testIgnore: /full-002-.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  reporter: [["list"]],
  globalSetup: "./tests/full/global-setup.ts",
  globalTeardown: "./tests/full/global-teardown.ts",
  use: { baseURL: "http://127.0.0.1:3300", trace: "off", locale: "vi-VN", timezoneId: "Asia/Ho_Chi_Minh" },
  projects: [
    { name: "mobile-360", use: { ...devices["Pixel 5"], viewport: { width: 360, height: 780 } } },
    { name: "desktop-1280", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: "pnpm exec next start --port 3300 --hostname 127.0.0.1",
    url: "http://127.0.0.1:3300/dang-nhap",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
