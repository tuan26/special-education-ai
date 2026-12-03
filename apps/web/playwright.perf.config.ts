import { defineConfig } from "@playwright/test";

/** Performance budget (SC-007): run after `next build`. */
export default defineConfig({
  testDir: "tests/perf",
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:3400", trace: "off", locale: "vi-VN" },
  webServer: {
    command: "pnpm exec next start --port 3400 --hostname 127.0.0.1",
    url: "http://127.0.0.1:3400/dang-nhap",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
