import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { loadState, ROOT } from "../full/stack";
import { login, nextStep, totp } from "../full/helpers";

// Founder review screenshots (T115 demo): real stack + synthetic seed. Run via playwright.screens.config.ts.
const OUT = join(ROOT, "docs/screenshots/001");
const DEMO_PASSWORD = "Demo giả lập 2026!";
let secrets: Record<string, string> = {};

const CACHE = join(ROOT, "apps/web/tests/full/.seed.json");
test.beforeAll(() => {
  if (existsSync(CACHE)) {
    secrets = JSON.parse(readFileSync(CACHE, "utf8")) as Record<string, string>;
    return;
  }
  const out = execFileSync("pnpm", ["--filter", "@sea/api", "db:seed:synthetic"], {
    cwd: ROOT,
    env: { ...process.env, ...loadState().env, SEED_JSON: "1" },
    stdio: "pipe",
  }).toString();
  const line = out.split("\n").find((l) => l.startsWith("SEED_RESULT "));
  const accounts = JSON.parse(line!.slice("SEED_RESULT ".length)) as { login: string; mfaSecret?: string }[];
  secrets = Object.fromEntries(accounts.filter((a) => a.mfaSecret).map((a) => [a.login, a.mfaSecret!]));
  writeFileSync(CACHE, JSON.stringify(secrets));
});

const shot = async (page: Page, name: string, project: string) => {
  mkdirSync(OUT, { recursive: true });
  // Pages poll (exports) or keep connections open, so "networkidle" may never come: wait for content instead.
  await page.getByRole("heading", { level: 1 }).first().waitFor();
  await page.waitForTimeout(500);
  // Phones: exactly what the screen shows (fixed bottom bar in place). Desktop: the whole page.
  await page.screenshot({
    path: join(OUT, `${project}-${name}.png`),
    fullPage: !project.startsWith("mobile"),
  });
};

async function signIn(page: Page, id: string) {
  await login(page, id, DEMO_PASSWORD);
  if (/xac-thuc/.test(page.url()) || (await page.getByLabel("Mã 6 số").count())) {
    const secret = secrets[id];
    if (secret) await page.getByLabel("Mã 6 số").fill(totp(secret));
  }
}

test("teacher, parent, role picker", async ({ page }, info) => {
  const pj = info.project.name;
  await page.goto("/dang-nhap");
  await shot(page, "01-dang-nhap", pj);
  await signIn(page, "co.lan");
  await expect(page.getByRole("heading", { level: 1, name: "Hôm nay" })).toBeVisible();
  await shot(page, "02-giao-vien-hom-nay", pj);
  await page.goto("/ca-nhan");
  await shot(page, "03-ca-nhan", pj);
  await page.context().clearCookies();
  await signIn(page, "phuhuynh.an");
  await expect(page.getByRole("heading", { level: 1, name: "Con của tôi" })).toBeVisible();
  await shot(page, "04-phu-huynh", pj);
  await page.context().clearCookies();
  await signIn(page, "chuyengia.hung@example.test");
  await expect(page.getByRole("heading", { level: 1, name: "Chọn vai trò làm việc" })).toBeVisible();
  await shot(page, "05-chon-vai-tro", pj);
});

test("owner management screens", async ({ page }, info) => {
  const pj = info.project.name;
  test.skip(!secrets["chu.anhduong@example.test"], "owner MFA secret not available (seed ran before)");
  await login(page, "chu.anhduong@example.test", DEMO_PASSWORD);
  await nextStep(); // a code is never accepted twice (replay protection), and the other viewport used the last one
  await page.getByLabel("Mã 6 số").fill(totp(secrets["chu.anhduong@example.test"]!));
  await page.getByRole("button", { name: "Xác nhận" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Tổng quan" })).toBeVisible({ timeout: 20_000 });
  await shot(page, "06-chu-tt-tong-quan", pj);
  for (const [path, name, heading] of [
    ["/chi-nhanh", "07-chi-nhanh", "Chi nhánh"],
    ["/nhan-su", "08-nhan-su", "Nhân sự"],
    ["/nhan-su/them", "09-them-nguoi", "Thêm người"],
    ["/cai-dat", "10-cai-dat", "Thông tin trung tâm"],
    ["/cai-dat/nhat-ky", "11-nhat-ky", "Nhật ký kiểm toán"],
    ["/cai-dat/xuat-du-lieu", "12-xuat-du-lieu", "Xuất dữ liệu"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await shot(page, name, pj);
  }
  await page.goto("/nhan-su");
  await page.getByRole("list", { name: "Danh sách nhân sự" }).getByRole("link").first().click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await shot(page, "13-ho-so-nhan-su", pj);
});

test("public recovery and platform admin", async ({ page }, info) => {
  const pj = info.project.name;
  await page.goto("/khoi-phuc");
  await shot(page, "14-khoi-phuc", pj);
  await page.goto("/kich-hoat");
  await shot(page, "15-kich-hoat-bang-ma", pj);
  test.skip(!secrets["quantri@example.test"], "platform admin MFA secret not available");
  await login(page, "quantri@example.test", DEMO_PASSWORD);
  await nextStep();
  await page.getByLabel("Mã 6 số").fill(totp(secrets["quantri@example.test"]!));
  await page.getByRole("button", { name: "Xác nhận" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Tổ chức" })).toBeVisible({ timeout: 20_000 });
  await shot(page, "16-qt-saas-to-chuc", pj);
});
