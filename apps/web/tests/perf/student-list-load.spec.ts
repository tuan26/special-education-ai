import { expect, test, type Page } from "@playwright/test";
import { appendFileSync } from "node:fs";
import { pickChildren, psql, stateFile, type SeedUser } from "../full/seed-002";

// T159 / SC-012: the child list (≤ 200 children per branch) and the child card are usable in ≤ 3 s on a mid-range
// Android phone on 4G. REAL stack (playwright.full-002.config.ts) seeded with SEED_1400=1: 7 branches × 200 synthetic
// children = 1,400. Profile: 360×780, 4× CPU slowdown, "Fast 4G" (~9 Mbps down, 1.5 Mbps up, 150 ms RTT) — same as
// home-load.spec.ts (SC-007). Each page is measured cold (new context, empty cache) 3 times; the median is reported.
// "Usable" = the list heading with its count / the safety-notes region of the card is visible.
test.skip(({ viewport }) => (viewport?.width ?? 0) > 400, "measured on the phone profile only");
test.describe.configure({ mode: "serial" });

const RUNS = 3;
const BUDGET_MS = 3000;
const OUT = process.env.PERF_OUT;

async function throttle(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: (9 * 1024 * 1024) / 8,
    uploadThroughput: (1.5 * 1024 * 1024) / 8,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
}

async function measure(
  browser: import("@playwright/test").Browser,
  user: SeedUser,
  name: string,
  url: string,
  ready: (page: Page) => Promise<void>,
) {
  const times: number[] = [];
  let apiBytes = 0;
  for (let i = 0; i < RUNS; i++) {
    const ctx = await browser.newContext({
      storageState: stateFile(user),
      viewport: { width: 360, height: 780 },
      deviceScaleFactor: 2.625,
      isMobile: true,
      hasTouch: true,
      locale: "vi-VN",
    });
    const page = await ctx.newPage();
    // Warm the session (refresh the access token) outside the measured window, like a phone already signed in.
    await page.request.get("/api/v1/session");
    await throttle(page);
    let bytes = 0;
    page.on("response", async (r) => {
      if (r.url().includes("/api/v1/students") || r.url().includes("/api/v1/me/students"))
        bytes +=
          Number((await r.headerValue("content-length")) ?? 0) ||
          (await r.body().catch(() => Buffer.alloc(0))).length;
    });
    const start = Date.now();
    await page.goto(url);
    await ready(page);
    times.push(Date.now() - start);
    apiBytes = bytes;
    await ctx.close();
  }
  const sorted = [...times].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)]!;
  const line = `${name}: median ${median} ms (runs ${times.join(", ")} ms; student API payload ≈ ${Math.round(apiBytes / 1024)} KB)`;
  test.info().annotations.push({ type: "perf", description: line });
  if (OUT)
    appendFileSync(
      OUT,
      `${JSON.stringify({ name, median, runs: times, apiKB: Math.round(apiBytes / 1024) })}\n`,
    );
  expect.soft(median, line).toBeLessThan(BUDGET_MS);
}

test("seed has 1,400 synthetic children (200 per branch)", () => {
  const rows = psql(`SELECT b.name, count(*) FROM students s JOIN branches b ON b.id = s.current_branch_id
    JOIN organizations o ON o.id = s.organization_id WHERE o.name = 'Trung tâm Sao Mai (giả lập)' GROUP BY b.name`);
  expect(rows).toHaveLength(7);
  for (const r of rows) expect(Number(r.split("|")[1]), r).toBe(200);
});

const listReady = (page: Page) =>
  expect(page.getByRole("heading", { name: /^\d+ trẻ$/ })).toBeVisible({ timeout: 30_000 });
const cardReady = (page: Page) =>
  expect(page.getByRole("region", { name: /Lưu ý an toàn/ }).first()).toBeVisible({ timeout: 30_000 });

test("branch manager: list of 200 children", async ({ browser }) => {
  await measure(browser, "manager", "Danh sách — quản lý chi nhánh (200 trẻ)", "/hoc-sinh", listReady);
});
test("owner: list across 1,400 children", async ({ browser }) => {
  await measure(browser, "owner", "Danh sách — chủ trung tâm (1.400 trẻ, trang đầu)", "/hoc-sinh", listReady);
});
test("teacher: my children", async ({ browser }) => {
  await measure(browser, "teacher", "Học sinh của tôi — giáo viên", "/hoc-sinh", listReady);
});
test("teacher: child card", async ({ browser }) => {
  const { teacherChild } = pickChildren();
  await measure(browser, "teacher", "Thẻ trẻ — giáo viên", `/hoc-sinh/${teacherChild}`, cardReady);
});
test("specialist: child overview", async ({ browser }) => {
  const { specialistChild } = pickChildren();
  await measure(
    browser,
    "specialist",
    "Tổng quan trẻ — chuyên gia",
    `/hoc-sinh/${specialistChild}`,
    cardReady,
  );
});
