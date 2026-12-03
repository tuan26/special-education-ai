import { expect, test } from "@playwright/test";
import {
  BRANCH_1,
  BRANCHES,
  expectNoA11yViolations,
  expectNoHorizontalScroll,
  json,
  OWNER_SESSION,
  problem,
  SESSION,
  stubApi,
  stubCsrf,
  stubSession,
  validationProblem,
} from "./support";

// Account recovery (US7): in-person codes, replacement, self-service, account codes, recovery e-mail.
const M1 = "00000000-0000-7000-8000-0000000000a1";
const MEMBER = {
  id: M1,
  userId: "00000000-0000-7000-8000-0000000000b1",
  displayName: "Cô Hoa (giả lập)",
  email: null,
  username: "hoa.gv",
  status: "active",
  activatedAt: "2026-11-05T02:00:00Z",
  roles: [
    {
      assignmentId: "00000000-0000-7000-8000-0000000000c1",
      role: "teacher",
      branchId: BRANCH_1,
      branchName: "Chi nhánh 1 (giả lập)",
    },
  ],
  pendingActivation: null,
};

test.beforeEach(async ({ page }) => {
  await stubCsrf(page);
});

test.describe("manager side", () => {
  test.beforeEach(async ({ page }) => {
    await stubSession(page, () => OWNER_SESSION);
    await stubApi(page, "GET", "/branches", (r) => r.fulfill(json({ items: BRANCHES })));
    await stubApi(page, "GET", `/members/${M1}`, (r) => r.fulfill(json(MEMBER)));
  });

  test("in-person recovery code: must confirm meeting in person, records only the document type", async ({
    page,
  }) => {
    let body: unknown = null;
    await stubApi(page, "POST", "/recovery-requests", (r, req) => {
      body = req.postDataJSON();
      return r.fulfill(json({ resetCode: "ZX9C-VB8N", expiresAt: "2026-12-03T07:05:00Z" }, 201));
    });
    await page.goto(`/nhan-su/${M1}`);
    await page.getByRole("button", { name: "Cấp mã khôi phục" }).click();
    await expect(page.getByText("Chỉ làm khi người dùng đang ở trước mặt bạn.")).toBeVisible();
    await expect(page.getByText("Không ghi số giấy tờ.", { exact: false }).first()).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectNoA11yViolations(page);
    await page.getByRole("button", { name: "Cấp mã", exact: true }).click();
    await expect(page.getByText("Vui lòng xác nhận đã gặp trực tiếp.")).toBeVisible();
    await page.getByLabel(/Tôi đã gặp trực tiếp/).check();
    await page.getByLabel("Cần khôi phục").selectOption("both");
    await page.getByLabel("Loại giấy tờ đã xem").selectOption("passport");
    await page.getByRole("button", { name: "Cấp mã", exact: true }).click();
    await expect(page.getByTestId("reset-code")).toHaveText("ZX9C-VB8N");
    await expect(page.getByText("hết hạn lúc 03/12/2026 14:05")).toBeVisible();
    await expect(page.getByText("/khoi-phuc")).toBeVisible();
    expect(body).toEqual({ memberId: M1, scope: "both", method: "in_person", idDocumentType: "passport" });
    await expectNoA11yViolations(page);
  });

  test("not eligible: explains and offers account replacement", async ({ page }) => {
    await stubApi(page, "POST", "/recovery-requests", (r) =>
      r.fulfill(problem(403, "recovery_not_eligible")),
    );
    await page.goto(`/nhan-su/${M1}`);
    await page.getByRole("button", { name: "Cấp mã khôi phục" }).click();
    await page.getByLabel(/Tôi đã gặp trực tiếp/).check();
    await page.getByRole("button", { name: "Cấp mã", exact: true }).click();
    await expect(page.getByText("Không cấp được mã cho tài khoản này")).toBeVisible();
    await page.getByRole("button", { name: "Thay thế tài khoản" }).click();
    await expect(page.getByText("Tài khoản mới chưa có vai trò nào")).toBeVisible();
  });

  test("replace account with a username account prints the sheet and points to role assignment", async ({
    page,
  }) => {
    let body: unknown = null;
    await stubApi(page, "POST", `/members/${M1}/replace`, (r, req) => {
      body = req.postDataJSON();
      return r.fulfill(
        json(
          {
            replacementId: "r1",
            newMembershipId: "00000000-0000-7000-8000-0000000000a9",
            username: "hoa.gv2",
            activationCode: "MN4P-7QRS",
            recoveryCodes: ["AAAA-1111", "BBBB-2222", "CCCC-3333", "DDDD-4444", "EEEE-5555"],
            expiresAt: "2026-12-05T07:05:00Z",
          },
          201,
        ),
      );
    });
    await page.goto(`/nhan-su/${M1}`);
    await page.getByRole("button", { name: "Thay thế tài khoản" }).click();
    await expect(page.getByRole("textbox", { name: "Họ và tên" })).toHaveValue("Cô Hoa (giả lập)");
    await page.getByRole("button", { name: "Thay thế tài khoản" }).click();
    await expect(page.getByText("Vui lòng nhập lý do")).toBeVisible();
    await expectNoA11yViolations(page);
    await page.getByLabel("Lý do", { exact: true }).fill("Mất điện thoại và quên mật khẩu");
    await page.getByRole("button", { name: "Thay thế tài khoản" }).click();
    await expect(page.getByText("Đã vô hiệu hóa tài khoản cũ.")).toBeVisible();
    await expect(page.getByTestId("sheet-code")).toHaveText("MN4P-7QRS");
    expect(body).toEqual({
      reason: "Mất điện thoại và quên mật khẩu",
      newAccount: { displayName: "Cô Hoa (giả lập)" },
    });
    await page.getByLabel("Tôi đã in hoặc trao phiếu cho người dùng").check();
    await page.getByRole("button", { name: "Xong" }).click();
    await expect(page.getByRole("link", { name: "Mở tài khoản mới để gán vai trò" })).toHaveAttribute(
      "href",
      "/nhan-su/00000000-0000-7000-8000-0000000000a9",
    );
  });
});

