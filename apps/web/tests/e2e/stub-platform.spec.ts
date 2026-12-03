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
} from "./support";

// Platform admin area (contracts §2) with a stubbed API and synthetic organizations.
const PLATFORM = {
  ...SESSION,
  user: { ...SESSION.user, displayName: "Quản trị viên (giả lập)" },
  mfa: { enabled: true, verified: true, setupRequired: false, mandatory: true },
  isPlatformAdmin: true,
  platformContext: true,
  activeOrg: null,
  activeRole: null,
  roles: [],
  scopes: [],
};
const ORGS = [
  {
    id: "00000000-0000-7000-8000-0000000000c1",
    name: "Trung tâm Hoa Mai (giả lập)",
    status: "active",
    isSynthetic: true,
    createdAt: "2026-11-30T17:30:00Z",
    version: 3,
    branchCount: 2,
    memberCount: 14,
  },
  {
    id: "00000000-0000-7000-8000-0000000000c2",
    name: "Trung tâm Ánh Dương (giả lập)",
    status: "suspended",
    isSynthetic: false,
    createdAt: "2026-10-01T03:00:00Z",
    version: 1,
    branchCount: 1,
    memberCount: 3,
  },
];

test.beforeEach(async ({ page }) => {
  await stubCsrf(page);
  await stubSession(page, () => PLATFORM);
});

test("organization list: status and synthetic badges, cards on phone, table on desktop", async ({
  page,
}, info) => {
  await stubApi(page, "GET", "/platform/organizations", (r) =>
    r.fulfill(json({ items: ORGS, nextCursor: null })),
  );
  await page.goto("/nen-tang");
  await expect(page.getByRole("heading", { level: 1, name: "Tổ chức" })).toBeVisible();
  await expect(
    page.getByText("Bạn đang ở ngữ cảnh nền tảng. Ở đây không xem được dữ liệu của trẻ."),
  ).toBeVisible();
  if (info.project.name === "mobile-360") {
    const cards = page.getByRole("list", { name: "Danh sách tổ chức" });
    await expect(cards).toBeVisible();
    await expect(cards).toContainText("2 chi nhánh · 14 thành viên");
    await expect(cards).toContainText("Tạo ngày 01/12/2026");
  } else {
    const table = page.getByRole("table", { name: "Danh sách tổ chức" });
    await expect(table).toBeVisible();
    await expect(table.getByRole("row", { name: /Hoa Mai/ })).toContainText("01/12/2026");
  }
  await expect(page.getByText("Dữ liệu giả lập").filter({ visible: true })).toHaveCount(1);
  // Badge of the suspended organization + the button of the active one.
  await expect(page.getByText("Tạm ngưng", { exact: true }).filter({ visible: true })).toHaveCount(2);
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);
});

test("empty and error states", async ({ page }) => {
  let fail = true;
  await stubApi(page, "GET", "/platform/organizations", (r) =>
    fail ? r.fulfill(problem(500, "internal_error")) : r.fulfill(json({ items: [], nextCursor: null })),
  );
  await page.goto("/nen-tang");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Hệ thống đang gặp sự cố");
  await expectNoA11yViolations(page);
  fail = false;
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByText("Chưa có tổ chức nào")).toBeVisible();
  await expectNoA11yViolations(page);
});

test("create organization: validation then invitation sent", async ({ page }) => {
  let created: unknown = null;
  await stubApi(page, "GET", "/platform/organizations", (r) =>
    r.fulfill(json({ items: created ? ORGS : ORGS.slice(1), nextCursor: null })),
  );
  await stubApi(page, "POST", "/platform/organizations", (r, req) => {
    created = req.postDataJSON();
    return r.fulfill(json({ id: ORGS[0]!.id }, 201));
  });
  await page.goto("/nen-tang");
  await page.getByRole("button", { name: "Tạo tổ chức" }).click();
  await page.getByRole("button", { name: "Tạo và gửi lời mời" }).click();
  await expect(page.getByText("Vui lòng nhập tên tổ chức")).toBeVisible();
  await expect(page.getByLabel("Tên tổ chức")).toBeFocused();
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);
  await page.getByLabel("Tên tổ chức").fill("Trung tâm Hoa Mai (giả lập)");
  await page.getByLabel("Email chủ trung tâm").fill("chu.tt@vi-du.invalid");
  await page.getByRole("button", { name: "Tạo và gửi lời mời" }).click();
  await expect(page.getByText("Đã gửi lời mời tới chu.tt@vi-du.invalid.")).toBeVisible();
  expect(created).toEqual({ name: "Trung tâm Hoa Mai (giả lập)", ownerEmail: "chu.tt@vi-du.invalid" });
});

test("suspend asks for a reason, then re-auth on demand, then retries", async ({ page }) => {
  const patches: unknown[] = [];
  let reauthBody: unknown = null;
  await stubApi(page, "GET", "/platform/organizations", (r) =>
    r.fulfill(json({ items: ORGS, nextCursor: null })),
  );
  await stubApi(page, "PATCH", `/platform/organizations/${ORGS[0]!.id}/status`, (r, req) => {
    patches.push(req.postDataJSON());
    return reauthBody
      ? r.fulfill(json({ ...ORGS[0], status: "suspended" }))
      : r.fulfill(problem(403, "reauth_required"));
  });
  await stubApi(page, "POST", "/auth/reauth", (r, req) => {
    reauthBody = req.postDataJSON();
    return r.fulfill({ status: 204 });
  });
  await page.goto("/nen-tang");
  await page
    .getByRole("button", { name: "Tạm ngưng Trung tâm Hoa Mai (giả lập)" })
    .filter({ visible: true })
    .click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("Mọi người trong tổ chức sẽ bị đăng xuất");
  await expectNoA11yViolations(page);
  await confirm.getByRole("button", { name: "Tạm ngưng" }).click();
  await expect(confirm.getByText("Vui lòng nhập lý do")).toBeVisible();
  await confirm.getByLabel("Lý do").fill("Hết hạn hợp đồng thử nghiệm");
  await confirm.getByRole("button", { name: "Tạm ngưng" }).click();

  const reauth = page.getByRole("dialog", { name: "Xác nhận lại để tiếp tục" });
  await expect(reauth).toBeVisible();
  await expectNoA11yViolations(page);
  await reauth.getByLabel("Mật khẩu", { exact: true }).fill("mật khẩu quản trị");
  await reauth.getByLabel("Mã 6 số").fill("123456");
  await reauth.getByRole("button", { name: "Xác nhận" }).click();

  await expect(page.getByText("Đã tạm ngưng Trung tâm Hoa Mai (giả lập).")).toBeVisible();
  expect(reauthBody).toEqual({ password: "mật khẩu quản trị", code: "123456" });
  expect(patches).toHaveLength(2);
  expect(patches[1]).toEqual({ status: "suspended", reason: "Hết hạn hợp đồng thử nghiệm", version: 3 });
});

test("organization pages are not reachable outside the platform context", async ({ page }) => {
  await page.unrouteAll();
  await stubSession(page, () => SESSION);
  await page.goto("/nen-tang");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1, name: "Hôm nay" })).toBeVisible();
});
