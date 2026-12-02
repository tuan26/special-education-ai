import { expect, test, type Page } from "@playwright/test";
import {
  expectNoA11yViolations,
  expectNoHorizontalScroll,
  json,
  problem,
  SESSION,
  stubApi,
  stubCsrf,
  stubSession,
} from "./support";

// Profile: account, password change with re-auth, 2FA, sessions, security notifications (stubbed API).
const SESSIONS = [
  {
    id: "00000000-0000-7000-8000-0000000000d1",
    deviceSummary: "Chrome trên Android",
    lastSeenAt: "2026-12-02T07:05:00Z",
    createdAt: "2026-12-01T01:00:00Z",
    rememberDevice: true,
    current: false,
  },
  {
    id: "00000000-0000-7000-8000-0000000000d2",
    deviceSummary: "Firefox trên Windows",
    lastSeenAt: "2026-12-02T08:00:00Z",
    createdAt: "2026-12-02T08:00:00Z",
    rememberDevice: false,
    current: true,
  },
];
const NOTIFICATIONS = [
  {
    id: "00000000-0000-7000-8000-0000000000e2",
    eventType: "new_device_login",
    createdAt: "2026-12-02T07:05:00Z",
    readAt: null,
  },
  {
    id: "00000000-0000-7000-8000-0000000000e1",
    eventType: "password_changed",
    createdAt: "2026-11-30T02:00:00Z",
    readAt: "2026-11-30T03:00:00Z",
  },
];

async function stubProfile(page: Page, session: unknown = SESSION) {
  await stubCsrf(page);
  await stubSession(page, () => session);
  await stubApi(page, "GET", "/me/sessions", (r) => r.fulfill(json(SESSIONS)));
  await stubApi(page, "GET", "/me/security-notifications", (r) =>
    r.fulfill(json({ items: NOTIFICATIONS, nextCursor: null })),
  );
}

