import { expect, test } from "@playwright/test";
import {
  expectNoA11yViolations,
  expectNoHorizontalScroll,
  json,
  problem,
  SESSION,
  stubApi,
  stubCsrf,
  stubSession,
  validationProblem,
} from "./support";

// MFA setup wizard and verification (FR-013a) with a stubbed API.
const PENDING_SETUP = {
  ...SESSION,
  user: { ...SESSION.user, displayName: "Chủ trung tâm (giả lập)" },
  mfaPending: true,
  mfa: { enabled: false, verified: false, setupRequired: true, mandatory: false },
  activeOrg: null,
  activeRole: null,
  roles: [],
  scopes: [],
};
const PENDING_VERIFY = {
  ...PENDING_SETUP,
  mfa: { enabled: true, verified: false, setupRequired: false, mandatory: false },
};
const CODES = Array.from({ length: 10 }, (_, i) => `K7Q${i}-2XP${i}`);

test.beforeEach(async ({ page }) => {
  await stubCsrf(page);
});

test("setup wizard: QR + manual key, wrong code, recovery codes must be confirmed", async ({ page }) => {
  let done = false;
  await stubSession(page, () => (done ? SESSION : PENDING_SETUP));
  await stubApi(page, "POST", "/auth/mfa/setup", (r) =>
    r.fulfill(
      json({
        factorId: "00000000-0000-7000-8000-0000000000f1",
        otpauthUri: "otpauth://totp/GDDB:demo?secret=JBSWY3DPEHPK3PXP&issuer=GDDB",
        secretDisplay: "JBSW Y3DP EHPK 3PXP",
      }),
    ),
  );
  await stubApi(page, "POST", "/auth/mfa/setup/confirm", (r, req) => {
    const { code } = req.postDataJSON() as { code: string };
    if (code !== "123456") return r.fulfill(validationProblem([{ path: "code", message: "Mã chưa đúng" }]));
    done = true;
    return r.fulfill(json({ recoveryCodes: CODES }));
  });

  // The gate sends an MFA-pending session here from any page.
  await page.goto("/");
  await expect(page).toHaveURL(/\/thiet-lap-xac-thuc/);
  await expect(page.getByText("Bước 1/4")).toBeVisible();
  await expect(page.getByText("Vai trò của bạn bắt buộc bật xác thực hai lớp")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);

  await page.getByRole("button", { name: "Tôi đã có ứng dụng, tiếp tục" }).click();
  await expect(page.getByText("Bước 2/4")).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Mã QR để thêm tài khoản vào ứng dụng xác thực" }),
  ).toBeVisible();
  await expect(page.getByTestId("mfa-secret")).toHaveText("JBSW Y3DP EHPK 3PXP");
  await expect(page.getByRole("heading", { name: "Quét mã QR" })).toBeFocused();
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);

  await page.getByRole("button", { name: "Tôi đã quét xong" }).click();
  const code = page.getByLabel("Mã 6 số");
  await expect(code).toHaveAttribute("inputmode", "numeric");
  await expect(code).toHaveAttribute("autocomplete", "one-time-code");
  await code.fill("654 321");
  await expect(code).toHaveValue("654321");
  await page.getByRole("button", { name: "Kiểm tra mã" }).click();
  await expect(page.getByText("Mã chưa đúng hoặc đã hết hạn. Vui lòng nhập mã mới.")).toBeVisible();
  await expect(code).toBeFocused();
  await expectNoA11yViolations(page);

  await code.fill("123456");
  await page.getByRole("button", { name: "Kiểm tra mã" }).click();
  await expect(page.getByText("Bước 4/4")).toBeVisible();
  const list = page.getByRole("list", { name: "Mã khôi phục" });
  await expect(list.getByRole("listitem")).toHaveCount(10);
  await expect(list).toContainText("K7Q0-2XP0");
  await expect(page.getByRole("button", { name: "Chép tất cả mã" })).toBeVisible();
  await expect(page.getByRole("button", { name: "In mã" })).toBeVisible();
  await expectNoA11yViolations(page);

  await page.getByRole("button", { name: "Hoàn tất" }).click();
  await expect(page.getByText("Vui lòng lưu mã rồi đánh dấu ô xác nhận")).toBeVisible();
  await page.getByLabel("Tôi đã lưu các mã này ở nơi an toàn").check();
  await page.getByRole("button", { name: "Hoàn tất" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Hôm nay" })).toBeVisible();
});

