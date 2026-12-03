import { expect, test, type Page } from "@playwright/test";

// SC-007 / T112: login page and role home load in < 3 s on a mid-range Android profile (360×780, 4× CPU slowdown,
// "Fast 4G": ~9 Mbps down, 1.5 Mbps up, 150 ms RTT). API responses are stubbed with synthetic data so the number
// measures the web app, not the database. Production build (next start).
const SESSION = {
  user: {
    id: "00000000-0000-7000-8000-000000000001",
    displayName: "Cô Lan (giả lập)",
    email: null,
    username: "co.lan",
  },
  mfa: { enabled: false, verified: false, setupRequired: false, mandatory: false },
  mfaPending: false,
  isPlatformAdmin: false,
  platformContext: false,
  activeOrg: { id: "00000000-0000-7000-8000-0000000000aa", name: "Trung tâm Ánh Dương (giả lập)" },
  activeRole: "teacher",
  roles: [
    {
      orgId: "00000000-0000-7000-8000-0000000000aa",
      orgName: "Trung tâm Ánh Dương (giả lập)",
      role: "teacher",
      branchId: "00000000-0000-7000-8000-0000000000bb",
      branchName: "Cơ sở Quận 1",
    },
  ],
  scopes: [{ kind: "branch", branchId: "00000000-0000-7000-8000-0000000000bb", branchName: "Cơ sở Quận 1" }],
  permissions: ["org.read", "branch.read"],
  enabledModules: [],
  rememberDevice: false,
  recovery: { missing: [], accountCodesRemaining: 5, accountCodesLow: false },
};

async function throttle(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: (9 * 1024 * 1024) / 8,
    uploadThroughput: (1.5 * 1024 * 1024) / 8,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
}

async function measure(page: Page, url: string, ready: () => Promise<void>) {
  const start = Date.now();
  await page.goto(url);
  await ready();
  return Date.now() - start;
}

test.use({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true });

test("login page < 3 s (cold) on mid-range Android + 4G", async ({ page }) => {
  await page.route("**/api/v1/auth/csrf", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: '{"csrfToken":"x"}' }),
  );
  await throttle(page);
  const ms = await measure(page, "/dang-nhap", () =>
    expect(page.getByRole("button", { name: "Đăng nhập" })).toBeVisible(),
  );
  test.info().annotations.push({ type: "perf", description: `/dang-nhap: ${ms} ms` });
  expect(ms).toBeLessThan(3000);
});

test("teacher home < 3 s (cold) on mid-range Android + 4G", async ({ page }) => {
  await page.route("**/api/v1/**", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
  );
  // Registered last so it takes precedence over the catch-all.
  await page.route("**/api/v1/session", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(SESSION) }),
  );
  await throttle(page);
  const ms = await measure(page, "/", () => expect(page.getByRole("heading", { level: 1 })).toBeVisible());
  test.info().annotations.push({ type: "perf", description: `/ (giáo viên): ${ms} ms` });
  expect(ms).toBeLessThan(3000);
});
