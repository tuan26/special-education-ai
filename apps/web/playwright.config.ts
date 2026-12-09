import { defineConfig, devices } from "@playwright/test";

/**
 * E2E (T010): Playwright 1.63.0 with the pre-installed Chromium, two viewports (360 px phone, 1280 px desktop).
 * The web app runs from a production build; API responses are stubbed per test until full-stack E2E (US1).
 */
const PORT = Number(process.env.E2E_PORT ?? 3100);

export default defineConfig({
  testDir: "tests/e2e",
  // Full-stack specs run with playwright.full.config.ts.
  // a11y-students.spec.ts needs the real seeded stack (playwright.full-002.config.ts).
  testIgnore: [/full-.*\.spec\.ts/, /screenshots\//, /a11y-students\.spec\.ts/],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: "off", locale: "vi-VN" },
  projects: [
    { name: "mobile-360", use: { ...devices["Pixel 5"], viewport: { width: 360, height: 780 } } },
    { name: "desktop-1280", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: `pnpm exec next start --port ${PORT} --hostname 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}/dang-nhap`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
