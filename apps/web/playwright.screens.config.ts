import { defineConfig, devices } from "@playwright/test";

/** Founder-review screenshots on the real stack with synthetic data (docs/screenshots/001). */
export default defineConfig({
  testDir: "tests/screens",
  workers: 1,
  retries: 0,
  timeout: 180_000,
  reporter: [["list"]],
  globalSetup: "./tests/screens/setup.ts",
  globalTeardown: "./tests/full/global-teardown.ts",
  use: { baseURL: "http://127.0.0.1:3300", trace: "off", locale: "vi-VN", timezoneId: "Asia/Ho_Chi_Minh" },
  projects: [
    {
      name: "mobile-360",
      use: { ...devices["Pixel 5"], viewport: { width: 360, height: 780 }, deviceScaleFactor: 2 },
    },
    {
      name: "desktop-1280",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
    },
  ],
  webServer: {
    command: "pnpm exec next start --port 3300 --hostname 127.0.0.1",
    url: "http://127.0.0.1:3300/dang-nhap",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
