import { expect, test } from "@playwright/test";
import {
  expectNoA11yViolations,
  expectNoHorizontalScroll,
  json,
  SESSION,
  stubApi,
  stubCsrf,
  stubSession,
  validationProblem,
} from "./support";

// Account activation (US1, D-11) with a stubbed API and synthetic data.
const TOKEN = "tok_" + "a".repeat(40);

test.beforeEach(async ({ page }) => {
  await stubCsrf(page);
});

test("new account from an e-mail link: name + password + privacy, then home", async ({ page }) => {
  let body: Record<string, unknown> | null = null;
  await stubApi(page, "POST", "/auth/activation/preview", (r) =>
    r.fulfill(
      json({
        valid: true,
        organizationName: "Trung tâm Hoa Mai (giả lập)",
        email: "co.lan@vi-du.invalid",
        roles: ["teacher"],
        existingAccount: false,
      }),
    ),
  );
  await stubApi(page, "POST", "/auth/activate", (r, req) => {
    body = req.postDataJSON();
    if ((body?.newPassword as string) === "matkhau1234")
      return r.fulfill(
        validationProblem([
          { path: "newPassword", message: "Mật khẩu này quá phổ biến, vui lòng chọn mật khẩu khác." },
        ]),
      );
    return r.fulfill(json({ mfaRequired: false, mfaSetupRequired: false }));
  });
  await stubSession(page, () => (body ? SESSION : null));

  await page.goto(`/kich-hoat?token=${TOKEN}`);
  await expect(page.getByRole("heading", { level: 1, name: "Kích hoạt tài khoản" })).toBeVisible();
  await expect(
    page.getByText("Trung tâm Hoa Mai (giả lập) mời bạn tham gia với vai trò: Giáo viên."),
  ).toBeVisible();
  await expect(page.getByText("co.lan@vi-du.invalid")).toBeVisible();
  await expect(page.getByText("Nội dung mẫu", { exact: true })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);

  await page.getByRole("button", { name: "Kích hoạt" }).click();
  await expect(page.getByText("Vui lòng nhập họ và tên.")).toBeVisible();
  await expect(page.getByText("Vui lòng đọc và đánh dấu đã đọc thông báo xử lý dữ liệu.")).toBeVisible();
  await expect(page.getByLabel("Họ và tên")).toBeFocused();
  await expectNoA11yViolations(page);

  await page.getByLabel("Họ và tên").fill("Cô Lan (giả lập)");
  await page.getByLabel("Mật khẩu mới").fill("matkhau1234");
  await expect(page.getByText("Độ dài đã đủ.")).toBeVisible();
  await page.getByLabel("Tôi đã đọc thông báo xử lý dữ liệu cá nhân").check();
  await page.getByRole("button", { name: "Kích hoạt" }).click();
  await expect(page.getByText("Mật khẩu này quá phổ biến")).toBeVisible();

  body = null;
  await page.getByLabel("Mật khẩu mới").fill("Một câu dễ nhớ của cô Lan");
  await page.getByRole("button", { name: "Kích hoạt" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Hôm nay" })).toBeVisible();
  expect(body).toEqual({
    token: TOKEN,
    displayName: "Cô Lan (giả lập)",
    newPassword: "Một câu dễ nhớ của cô Lan",
    acceptPrivacyNotice: true,
  });
});

test("existing account: only the current password is asked", async ({ page }) => {
  let body: Record<string, unknown> | null = null;
  await stubApi(page, "POST", "/auth/activation/preview", (r) =>
    r.fulfill(
      json({
        valid: true,
        organizationName: "Trung tâm Hoa Mai (giả lập)",
        email: "co.lan@vi-du.invalid",
        roles: ["specialist", "teacher"],
        existingAccount: true,
      }),
    ),
  );
  await stubApi(page, "POST", "/auth/activate", (r, req) => {
    body = req.postDataJSON();
    return r.fulfill(json({ mfaRequired: true, mfaSetupRequired: false }));
  });
  await page.goto(`/kich-hoat?token=${TOKEN}`);
  await expect(page.getByText("Bạn đã có tài khoản")).toBeVisible();
  await expect(page.getByText("vai trò: Chuyên gia, Giáo viên.")).toBeVisible();
  await expect(page.getByLabel("Họ và tên")).toHaveCount(0);
  await expect(page.getByLabel("Mật khẩu mới")).toHaveCount(0);
  await expectNoA11yViolations(page);

  await page.getByLabel("Mật khẩu hiện tại").fill("mật khẩu đang dùng");
  await page.getByLabel("Tôi đã đọc thông báo xử lý dữ liệu cá nhân").check();
  await page.getByRole("button", { name: "Nhận lời mời" }).click();
  await expect(page).toHaveURL(/\/xac-thuc$/);
  expect(body).toEqual({ token: TOKEN, password: "mật khẩu đang dùng", acceptPrivacyNotice: true });
});

test("username + activation code accepts lowercase and spaces; MFA setup comes next", async ({ page }) => {
  let body: Record<string, unknown> | null = null;
  await stubApi(page, "POST", "/auth/activate", (r, req) => {
    body = req.postDataJSON();
    return r.fulfill(json({ mfaRequired: false, mfaSetupRequired: true }));
  });
  await stubSession(page, () => ({
    ...SESSION,
    mfaPending: true,
    mfa: { enabled: false, verified: false, setupRequired: true, mandatory: false },
    activeOrg: null,
    activeRole: null,
    roles: [],
    scopes: [],
  }));
  await page.goto("/kich-hoat");
  await expect(page.getByText("Nhập tên đăng nhập và mã kích hoạt")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);

  await page.getByLabel("Tên đăng nhập").fill("lan.gv");
  await page.getByLabel("Mã kích hoạt").fill("k7qm");
  await page.getByLabel("Mật khẩu mới").fill("ngắn");
  await page.getByRole("button", { name: "Kích hoạt" }).click();
  await expect(page.getByText("Mã kích hoạt gồm 8 chữ và số")).toBeVisible();
  await expect(page.getByText("Mật khẩu cần từ 10 đến 128 ký tự.")).toBeVisible();
  await expect(page.getByLabel("Mã kích hoạt")).toBeFocused();
  await expectNoA11yViolations(page);

  await page.getByLabel("Mã kích hoạt").fill("k7qm 2xpa");
  await page.getByLabel("Mật khẩu mới").fill("Một câu dễ nhớ của cô Lan");
  await page.getByLabel("Tôi đã đọc thông báo xử lý dữ liệu cá nhân").check();
  await page.getByRole("button", { name: "Kích hoạt" }).click();
  await expect(page).toHaveURL(/\/thiet-lap-xac-thuc/);
  expect(body).toEqual({
    username: "lan.gv",
    activationCode: "K7QM-2XPA",
    newPassword: "Một câu dễ nhớ của cô Lan",
    acceptPrivacyNotice: true,
  });
});

test("wrong or expired code shows what to do next", async ({ page }) => {
  await stubApi(page, "POST", "/auth/activate", (r) =>
    r.fulfill(
      validationProblem([
        { path: "token", message: "Liên kết hoặc mã kích hoạt không hợp lệ hoặc đã hết hạn" },
      ]),
    ),
  );
  await page.goto("/kich-hoat");
  await page.getByLabel("Tên đăng nhập").fill("lan.gv");
  await page.getByLabel("Mã kích hoạt").fill("K7QM-2XPA");
  await page.getByLabel("Mật khẩu mới").fill("Một câu dễ nhớ của cô Lan");
  await page.getByLabel("Tôi đã đọc thông báo xử lý dữ liệu cá nhân").check();
  await page.getByRole("button", { name: "Kích hoạt" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("không hợp lệ hoặc đã hết hạn");
});

test("invalid link: clear message and a way back to login", async ({ page }) => {
  await stubApi(page, "POST", "/auth/activation/preview", (r) => r.fulfill(json({ valid: false })));
  await page.goto(`/kich-hoat?token=${TOKEN}`);
  await expect(page.getByText("Liên kết kích hoạt không dùng được")).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByRole("link", { name: "Đi tới trang đăng nhập" }).click();
  await expect(page).toHaveURL(/\/dang-nhap/);
});