test("self-service with an account recovery code", async ({ page }) => {
  let body: unknown = null;
  await stubApi(page, "POST", "/auth/recovery/account-code", (r, req) => {
    body = req.postDataJSON();
    return r.fulfill({ status: 204 });
  });
  await page.goto("/quen-mat-khau");
  await page.getByRole("link", { name: "Khôi phục bằng mã" }).click();
  await expect(page).toHaveURL(/\/khoi-phuc/);
  await expect(page.getByRole("heading", { level: 1, name: "Khôi phục tài khoản" })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);
  await page.getByRole("button", { name: "Khôi phục" }).click();
  await expect(page.getByText("Vui lòng nhập tên đăng nhập.")).toBeVisible();
  await expect(page.getByLabel("Tên đăng nhập", { exact: true })).toBeFocused();
  await expectNoA11yViolations(page);
  await page.getByLabel("Tên đăng nhập", { exact: true }).fill("lan.gv");
  await page.getByLabel("Mã khôi phục", { exact: true }).fill("aaaa 1111");
  await page.getByLabel("Mật khẩu mới").fill("Một câu dễ nhớ của cô Lan");
  await page.getByRole("button", { name: "Khôi phục" }).click();
  await expect(page).toHaveURL(/\/dang-nhap\?khoi-phuc=1/);
  await expect(page.getByText("Đã khôi phục tài khoản. Hãy đăng nhập lại.")).toBeVisible();
  expect(body).toEqual({
    username: "lan.gv",
    recoveryCode: "AAAA-1111",
    newPassword: "Một câu dễ nhớ của cô Lan",
  });
});

