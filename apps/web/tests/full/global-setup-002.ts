import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { completeMfaSetup } from "./helpers";
import { ROOT, startStack, WEB_PORT } from "./stack";
import { psql, SEED_ORG, SEED_PASSWORD, SEED_USERS, stateFile, type SeedUser } from "./seed-002";
import { seedPerfChildren } from "./perf-seed-002";

/**
 * Feature 002 full-stack setup: the 001 stack (real PostgreSQL, API, worker, Mailpit) + `pnpm db:seed:synthetic`
 * (synthetic "Trung tâm Sao Mai (giả lập)", 7 branches, 141 children) and one signed-in storage state per seeded
 * role. `SEED_1400=1` tops every branch up to 200 synthetic children (1,400 in all) for the SC-012 measurement.
 * The fake malware scanner is used (APP_ENV=test only; production refuses it).
 */
export default async function globalSetup() {
  process.env.MALWARE_SCANNER = "fake";
  const state = await startStack();
  execFileSync("pnpm", ["--filter", "@sea/api", "db:seed:synthetic"], {
    cwd: ROOT,
    env: { ...process.env, ...state.env },
    stdio: "pipe",
  });
  // GAP FOUND (reported): the "students" module is never registered in the module catalog nor enabled by the
  // seed, so the "Học sinh" navigation entry is hidden for every role. Enabled here for the synthetic org only.
  psql(`INSERT INTO module_settings (organization_id, module_key, enabled)
        SELECT id, 'students', true FROM organizations WHERE name = '${SEED_ORG}' AND is_synthetic
        ON CONFLICT DO NOTHING`);
  if (process.env.SEED_1400 === "1") seedPerfChildren(state.env);
  const browser = await chromium.launch();
  try {
    for (const user of Object.keys(SEED_USERS) as SeedUser[]) await signIn(browser, user);
  } finally {
    await browser.close();
  }
}

async function signIn(browser: import("@playwright/test").Browser, user: SeedUser) {
  const ctx = await browser.newContext({ baseURL: `http://127.0.0.1:${WEB_PORT}`, locale: "vi-VN" });
  const page = await ctx.newPage();
  await page.goto("/dang-nhap");
  await page.getByLabel("Email hoặc tên đăng nhập").fill(SEED_USERS[user]);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(SEED_PASSWORD);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  // Owner and branch managers must enrol MFA on first sign-in (FR-016); others land on the home page.
  await page.waitForURL((u) => !u.pathname.startsWith("/dang-nhap"), { timeout: 30_000 });
  if (page.url().includes("/thiet-lap-xac-thuc")) {
    const secret = await completeMfaSetup(page);
    writeFileSync(join(stateFile(user) + ".mfa"), secret);
  }
  await page.waitForURL((u) => !/\/(dang-nhap|thiet-lap-xac-thuc|xac-thuc)/.test(u.pathname), {
    timeout: 30_000,
  });
  await page.getByRole("heading", { level: 1 }).first().waitFor({ timeout: 30_000 });
  await ctx.storageState({ path: stateFile(user) });
  await ctx.close();
}
