import { defineConfig, devices } from "@playwright/test";

/**
 * FEATURE 002 FULL STACK (not stubbed): real web build + API + worker + PostgreSQL + Mailpit, seeded with the
 * synthetic organization of `pnpm db:seed:synthetic`. Covers TC-19 (T161), axe on every 002 screen (T160), the
 * screenshots that need the real API (T185, T186) and, with SEED_1400=1, the SC-012 measurement (T159).
 *   pnpm --filter @sea/web exec next build
 *   pnpm --filter @sea/web exec playwright test --config playwright.full-002.config.ts [--grep-invert @perf]
 *   SEED_1400=1 pnpm --filter @sea/web exec playwright test --config playwright.full-002.config.ts tests/perf
 * Requires Docker. Synthetic data only (GIẢ LẬP).
 */
export default defineConfig({
  testDir: "tests",
  testMatch: [
    /e2e\/full-002-.*\.spec\.ts/,
    /e2e\/a11y-students\.spec\.ts/,
    /e2e\/screenshots\/002-(dong-y-va-yeu-cau-du-lieu|ho-so-kham)\.spec\.ts/,
    /perf\/student-list-load\.spec\.ts/,
  ],
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  reporter: [["list"]],
  globalSetup: "./tests/full/global-setup-002.ts",
  globalTeardown: "./tests/full/global-teardown.ts",
  use: {
    baseURL: "http://127.0.0.1:3300",
    trace: "off",
    actionTimeout: 15_000,
    locale: "vi-VN",
    timezoneId: "Asia/Ho_Chi_Minh",
  },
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
    command: "pnpm exec next start --port 3300 --hostname 127.0.0.1",
    url: "http://127.0.0.1:3300/dang-nhap",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