test("self-service with a centre code: MFA reset only; generic error on a wrong code", async ({ page }) => {
  const bodies: unknown[] = [];
  await stubApi(page, "POST", "/auth/recovery/complete", (r, req) => {
    bodies.push(req.postDataJSON());
    return bodies.length === 1
      ? r.fulfill(validationProblem([{ path: "resetCode", message: "Thông tin chưa đúng" }]))
      : r.fulfill({ status: 204 });
  });
  await page.goto("/khoi-phuc");
  await page.getByRole("radio", { name: /Mã do trung tâm cấp/ }).check();
  await page.getByLabel("Tên đăng nhập hoặc email").fill("lan.gv");
  await page.getByRole("textbox", { name: "Mã do trung tâm cấp" }).fill("ZX9C-VB8N");
  await page.getByRole("button", { name: "Khôi phục" }).click();
  await expect(
    page.getByText("Hãy nhập mật khẩu mới hoặc chọn thiết lập lại xác thực hai lớp."),
  ).toBeVisible();
  await page.getByLabel(/Thiết lập lại xác thực hai lớp/).check();
  await page.getByRole("button", { name: "Khôi phục" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Thông tin chưa đúng hoặc mã đã hết hạn",
  );
  await expectNoA11yViolations(page);
  await page.getByRole("textbox", { name: "Mã do trung tâm cấp" }).fill("ZX9C-VB8M");
  await page.getByRole("button", { name: "Khôi phục" }).click();
  await expect(page).toHaveURL(/khoi-phuc=1/);
  expect(bodies[1]).toEqual({ identifier: "lan.gv", resetCode: "ZX9C-VB8M", resetMfa: true });
});

test("self-service: too many tries", async ({ page }) => {
  await stubApi(page, "POST", "/auth/recovery/account-code", (r) => r.fulfill(problem(429, "rate_limited")));
  await page.goto("/khoi-phuc");
  await page.getByLabel("Tên đăng nhập", { exact: true }).fill("lan.gv");
  await page.getByLabel("Mã khôi phục", { exact: true }).fill("AAAA-1111");
  await page.getByLabel("Mật khẩu mới").fill("Một câu dễ nhớ của cô Lan");
  await page.getByRole("button", { name: "Khôi phục" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("thử quá nhiều lần");
});

const USERNAME_SESSION = {
  ...SESSION,
  user: { ...SESSION.user, email: null, username: "lan.gv" },
  recovery: { missing: ["email_or_second_device"], accountCodesRemaining: 2, accountCodesLow: true },
};

test("banners on home and profile; account codes regenerate signs out other devices", async ({ page }) => {
  let session: unknown = USERNAME_SESSION;
  await stubSession(page, () => session);
  await stubApi(page, "GET", "/me/sessions", (r) => r.fulfill(json([])));
  await stubApi(page, "GET", "/me/security-notifications", (r) =>
    r.fulfill(json({ items: [], nextCursor: null })),
  );
  let reauthed = false;
  await stubApi(page, "POST", "/auth/reauth", (r) => {
    reauthed = true;
    return r.fulfill({ status: 204 });
  });
  await stubApi(page, "POST", "/me/account-recovery-codes", (r) => {
    if (!reauthed) return r.fulfill(problem(403, "reauth_required"));
    session = {
      ...USERNAME_SESSION,
      recovery: { missing: [], accountCodesRemaining: 5, accountCodesLow: false },
    };
    return r.fulfill(json({ codes: ["AAAA-1111", "BBBB-2222", "CCCC-3333", "DDDD-4444", "EEEE-5555"] }));
  });

  await page.goto("/");
  await expect(page.getByText("Tài khoản cần thêm cách khôi phục")).toBeVisible();
  await expect(page.getByText("Bạn chỉ còn 2 mã khôi phục tài khoản.")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);
  await page.getByRole("link", { name: "Tạo bộ mã mới" }).click();
  await expect(page).toHaveURL(/\/ca-nhan#account-codes/);

  const section = page.getByRole("region", { name: "Mã khôi phục tài khoản" });
  await section.getByRole("button", { name: "Tạo bộ mã mới" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Các thiết bị khác đang đăng nhập");
  await page.getByRole("alertdialog").getByRole("button", { name: "Tạo mã mới" }).click();
  const reauth = page.getByRole("dialog", { name: "Xác nhận lại để tiếp tục" });
  await reauth.getByLabel("Mật khẩu", { exact: true }).fill("mật khẩu của tôi");
  await reauth.getByRole("button", { name: "Xác nhận" }).click();
  await expect(section.getByRole("listitem")).toHaveCount(5);
  await expect(section).toContainText("Các thiết bị khác đã được đăng xuất.");
  await expectNoA11yViolations(page);
  await section.getByLabel("Tôi đã lưu các mã này ở nơi an toàn").check();
  await section.getByRole("button", { name: "Xong" }).click();
  await expect(section).toContainText("Còn 5 mã chưa dùng.");
});

test("recovery e-mail: add with re-auth, neutral confirmation", async ({ page }) => {
  await stubSession(page, () => USERNAME_SESSION);
  await stubApi(page, "GET", "/me/sessions", (r) => r.fulfill(json([])));
  await stubApi(page, "GET", "/me/security-notifications", (r) =>
    r.fulfill(json({ items: [], nextCursor: null })),
  );
  let body: unknown = null;
  await stubApi(page, "POST", "/me/email", (r, req) => {
    body = req.postDataJSON();
    return r.fulfill({ status: 202, contentType: "application/json", body: '{"accepted":true}' });
  });
  await page.goto("/ca-nhan");
  const section = page.getByRole("region", { name: "Email khôi phục" });
  await expect(section.getByText("Bạn chưa có email.")).toBeVisible();
  await section.getByRole("button", { name: "Thêm email" }).click();
  await section.getByLabel("Email mới").fill("lan");
  await section.getByRole("button", { name: "Gửi liên kết xác nhận" }).click();
  await expect(section.getByText("Email chưa đúng định dạng")).toBeVisible();
  await expectNoA11yViolations(page);
  await section.getByLabel("Email mới").fill("co.lan@vi-du.invalid");
  await section.getByRole("button", { name: "Gửi liên kết xác nhận" }).click();
  await expect(
    section.getByText("Chúng tôi đã gửi liên kết xác nhận tới co.lan@vi-du.invalid (hiệu lực 30 phút)."),
  ).toBeVisible();
  expect(body).toEqual({ email: "co.lan@vi-du.invalid" });
});

test("verify e-mail link: success and expired", async ({ page }) => {
  let ok = true;
  await stubApi(page, "POST", "/auth/email/verify", (r) =>
    ok ? r.fulfill({ status: 204 }) : r.fulfill(validationProblem([{ path: "token", message: "Hết hạn" }])),
  );
  await page.goto(`/xac-nhan-email?token=${"e".repeat(40)}`);
  await expect(page.getByText("Đã xác nhận email")).toBeVisible();
  await expect(page.getByRole("link", { name: "Về trang Cá nhân" })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);
  ok = false;
  await page.goto(`/xac-nhan-email?token=${"f".repeat(40)}`);
  await expect(page.getByText("Liên kết xác nhận không dùng được")).toBeVisible();
  await expectNoA11yViolations(page);
  await page.goto("/xac-nhan-email");
  await expect(page.getByText("Liên kết xác nhận không dùng được")).toBeVisible();
});
