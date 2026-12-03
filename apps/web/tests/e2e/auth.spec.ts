import { expect, test } from "@playwright/test";
import { expectNoA11yViolations, problem, SESSION } from "./support";

// Login page and authenticated shell (US1 UI, FR-036, U10 states). API stubbed with synthetic data.
test.beforeEach(async ({ page }) => {
  await page.route("**/api/v1/auth/csrf", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: '{"csrfToken":"x"}' }),
  );
});

test("login page is Vietnamese, accessible and has no horizontal scroll", async ({ page }) => {
  await page.goto("/dang-nhap");
  await expect(page.getByRole("heading", { level: 1, name: "Đăng nhập" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  await expect(page.getByLabel("Email hoặc tên đăng nhập")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
  await expectNoA11yViolations(page);
});

test("validation and generic error on wrong credentials", async ({ page }) => {
  await page.route("**/api/v1/auth/login", (r) => r.fulfill(problem(401, "unauthenticated")));
  await page.goto("/dang-nhap");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByText("Vui lòng nhập email hoặc tên đăng nhập.")).toBeVisible();
  await page.getByLabel("Email hoặc tên đăng nhập").fill("lan.nguyen");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("sai mật khẩu");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Tên đăng nhập hoặc mật khẩu chưa đúng",
  );
  await expect(page.getByLabel("Mật khẩu", { exact: true })).toHaveValue("");
  await expectNoA11yViolations(page);
});

test("rate-limited login explains how long to wait", async ({ page }) => {
  await page.route("**/api/v1/auth/login", (r) => r.fulfill(problem(429, "rate_limited")));
  await page.goto("/dang-nhap");
  await page.getByLabel("Email hoặc tên đăng nhập").fill("lan.nguyen");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("một mật khẩu bất kỳ");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("thử quá nhiều lần");
});

test("successful login shows the teacher home with role menu", async ({ page }) => {
  let loggedIn = false;
  await page.route("**/api/v1/auth/login", (r) => {
    loggedIn = true;
    return r.fulfill({
      status: 200,
      contentType: "application/json",
      body: '{"mfaRequired":false,"mfaSetupRequired":false}',
    });
  });
  await page.route("**/api/v1/session", (r) =>
    loggedIn
      ? r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(SESSION) })
      : r.fulfill(problem(401, "unauthenticated")),
  );
  await page.goto("/dang-nhap");
  await page.getByLabel("Email hoặc tên đăng nhập").fill("lan.nguyen");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("Mật khẩu thử nghiệm 2026");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Hôm nay" })).toBeVisible();
  await expect(page.getByText("Hôm nay chưa có buổi học nào")).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Điều hướng chính" }).locator("visible=true");
  await expect(nav.getByRole("link", { name: "Cá nhân" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Học sinh" })).toHaveCount(0);
  await expectNoA11yViolations(page);
});

test("unauthenticated visit to home redirects to login", async ({ page }) => {
  await page.route("**/api/v1/session", (r) => r.fulfill(problem(401, "unauthenticated")));
  await page.goto("/");
  await expect(page).toHaveURL(/\/dang-nhap/);
});

test("session load error shows a retry state", async ({ page }) => {
  await page.route("**/api/v1/session", (r) => r.fulfill(problem(500, "internal_error")));
  await page.goto("/");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Chưa tải được thông tin tài khoản");
  await expect(page.getByRole("button", { name: "Thử lại" })).toBeVisible();
});

test("owner without MFA is sent to MFA setup, not organization data", async ({ page }) => {
  await page.route("**/api/v1/session", (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ...SESSION,
        mfaPending: true,
        mfa: { enabled: false, verified: false, setupRequired: true, mandatory: true },
        activeOrg: null,
        activeRole: null,
        roles: [],
        scopes: [],
      }),
    }),
  );
  await page.goto("/");
  await expect(page).toHaveURL(/\/thiet-lap-xac-thuc/);
  await expect(page.getByText("Vai trò của bạn bắt buộc bật xác thực hai lớp")).toBeVisible();
});

test("logout asks for confirmation then returns to login", async ({ page }) => {
  await page.route("**/api/v1/session", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(SESSION) }),
  );
  await page.route("**/api/v1/auth/logout", (r) => r.fulfill({ status: 204 }));
  await page.goto("/ca-nhan");
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByRole("alertdialog").getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page).toHaveURL(/\/dang-nhap\?da-dang-xuat=1/);
  await expect(page.getByText("Bạn đã đăng xuất.")).toBeVisible();
});

test("security headers: nonce CSP, no framing, no third-party fonts", async ({ page }) => {
  const external: string[] = [];
  page.on("request", (req) => {
    if (!req.url().startsWith("http://127.0.0.1")) external.push(req.url());
  });
  const res = await page.goto("/dang-nhap");
  const csp = res!.headers()["content-security-policy"] ?? "";
  expect(csp).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
  expect(csp).toContain("frame-ancestors 'none'");
  expect(res!.headers()["x-frame-options"]).toBe("DENY");
  expect(external).toEqual([]);
});
