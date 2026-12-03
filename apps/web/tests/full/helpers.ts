import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { loadState, ROOT } from "./stack";

/** Helpers for full-stack E2E: real e-mails from Mailpit, TOTP codes from the shown setup key, CLI bootstrap. */
export const PASSWORD = "Mật khẩu E2E giả lập 2026";

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32(s: string): Buffer {
  let bits = 0,
    value = 0;
  const out: number[] = [];
  for (const c of s.replace(/\s/g, "").toUpperCase()) {
    value = (value << 5) | B32.indexOf(c);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}
export function totp(secret: string, offsetSteps = 0): string {
  const counter = Math.floor(Date.now() / 30_000) + offsetSteps;
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", base32(secret)).update(msg).digest();
  const o = h[h.length - 1]! & 0x0f;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
/** Waits until a new 30-second step starts, so a fresh code is never a replay of the previous one. */
export async function nextStep() {
  const ms = 30_000 - (Date.now() % 30_000) + 300;
  await new Promise((r) => setTimeout(r, ms));
}

export async function latestMail(to: string, timeoutMs = 20_000): Promise<{ subject: string; text: string }> {
  const { mailpit } = loadState();
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const list = (await (
      await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)
    ).json()) as { messages: { ID: string; Subject: string }[] };
    if (list.messages?.length) {
      const m = (await (await fetch(`${mailpit}/api/v1/message/${list.messages[0]!.ID}`)).json()) as {
        Subject: string;
        Text: string;
      };
      return { subject: m.Subject, text: m.Text };
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`no e-mail for ${to}`);
}
export const linkFrom = (text: string) => text.match(/https?:\/\/\S+token=[A-Za-z0-9_-]+/)![0];

/** Runs the real one-time platform-admin bootstrap CLI and returns its single-use link. */
export function bootstrapPlatformAdmin(email: string): string {
  const out = execFileSync(
    "pnpm",
    [
      "--filter",
      "@sea/api",
      "platform:add-admin",
      "--",
      "--email",
      email,
      "--name",
      "Quản trị viên E2E (giả lập)",
    ],
    { cwd: ROOT, env: { ...process.env, ...loadState().env }, stdio: "pipe" },
  ).toString();
  return out.match(/https?:\/\/\S+token=[A-Za-z0-9_-]+/)![0];
}

/** Completes the MFA setup wizard and returns the secret shown on screen. */
export async function completeMfaSetup(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Tôi đã có ứng dụng, tiếp tục" }).click();
  const secret = (await page.getByTestId("mfa-secret").textContent())!.trim();
  await page.getByRole("button", { name: "Tôi đã quét xong" }).click();
  await page.getByLabel("Mã 6 số").fill(totp(secret));
  await page.getByRole("button", { name: "Kiểm tra mã" }).click();
  await expect(page.getByRole("list", { name: "Mã khôi phục" }).getByRole("listitem")).toHaveCount(10);
  await page.getByLabel("Tôi đã lưu các mã này ở nơi an toàn").check();
  await page.getByRole("button", { name: "Hoàn tất" }).click();
  return secret;
}

export async function login(page: Page, identifier: string, password = PASSWORD) {
  await page.goto("/dang-nhap");
  await page.getByLabel("Email hoặc tên đăng nhập").fill(identifier);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
}

export const uniq = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;

/**
 * Full US1 onboarding through the real UI (platform admin → organization → owner activation + MFA).
 * Returns the owner's page (signed in, on "Tổng quan") and credentials.
 */
export async function onboardOrganization(
  browser: import("@playwright/test").Browser,
  viewport: { width: number; height: number },
) {
  const id = uniq();
  const adminEmail = `qt-${id}@example.test`;
  const ownerEmail = `chu-${id}@example.test`;
  const orgName = `Trung tâm E2E ${id} (giả lập)`;
  const adminCtx = await browser.newContext({ viewport });
  const p = await adminCtx.newPage();
  await p.goto(bootstrapPlatformAdmin(adminEmail).replace(/^https?:\/\/[^/]+/, ""));
  await p.getByLabel("Mật khẩu mới").fill(PASSWORD);
  await p.getByLabel("Nhập lại mật khẩu").fill(PASSWORD);
  await p.getByRole("button", { name: "Lưu mật khẩu mới" }).click();
  await login(p, adminEmail);
  await completeMfaSetup(p);
  await p.getByRole("button", { name: "Tạo tổ chức" }).first().click();
  await p.getByLabel("Tên tổ chức").fill(orgName);
  await p.getByLabel("Email chủ trung tâm").fill(ownerEmail);
  await p.getByRole("button", { name: "Tạo và gửi lời mời" }).click();
  await expect(p.getByText(`Đã gửi lời mời tới ${ownerEmail}.`)).toBeVisible();
  await adminCtx.close();
  const invite = await latestMail(ownerEmail);
  const ownerCtx = await browser.newContext({ viewport });
  const owner = await ownerCtx.newPage();
  await owner.goto(linkFrom(invite.text).replace(/^https?:\/\/[^/]+/, ""));
  await owner.getByLabel("Họ và tên").fill("Chủ trung tâm E2E (giả lập)");
  await owner.getByLabel("Mật khẩu mới").fill(PASSWORD);
  const confirm = owner.getByLabel("Nhập lại mật khẩu");
  if (await confirm.count()) await confirm.fill(PASSWORD);
  await owner.getByLabel("Tôi đã đọc thông báo xử lý dữ liệu cá nhân").check();
  await owner.getByRole("button", { name: "Kích hoạt" }).click();
  const ownerSecret = await completeMfaSetup(owner);
  await expect(owner.getByRole("heading", { level: 1, name: "Tổng quan" })).toBeVisible({ timeout: 20_000 });
  return { owner, ownerCtx, ownerEmail, ownerSecret, orgName };
}

/** Opens a navigation link whether it lives in the desktop sidebar or the mobile bottom bar. */
export async function navigate(page: Page, name: string, path: string) {
  const link = page
    .getByRole("navigation", { name: "Điều hướng chính" })
    .locator("visible=true")
    .getByRole("link", { name });
  if (await link.count()) await link.first().click();
  else await page.goto(path);
}