test("profile page: sections render, accessible, no horizontal scroll", async ({ page }) => {
  await stubProfile(page);
  await page.goto("/ca-nhan");
  await expect(page.getByRole("heading", { level: 1, name: "Cá nhân" })).toBeVisible();
  for (const name of ["Tài khoản", "Vai trò của bạn", "Bảo mật", "Phiên đăng nhập", "Thông báo bảo mật"])
    await expect(page.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
  await expect(page.getByText("co.lan@vi-du.invalid")).toBeVisible();
  await expect(page.getByText("Có lần đăng nhập từ một thiết bị mới.")).toBeVisible();
  await expect(page.getByText("Firefox trên Windows")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);
});

test("display name can be changed", async ({ page }) => {
  let name = SESSION.user.displayName;
  await stubProfile(page);
  await page.unroute((url) => url.pathname === "/api/v1/session");
  await stubSession(page, () => ({ ...SESSION, user: { ...SESSION.user, displayName: name } }));
  await stubApi(page, "PATCH", "/me", (r, req) => {
    name = (req.postDataJSON() as { displayName: string }).displayName;
    return r.fulfill(json({ displayName: name }));
  });
  await page.goto("/ca-nhan");
  await page.getByLabel("Tên hiển thị").fill("Cô Lan Anh (giả lập)");
  await page.getByRole("button", { name: "Lưu tên" }).click();
  await expect(page.getByText("Đã lưu tên mới.")).toBeVisible();
  expect(name).toBe("Cô Lan Anh (giả lập)");
});

test("sessions: this device badge, sign out one, sign out all others", async ({ page }) => {
  await stubProfile(page);
  const deleted: string[] = [];
  await page.route(
    (url) => url.pathname.startsWith("/api/v1/me/sessions"),
    (r, req) => {
      if (req.method() !== "DELETE") return r.fallback();
      const url = new URL(req.url());
      deleted.push(url.pathname + url.search);
      return r.fulfill({ status: 204 });
    },
  );
  await page.goto("/ca-nhan");
  const current = page.getByRole("listitem").filter({ hasText: "Firefox trên Windows" });
  await expect(current.getByText("Thiết bị này")).toBeVisible();
  await expect(current.getByRole("button")).toHaveCount(0);
  await expect(page.getByText("Hoạt động gần nhất: 02/12/2026 14:05")).toBeVisible();

  await page.getByRole("button", { name: "Đăng xuất Chrome trên Android" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Chrome trên Android sẽ cần đăng nhập lại.");
  await expectNoA11yViolations(page);
  await dialog.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page.getByText("Đã đăng xuất thiết bị.")).toBeVisible();

  await page.getByRole("button", { name: "Đăng xuất tất cả thiết bị khác" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Đăng xuất tất cả thiết bị khác" }).click();
  await expect(page.getByText("Đã đăng xuất các thiết bị khác.")).toBeVisible();
  expect(deleted).toEqual([`/api/v1/me/sessions/${SESSIONS[0]!.id}`, "/api/v1/me/sessions?others=true"]);
});

test("security notifications: plain sentences, mark as read", async ({ page }) => {
  await stubProfile(page);
  let marked = "";
  await page.route(
    (url) => url.pathname.endsWith("/read"),
    (r, req) => {
      marked = new URL(req.url()).pathname;
      return r.fulfill({ status: 204 });
    },
  );
  await page.goto("/ca-nhan");
  const section = page.getByRole("region", { name: "Thông báo bảo mật" });
  await expect(section.getByText("Mật khẩu của bạn đã được đổi.")).toBeVisible();
  await expect(section.getByText("Mới", { exact: true })).toHaveCount(1);
  await section
    .getByRole("button", { name: "Đánh dấu đã xem: Có lần đăng nhập từ một thiết bị mới." })
    .click();
  await expect(section.getByText("Mới", { exact: true })).toHaveCount(0);
  expect(marked).toBe(`/api/v1/me/security-notifications/${NOTIFICATIONS[0]!.id}/read`);
});

test("change password: re-auth dialog opens on demand, then the change is retried once", async ({ page }) => {
  await stubProfile(page);
  const changes: unknown[] = [];
  let reauthed = false;
  await stubApi(page, "POST", "/auth/password/change", (r, req) => {
    changes.push(req.postDataJSON());
    return reauthed ? r.fulfill({ status: 204 }) : r.fulfill(problem(403, "reauth_required"));
  });
  await stubApi(page, "POST", "/auth/reauth", (r, req) => {
    expect(req.postDataJSON()).toEqual({ password: "mật khẩu cũ của tôi" });
    reauthed = true;
    return r.fulfill({ status: 204 });
  });
  await page.goto("/ca-nhan");
  await page.getByRole("button", { name: "Đổi mật khẩu" }).click();
  await page.getByLabel("Mật khẩu hiện tại").fill("mật khẩu cũ của tôi");
  await page.getByLabel("Mật khẩu mới", { exact: true }).fill("Một câu mới dễ nhớ");
  await page.getByLabel("Nhập lại mật khẩu mới").fill("Một câu khác");
  await page.getByRole("button", { name: "Lưu mật khẩu mới" }).click();
  await expect(page.getByText("Hai mật khẩu chưa khớp nhau.")).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByLabel("Nhập lại mật khẩu mới").fill("Một câu mới dễ nhớ");
  await page.getByRole("button", { name: "Lưu mật khẩu mới" }).click();

  const dialog = page.getByRole("dialog", { name: "Xác nhận lại để tiếp tục" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Mã 6 số")).toHaveCount(0); // MFA is off for this account
  await expectNoA11yViolations(page);
  await dialog.getByLabel("Mật khẩu", { exact: true }).fill("mật khẩu cũ của tôi");
  await dialog.getByRole("button", { name: "Xác nhận" }).click();
  await expect(page.getByText("Đã đổi mật khẩu. Các thiết bị khác đã được đăng xuất.")).toBeVisible();
  expect(changes).toHaveLength(2);
});

test("cancelling the re-auth dialog leaves the form without an error", async ({ page }) => {
  await stubProfile(page);
  await stubApi(page, "POST", "/auth/password/change", (r) => r.fulfill(problem(403, "reauth_required")));
  await page.goto("/ca-nhan");
  await page.getByRole("button", { name: "Đổi mật khẩu" }).click();
  await page.getByLabel("Mật khẩu hiện tại").fill("mật khẩu cũ của tôi");
  await page.getByLabel("Mật khẩu mới", { exact: true }).fill("Một câu mới dễ nhớ");
  await page.getByLabel("Nhập lại mật khẩu mới").fill("Một câu mới dễ nhớ");
  await page.getByRole("button", { name: "Lưu mật khẩu mới" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Hủy" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
});

test("2FA off: offers to turn it on", async ({ page }) => {
  await stubProfile(page);
  await page.goto("/ca-nhan");
  await expect(page.getByText("Đang tắt")).toBeVisible();
  await expect(page.getByRole("link", { name: "Bật xác thực hai lớp" })).toHaveAttribute(
    "href",
    "/thiet-lap-xac-thuc?tu=ca-nhan",
  );
});

test("2FA on (mandatory role): devices, add second device, new recovery codes; cannot turn off", async ({
  page,
}) => {
  const owner = {
    ...SESSION,
    mfa: { enabled: true, verified: true, setupRequired: false, mandatory: true },
    activeRole: "owner",
    roles: [{ ...SESSION.roles[0]!, role: "owner", branchId: null, branchName: null }],
    scopes: [{ kind: "org" }],
  };
  await stubProfile(page, owner);
  const factors = [
    {
      id: "00000000-0000-7000-8000-0000000000f1",
      label: "Điện thoại",
      createdAt: "2026-11-01T01:00:00Z",
      lastUsedAt: "2026-12-02T07:05:00Z",
    },
  ];
  await stubApi(page, "GET", "/me/mfa-factors", (r) => r.fulfill(json(factors)));
  await stubApi(page, "POST", "/me/mfa-factors", (r, req) => {
    expect(req.postDataJSON()).toEqual({ label: "Máy tính bảng" });
    return r.fulfill(
      json({
        factorId: "00000000-0000-7000-8000-0000000000f2",
        otpauthUri: "otpauth://totp/GDDB:demo?secret=JBSWY3DPEHPK3PXQ&issuer=GDDB",
        secretDisplay: "JBSW Y3DP EHPK 3PXQ",
      }),
    );
  });
  await stubApi(page, "POST", "/me/mfa-factors/confirm", (r) => {
    factors.push({
      id: "00000000-0000-7000-8000-0000000000f2",
      label: "Máy tính bảng",
      createdAt: "2026-12-02T08:00:00Z",
      lastUsedAt: null as unknown as string,
    });
    return r.fulfill({ status: 204 });
  });
  await stubApi(page, "POST", "/auth/mfa/recovery-codes", (r) =>
    r.fulfill(json({ recoveryCodes: Array.from({ length: 10 }, (_, i) => `ABC${i}-DEF${i}`) })),
  );
  await page.goto("/ca-nhan");
  await expect(page.getByText("Đang bật")).toBeVisible();
  await expect(page.getByText("Dùng gần nhất 02/12/2026 14:05")).toBeVisible();
  await expect(page.getByRole("button", { name: "Tắt xác thực hai lớp" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Gỡ thiết bị Điện thoại" })).toHaveCount(0);
  await expect(
    page.getByText("Vai trò của bạn bắt buộc dùng xác thực hai lớp nên không thể tắt."),
  ).toBeVisible();
  await expectNoA11yViolations(page);

  await page.getByRole("button", { name: "Thêm thiết bị thứ hai" }).click();
  await page.getByLabel("Tên thiết bị").fill("Máy tính bảng");
  await page.getByRole("button", { name: "Tôi đã có ứng dụng, tiếp tục" }).click();
  await expect(
    page.getByRole("img", { name: "Mã QR để thêm tài khoản vào ứng dụng xác thực" }),
  ).toBeVisible();
  await expect(page.getByText("Bước 2/3")).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByRole("button", { name: "Tôi đã quét xong" }).click();
  await page.getByLabel("Mã 6 số").fill("123456");
  await page.getByRole("button", { name: "Kiểm tra mã" }).click();
  await expect(page.getByText("Đã thêm thiết bị.")).toBeVisible();
  await expect(page.getByText("Máy tính bảng")).toBeVisible();
  await expect(page.getByRole("button", { name: "Thêm thiết bị thứ hai" })).toHaveCount(0);

  await page.getByRole("button", { name: "Tạo bộ mã khôi phục mới" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Tạo mã mới" }).click();
  await expect(page.getByRole("list", { name: "Mã khôi phục" }).getByRole("listitem")).toHaveCount(10);
  await page.getByLabel("Tôi đã lưu các mã này ở nơi an toàn").check();
  await page.getByRole("button", { name: "Xong" }).click();
  await expect(page.getByRole("list", { name: "Mã khôi phục" })).toHaveCount(0);
});

test("profile in platform context uses the platform shell", async ({ page }) => {
  await stubProfile(page, {
    ...SESSION,
    mfa: { enabled: true, verified: true, setupRequired: false, mandatory: true },
    isPlatformAdmin: true,
    platformContext: true,
    activeOrg: null,
    activeRole: null,
    roles: [],
    scopes: [],
  });
  await stubApi(page, "GET", "/me/mfa-factors", (r) => r.fulfill(json([])));
  await page.goto("/ca-nhan");
  await expect(page.getByText("Khu vực quản trị hệ thống")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Cá nhân" })).toBeVisible();
  await expectNoA11yViolations(page);
});
