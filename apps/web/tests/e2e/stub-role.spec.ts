import { expect, test } from "@playwright/test";
import {
  BRANCH_1,
  expectNoA11yViolations,
  expectNoHorizontalScroll,
  json,
  ORG_A,
  ORG_B,
  SESSION,
  stubApi,
  stubCsrf,
  stubSession,
} from "./support";

// Role picker (FR-019, U9) with a stubbed API.
const ROLES = [
  {
    orgId: ORG_A,
    orgName: "Trung tâm Hoa Mai (giả lập)",
    role: "teacher",
    branchId: BRANCH_1,
    branchName: "Chi nhánh 1 (giả lập)",
  },
  {
    orgId: ORG_B,
    orgName: "Trung tâm Ánh Dương (giả lập)",
    role: "branch_manager",
    branchId: null,
    branchName: null,
  },
];
const NO_CONTEXT = { ...SESSION, activeOrg: null, activeRole: null, roles: ROLES, scopes: [] };
const AS_MANAGER = {
  ...NO_CONTEXT,
  mfa: { enabled: true, verified: true, setupRequired: false, mandatory: true },
  activeOrg: { id: ORG_B, name: "Trung tâm Ánh Dương (giả lập)" },
  activeRole: "branch_manager",
  scopes: [{ kind: "org" }],
  permissions: ["branch.read", "member.read"],
};

test.beforeEach(async ({ page }) => {
  await stubCsrf(page);
});

test("several roles: pick one from big cards, then switch back from the header", async ({ page }) => {
  let session: unknown = NO_CONTEXT;
  let body: unknown = null;
  await stubSession(page, () => session);
  await stubApi(page, "POST", "/session/context", (r, req) => {
    body = req.postDataJSON();
    session = AS_MANAGER;
    return r.fulfill(json(AS_MANAGER));
  });
  await page.goto("/");
  await expect(page).toHaveURL(/\/chon-vai-tro/);
  await expect(page.getByRole("heading", { level: 1, name: "Chọn vai trò làm việc" })).toBeVisible();
  const teacher = page.getByRole("button", { name: /Trung tâm Hoa Mai \(giả lập\).*Giáo viên/ });
  await expect(teacher).toContainText("Chi nhánh: Chi nhánh 1 (giả lập)");
  const manager = page.getByRole("button", { name: /Trung tâm Ánh Dương \(giả lập\).*Quản lý chi nhánh/ });
  await expect(manager).toContainText("Toàn trung tâm");
  const box = await manager.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(48);
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);

  await manager.click();
  await expect(page.getByRole("heading", { level: 1, name: "Tổng quan" })).toBeVisible();
  expect(body).toEqual({ orgId: ORG_B, role: "branch_manager" });
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);

  // Management items follow the role's permissions (no org.update/audit.read here → no settings).
  const nav = page.getByRole("navigation", { name: "Điều hướng chính" }).locator("visible=true");
  await expect(nav.getByRole("link", { name: "Chi nhánh" })).toHaveCount(1);
  await expect(nav.getByRole("link", { name: "Nhân sự" })).toHaveCount(1);
  await expect(nav.getByRole("link", { name: "Cài đặt" })).toHaveCount(0);

  await page.getByRole("link", { name: "Đổi vai trò" }).click();
  await expect(page).toHaveURL(/\/chon-vai-tro/);
  await expect(manager).toContainText("Đang dùng");
  await page.getByRole("link", { name: "Quay lại" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Tổng quan" })).toBeVisible();
});

test("one role: the picker is skipped (server or client selects it)", async ({ page }) => {
  let contextCalls = 0;
  let session: unknown = { ...SESSION, activeOrg: null, activeRole: null };
  await stubSession(page, () => session);
  await stubApi(page, "POST", "/session/context", (r) => {
    contextCalls += 1;
    session = SESSION;
    return r.fulfill(json(SESSION));
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Hôm nay" })).toBeVisible();
  expect(contextCalls).toBe(1);
  // Single role: no "Đổi vai trò" entry.
  await expect(page.getByRole("link", { name: "Đổi vai trò" })).toHaveCount(0);
});

test("login with one role goes straight home without the picker", async ({ page }) => {
  const visited: string[] = [];
  page.on("framenavigated", (f) => visited.push(f.url()));
  let loggedIn = false;
  await stubApi(page, "POST", "/auth/login", (r) => {
    loggedIn = true;
    return r.fulfill(json({ mfaRequired: false, mfaSetupRequired: false }));
  });
  await stubSession(page, () => (loggedIn ? SESSION : null));
  await page.goto("/dang-nhap");
  await page.getByLabel("Email hoặc tên đăng nhập").fill("lan.gv");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("Mật khẩu thử nghiệm 2026");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Hôm nay" })).toBeVisible();
  expect(visited.some((u) => u.includes("/chon-vai-tro"))).toBe(false);
});

test("platform admin can choose the system administration context", async ({ page }) => {
  let session: unknown = { ...NO_CONTEXT, isPlatformAdmin: true };
  let body: unknown = null;
  const platform = { ...NO_CONTEXT, isPlatformAdmin: true, platformContext: true };
  await stubSession(page, () => session);
  await stubApi(page, "POST", "/session/context", (r, req) => {
    body = req.postDataJSON();
    session = platform;
    return r.fulfill(json(platform));
  });
  await stubApi(page, "GET", "/platform/organizations", (r) =>
    r.fulfill(json({ items: [], nextCursor: null })),
  );
  await page.goto("/chon-vai-tro");
  await page.getByRole("button", { name: /Quản trị hệ thống/ }).click();
  await expect(page).toHaveURL(/\/nen-tang/);
  expect(body).toEqual({ platform: true });
  await expect(page.getByText("Bạn đang ở ngữ cảnh nền tảng")).toBeVisible();
});
