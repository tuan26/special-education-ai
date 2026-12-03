import { expect, test } from "@playwright/test";
import { bootstrapPlatformAdmin, completeMfaSetup, login, PASSWORD, uniq } from "../full/helpers";

// T068 (token storage) + T069 (sessions) — FULL STACK. Uses a platform admin account (created by the real CLI)
// because it needs no organization; the session mechanics are identical for every role.
async function account(page: import("@playwright/test").Page) {
  const email = `phien-${uniq()}@example.test`;
  await page.goto(bootstrapPlatformAdmin(email).replace(/^https?:\/\/[^/]+/, ""));
  await page.getByLabel("Mật khẩu mới").fill(PASSWORD);
  await page.getByLabel("Nhập lại mật khẩu").fill(PASSWORD);
  await page.getByRole("button", { name: "Lưu mật khẩu mới" }).click();
  await login(page, email);
  const secret = await completeMfaSetup(page);
  return { email, secret };
}

test("no token is readable by JavaScript or stored in web storage", async ({ page, context }) => {
  await account(page);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const visible = await page.evaluate(() =>
    document.cookie
      .split(";")
      .map((c) => c.split("=")[0]!.trim())
      .filter(Boolean),
  );
  expect(visible).toEqual(["__Host-csrf"]);
  const storage = await page.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    idb: (await indexedDB.databases()).length,
    caches: "caches" in window ? (await caches.keys()).length : 0,
  }));
  expect(storage).toEqual({ local: 0, session: 0, idb: 0, caches: 0 });
  const cookies = await context.cookies();
  for (const name of ["__Host-at", "__Secure-rt", "__Host-did"])
    expect(cookies.find((c) => c.name === name)?.httpOnly, name).toBe(true);
  expect(cookies.find((c) => c.name === "__Secure-rt")?.path).toBe("/api/v1/auth/refresh");
});

test("sessions page lists devices and signs out another device", async ({ page, browser }) => {
  const { email, secret } = await account(page);
  const other = await browser.newContext();
  const p2 = await other.newPage();
  await login(p2, email);
  await expect(p2).toHaveURL(/\/xac-thuc/);
  const { totp, nextStep } = await import("../full/helpers");
  await nextStep();
  await p2.getByLabel("Mã 6 số").fill(totp(secret));
  await p2.getByRole("button", { name: "Xác nhận" }).click();
  await expect(p2.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 20_000 });

  await page.goto("/ca-nhan");
  const sessions = page.getByRole("region", { name: "Phiên đăng nhập" });
  await expect(sessions.getByRole("listitem")).toHaveCount(2, { timeout: 15_000 });
  await sessions.getByRole("button", { name: "Đăng xuất tất cả thiết bị khác" }).click();
  const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await dialog
    .getByRole("button", { name: /Đăng xuất/ })
    .last()
    .click();
  await expect(sessions.getByRole("listitem")).toHaveCount(1, { timeout: 15_000 });

  await p2.reload();
  await expect(p2).toHaveURL(/\/dang-nhap/, { timeout: 20_000 });
  await other.close();
});
