import { expect, test } from "@playwright/test";
import { expectNoA11yViolations } from "./support";
import {
  bootstrapPlatformAdmin,
  completeMfaSetup,
  latestMail,
  linkFrom,
  login,
  nextStep,
  PASSWORD,
  totp,
  uniq,
} from "../full/helpers";

// T039 / TC-01 — FULL STACK (real UI, API, worker, PostgreSQL, Mailpit): platform admin bootstrap → create
// organization → owner invitation e-mail → activation → mandatory MFA → owner lands on "Tổng quan".
test("US1: platform admin onboards an organization and its owner reaches the overview", async ({
  page,
  browser,
}) => {
  const id = uniq();
  const adminEmail = `qtsaas-${id}@example.test`;
  const ownerEmail = `chutt-${id}@example.test`;

  // 1) One-time CLI bootstrap prints a single-use link: set the password through the real reset page.
  const link = bootstrapPlatformAdmin(adminEmail);
  await page.goto(link.replace(/^https?:\/\/[^/]+/, ""));
  await page.getByLabel("Mật khẩu mới").fill(PASSWORD);
  await page.getByLabel("Nhập lại mật khẩu").fill(PASSWORD);
  await page.getByRole("button", { name: "Lưu mật khẩu mới" }).click();
  await expect(page).toHaveURL(/\/dang-nhap/);

  // 2) Platform admin must enrol MFA, then lands in the platform area.
  await login(page, adminEmail);
  await expect(page).toHaveURL(/\/thiet-lap-xac-thuc/);
  await expectNoA11yViolations(page);
  await completeMfaSetup(page);
  await expect(page.getByRole("heading", { level: 1, name: "Tổ chức" })).toBeVisible({ timeout: 20_000 });

  // 3) Create the organization → the worker sends the invitation through SMTP (Mailpit).
  await page.getByRole("button", { name: "Tạo tổ chức" }).first().click();
  await page.getByLabel("Tên tổ chức").fill(`Trung tâm E2E ${id} (giả lập)`);
  await page.getByLabel("Email chủ trung tâm").fill(ownerEmail);
  await page.getByRole("button", { name: "Tạo và gửi lời mời" }).click();
  await expect(page.getByText(`Đã gửi lời mời tới ${ownerEmail}.`)).toBeVisible();
  const invite = await latestMail(ownerEmail);
  expect(invite.subject).toContain("Lời mời tham gia");
  expect(invite.text).toContain("Chủ trung tâm");

  // 4) Owner activates in a separate browser (no shared cookies) and must set up MFA.
  const ctx = await browser.newContext();
  const owner = await ctx.newPage();
  await owner.goto(linkFrom(invite.text).replace(/^https?:\/\/[^/]+/, ""));
  await expect(owner.getByRole("heading", { level: 1, name: "Kích hoạt tài khoản" })).toBeVisible();
  await owner.getByLabel("Họ và tên").fill("Chủ trung tâm E2E (giả lập)");
  await owner.getByLabel("Mật khẩu mới").fill(PASSWORD);
  const confirm = owner.getByLabel("Nhập lại mật khẩu");
  if (await confirm.count()) await confirm.fill(PASSWORD);
  await owner.getByLabel("Tôi đã đọc thông báo xử lý dữ liệu cá nhân").check();
  await owner.getByRole("button", { name: "Kích hoạt" }).click();
  await expect(owner).toHaveURL(/\/thiet-lap-xac-thuc/);
  const ownerSecret = await completeMfaSetup(owner);
  await expect(owner.getByRole("heading", { level: 1, name: "Tổng quan" })).toBeVisible({ timeout: 20_000 });
  await expectNoA11yViolations(owner);

  // 5) The invitation link is single-use.
  const again = await browser.newContext();
  const p2 = await again.newPage();
  await p2.goto(linkFrom(invite.text).replace(/^https?:\/\/[^/]+/, ""));
  await expect(p2.getByRole("main")).toContainText(/không hợp lệ|hết hạn/i);

  // 6) Next sign-in requires the second factor.
  await nextStep();
  const third = await browser.newContext();
  const p3 = await third.newPage();
  await login(p3, ownerEmail);
  await expect(p3).toHaveURL(/\/xac-thuc/);
  await p3.getByLabel("Mã 6 số").fill(totp(ownerSecret));
  await p3.getByRole("button", { name: "Xác nhận" }).click();
  await expect(p3.getByRole("heading", { level: 1, name: "Tổng quan" })).toBeVisible({ timeout: 20_000 });
  await Promise.all([ctx.close(), again.close(), third.close()]);
});