test("login with MFA goes to the code page; correct code opens home", async ({ page }) => {
  let verified = false;
  await stubApi(page, "POST", "/auth/login", (r) =>
    r.fulfill(json({ mfaRequired: true, mfaSetupRequired: false })),
  );
  await stubSession(page, () => (verified ? SESSION : PENDING_VERIFY));
  await stubApi(page, "POST", "/auth/mfa/verify", (r, req) => {
    expect(req.postDataJSON()).toEqual({ code: "123456" });
    verified = true;
    return r.fulfill(json({ recoveryCodesRemaining: 10 }));
  });
  await page.goto("/dang-nhap");
  await page.getByLabel("Email hoặc tên đăng nhập").fill("chu.tt");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("Mật khẩu thử nghiệm 2026");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page).toHaveURL(/\/xac-thuc$/);
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);
  await page.getByRole("button", { name: "Xác nhận" }).click();
  await expect(page.getByText("Mã gồm đúng 6 chữ số.")).toBeVisible();
  await page.getByLabel("Mã 6 số").fill("123456");
  await page.getByRole("button", { name: "Xác nhận" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Hôm nay" })).toBeVisible();
});

test("recovery code: lowercase accepted, remaining count shown", async ({ page }) => {
  let body: unknown = null;
  await stubApi(page, "POST", "/auth/mfa/verify", (r, req) => {
    body = req.postDataJSON();
    return r.fulfill(json({ recoveryCodesRemaining: 3 }));
  });
  await stubSession(page, () => (body ? SESSION : PENDING_VERIFY));
  await page.goto("/xac-thuc");
  await page.getByRole("button", { name: "Dùng mã khôi phục" }).click();
  await expect(page.getByLabel("Mã khôi phục")).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByLabel("Mã khôi phục").fill("k7qm 2xpa");
  await page.getByRole("button", { name: "Xác nhận" }).click();
  await expect(page.getByText("Bạn còn 3 mã khôi phục chưa dùng.")).toBeVisible();
  expect(body).toEqual({ recoveryCode: "K7QM-2XPA" });
  await expectNoA11yViolations(page);
  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Hôm nay" })).toBeVisible();
});

test("wrong code then too many tries ends the session and points to login", async ({ page }) => {
  let calls = 0;
  await stubApi(page, "POST", "/auth/mfa/verify", (r) => {
    calls += 1;
    return calls === 1
      ? r.fulfill(validationProblem([{ path: "code", message: "Mã chưa đúng hoặc đã hết hạn" }]))
      : r.fulfill(problem(429, "rate_limited"));
  });
  await page.goto("/xac-thuc");
  await page.getByLabel("Mã 6 số").fill("111111");
  await page.getByRole("button", { name: "Xác nhận" }).click();
  await expect(page.getByText("Mã chưa đúng hoặc đã hết hạn. Vui lòng nhập mã mới.")).toBeVisible();
  await expect(page.getByLabel("Mã 6 số")).toHaveValue("");
  await page.getByLabel("Mã 6 số").fill("222222");
  await page.getByRole("button", { name: "Xác nhận" }).click();
  await expect(page.getByText("Bạn đã nhập sai quá nhiều lần")).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByRole("link", { name: "Quay lại đăng nhập" }).click();
  await expect(page).toHaveURL(/\/dang-nhap/);
});
