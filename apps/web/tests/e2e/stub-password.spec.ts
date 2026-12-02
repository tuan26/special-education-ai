import { expect, test } from "@playwright/test";
import {
  expectNoA11yViolations,
  expectNoHorizontalScroll,
  problem,
  stubApi,
  stubCsrf,
  validationProblem,
} from "./support";

// Forgot / reset password (FR-018) with a stubbed API.
const TOKEN = "rst_" + "b".repeat(40);

test.beforeEach(async ({ page }) => {
  await stubCsrf(page);
});

test("login page links to forgot password and activation", async ({ page }) => {
  await page.goto("/dang-nhap");
  await page.getByRole("link", { name: "Quên mật khẩu?" }).click();
  await expect(page).toHaveURL(/\/quen-mat-khau/);
  await page.goto("/dang-nhap");
  await page.getByRole("link", { name: "Tôi có mã kích hoạt" }).click();
  await expect(page).toHaveURL(/\/kich-hoat$/);
});

test("forgot password: validation then the same neutral answer", async ({ page }) => {
  let body: unknown = null;
  await stubApi(page, "POST", "/auth/password/forgot", (r, req) => {
    body = req.postDataJSON();
    return r.fulfill({ status: 202, contentType: "application/json", body: '{"accepted":true}' });
  });
  await page.goto("/quen-mat-khau");
  await expect(page.getByRole("heading", { level: 1, name: "Quên mật khẩu" })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);
  await page.getByLabel("Email").fill("lan@");
  await page.getByRole("button", { name: "Gửi liên kết" }).click();
  await expect(page.getByText("Email chưa đúng định dạng")).toBeVisible();
  await page.getByLabel("Email").fill("co.lan@vi-du.invalid");
  await page.getByRole("button", { name: "Gửi liên kết" }).click();
  await expect(page.getByText("Nếu email này đã đăng ký")).toBeVisible();
  expect(body).toEqual({ email: "co.lan@vi-du.invalid" });
  await expectNoA11yViolations(page);
});

test("forgot password: too many requests explains how long to wait", async ({ page }) => {
  await stubApi(page, "POST", "/auth/password/forgot", (r) => r.fulfill(problem(429, "rate_limited")));
  await page.goto("/quen-mat-khau");
  await page.getByLabel("Email").fill("co.lan@vi-du.invalid");
  await page.getByRole("button", { name: "Gửi liên kết" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("thử quá nhiều lần");
});

test("reset password: mismatch, then success goes to login with a message", async ({ page }) => {
  let body: unknown = null;
  await stubApi(page, "POST", "/auth/password/reset", (r, req) => {
    body = req.postDataJSON();
    return r.fulfill({ status: 204 });
  });
  await page.goto(`/dat-lai-mat-khau?token=${TOKEN}`);
  await expect(page.getByRole("heading", { level: 1, name: "Đặt lại mật khẩu" })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);
  await page.getByLabel("Mật khẩu mới").fill("Một câu dễ nhớ của cô Lan");
  await page.getByLabel("Nhập lại mật khẩu").fill("Một câu khác");
  await page.getByRole("button", { name: "Lưu mật khẩu mới" }).click();
  await expect(page.getByText("Hai mật khẩu chưa khớp nhau.")).toBeVisible();
  await expect(page.getByLabel("Nhập lại mật khẩu")).toBeFocused();
  await expectNoA11yViolations(page);
  await page.getByLabel("Nhập lại mật khẩu").fill("Một câu dễ nhớ của cô Lan");
  await page.getByRole("button", { name: "Lưu mật khẩu mới" }).click();
  await expect(page).toHaveURL(/\/dang-nhap\?dat-lai=1/);
  await expect(page.getByText("Đã đặt lại mật khẩu. Hãy đăng nhập bằng mật khẩu mới.")).toBeVisible();
  expect(body).toEqual({ token: TOKEN, newPassword: "Một câu dễ nhớ của cô Lan" });
});

test("reset password: expired link offers a new request", async ({ page }) => {
  await stubApi(page, "POST", "/auth/password/reset", (r) =>
    r.fulfill(validationProblem([{ path: "token", message: "Liên kết không hợp lệ hoặc đã hết hạn" }])),
  );
  await page.goto(`/dat-lai-mat-khau?token=${TOKEN}`);
  await page.getByLabel("Mật khẩu mới").fill("Một câu dễ nhớ của cô Lan");
  await page.getByLabel("Nhập lại mật khẩu").fill("Một câu dễ nhớ của cô Lan");
  await page.getByRole("button", { name: "Lưu mật khẩu mới" }).click();
  await expect(page.getByText("Liên kết đặt lại không dùng được")).toBeVisible();
  await expect(page.getByRole("link", { name: "Gửi yêu cầu mới" })).toBeVisible();
  await expectNoA11yViolations(page);
});

test("reset password without a token explains the link is not usable", async ({ page }) => {
  await page.goto("/dat-lai-mat-khau");
  await expect(page.getByText("Liên kết đặt lại không dùng được")).toBeVisible();
});
