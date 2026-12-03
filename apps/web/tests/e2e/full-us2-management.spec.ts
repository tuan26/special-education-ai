import { expect, test, type Page } from "@playwright/test";
import { expectNoA11yViolations } from "./support";
import { navigate, onboardOrganization, PASSWORD, uniq } from "../full/helpers";

// T051, T052, T053 — FULL STACK (real UI, API, worker, PostgreSQL, Mailpit), 360 px and 1280 px.
test.describe.configure({ mode: "serial" });

let owner: Page;
let orgName: string;
let closeAll: () => Promise<void>;
const B1 = `Cơ sở Một ${uniq()}`;
const B2 = `Cơ sở Hai ${uniq()}`;

test.beforeAll(async ({ browser }, info) => {
  test.setTimeout(240_000);
  const viewport = info.project.use.viewport ?? { width: 1280, height: 800 };
  const o = await onboardOrganization(browser, viewport);
  owner = o.owner;
  orgName = o.orgName;
  closeAll = () => o.ownerCtx.close();
});
test.afterAll(async () => closeAll?.());

async function createUsernameAccount(displayName: string, roles: { role: string; branch: string }[]) {
  await owner.goto("/nhan-su/them");
  await owner.getByLabel(/Tạo tên đăng nhập/).check();
  await owner.getByLabel("Họ và tên").fill(displayName);
  for (let i = 0; i < roles.length; i++) {
    if (i > 0) await owner.getByRole("button", { name: "Thêm vai trò khác" }).click();
    await owner.getByRole("combobox", { name: "Vai trò" }).nth(i).selectOption(roles[i]!.role);
    await owner.getByRole("combobox", { name: "Chi nhánh" }).nth(i).selectOption({ label: roles[i]!.branch });
  }
  await owner.getByRole("button", { name: "Tạo tài khoản" }).click();
  const sheet = owner.getByRole("article", { name: "Phiếu kích hoạt tài khoản" });
  await expect(sheet).toBeVisible({ timeout: 15_000 });
  await expect(sheet).toContainText(orgName);
  await expect(sheet.getByRole("list", { name: "Mã khôi phục tài khoản" }).getByRole("listitem")).toHaveCount(
    5,
  );
  const username = (await sheet.getByTestId("sheet-username").textContent())!.trim();
  const code = (await sheet.getByTestId("sheet-code").textContent())!.trim();
  await owner.getByLabel("Tôi đã in hoặc trao phiếu cho người dùng").check();
  await owner.getByRole("button", { name: "Xong" }).click();
  return { username, code };
}

async function activateWithCode(page: Page, username: string, code: string) {
  await page.goto("/kich-hoat");
  await page.getByLabel("Tên đăng nhập").fill(username);
  await page.getByLabel("Mã kích hoạt").fill(code.toLowerCase());
  await page.getByLabel("Mật khẩu mới").fill(PASSWORD);
  const confirm = page.getByLabel("Nhập lại mật khẩu");
  if (await confirm.count()) await confirm.fill(PASSWORD);
  await page.getByLabel("Tôi đã đọc thông báo xử lý dữ liệu cá nhân").check();
  await page.getByRole("button", { name: "Kích hoạt" }).click();
}

test("T051: owner creates, edits, deactivates and reopens branches (FR-004)", async () => {
  await navigate(owner, "Chi nhánh", "/chi-nhanh");
  await expect(owner.getByRole("heading", { level: 1, name: "Chi nhánh" })).toBeVisible();
  for (const name of [B1, B2]) {
    await owner.getByRole("button", { name: "Thêm chi nhánh" }).first().click();
    await owner.getByLabel("Tên chi nhánh").fill(name);
    await owner.getByRole("dialog").getByRole("button", { name: "Thêm chi nhánh" }).click();
    await expect(owner.getByText(`Đã thêm ${name}.`)).toBeVisible();
  }
  // Duplicate name (case-insensitive) is refused by the API and shown on the field.
  await owner.getByRole("button", { name: "Thêm chi nhánh" }).first().click();
  await owner.getByLabel("Tên chi nhánh").fill(B1.toUpperCase());
  await owner.getByRole("dialog").getByRole("button", { name: "Thêm chi nhánh" }).click();
  await expect(owner.getByRole("dialog")).toContainText(/đã có|trùng/i);
  await owner.getByRole("dialog").getByRole("button", { name: "Hủy" }).click();
  // Edit (optimistic locking handled by the UI with the version from the list).
  await owner
    .getByRole("button", { name: `Sửa ${B1}` })
    .first()
    .click();
  await owner.getByLabel("Số điện thoại (không bắt buộc)").fill("0900000001");
  await owner.getByRole("dialog").getByRole("button", { name: "Lưu" }).click();
  await expect(owner.getByText(`Đã lưu ${B1}.`)).toBeVisible();
  await owner
    .getByRole("button", { name: `Ngừng hoạt động ${B2}` })
    .first()
    .click();
  await owner.getByRole("alertdialog").getByRole("button", { name: "Ngừng hoạt động" }).click();
  await expect(owner.getByText(`Đã ngừng hoạt động ${B2}.`)).toBeVisible();
  await owner
    .getByRole("button", { name: `Mở lại ${B2}` })
    .first()
    .click();
  await owner.getByRole("alertdialog").getByRole("button", { name: "Mở lại" }).click();
  await expect(owner.getByText(`Đã mở lại ${B2}.`)).toBeVisible();
  await expectNoA11yViolations(owner);
});

test("T053: username account — printed sheet, one-time 72 h code, the person sets their own password", async ({
  browser,
}, info) => {
  const { username, code } = await createUsernameAccount("Phụ huynh bé Na (giả lập)", [
    { role: "parent", branch: B1 },
  ]);
  const ctx = await browser.newContext({ viewport: info.project.use.viewport ?? undefined });
  const p = await ctx.newPage();
  await activateWithCode(p, username, code);
  await expect(p.getByRole("heading", { level: 1, name: "Con của tôi" })).toBeVisible({ timeout: 20_000 });
  await expectNoA11yViolations(p);
  // The same code cannot be used twice.
  const again = await browser.newContext();
  const p2 = await again.newPage();
  await activateWithCode(p2, username, code);
  await expect(p2.getByRole("main").getByRole("alert")).toBeVisible();
  await expect(p2).toHaveURL(/\/kich-hoat/);
  await Promise.all([ctx.close(), again.close()]);
});

test("T052: a person with two roles picks a role and the menu changes group (FR-019, FR-036)", async ({
  browser,
}, info) => {
  const { username, code } = await createUsernameAccount("Cô Hạnh (giả lập)", [
    { role: "teacher", branch: B1 },
    { role: "parent", branch: B1 },
  ]);
  const ctx = await browser.newContext({ viewport: info.project.use.viewport ?? undefined });
  const p = await ctx.newPage();
  await activateWithCode(p, username, code);
  await expect(p.getByRole("heading", { level: 1, name: "Chọn vai trò làm việc" })).toBeVisible({
    timeout: 20_000,
  });
  await p.getByRole("button", { name: /Giáo viên/ }).click();
  await expect(p.getByRole("heading", { level: 1, name: "Hôm nay" })).toBeVisible({ timeout: 20_000 });
  const nav = p.getByRole("navigation", { name: "Điều hướng chính" }).locator("visible=true");
  await expect(nav.getByRole("link", { name: "Nhân sự" })).toHaveCount(0);
  await p.goto("/chon-vai-tro");
  await p.getByRole("button", { name: /Phụ huynh/ }).click();
  await expect(p.getByRole("heading", { level: 1, name: "Con của tôi" })).toBeVisible({ timeout: 20_000 });
  // Teacher role cannot reach management pages even by URL (server refuses; UI shows no staff data).
  // Direct API call from the page (same cookies as the browser): the parent role cannot list staff.
  const status = await p.evaluate(
    async () => (await fetch("/api/v1/members", { credentials: "include" })).status,
  );
  expect(status).toBe(404);
  await ctx.close();
});

test("T051/FR-005: owner appoints a branch manager; the branch shows the manager", async ({
  browser,
}, info) => {
  const { username, code } = await createUsernameAccount("Thầy Tâm (giả lập)", [
    { role: "teacher", branch: B1 },
  ]);
  const ctx = await browser.newContext({ viewport: info.project.use.viewport ?? undefined });
  const p = await ctx.newPage();
  await activateWithCode(p, username, code);
  await expect(p.getByRole("heading", { level: 1, name: "Hôm nay" })).toBeVisible({ timeout: 20_000 });
  await ctx.close();
  await owner.goto("/nhan-su");
  await owner.getByLabel("Tìm theo tên, email hoặc tên đăng nhập").fill("Thầy Tâm");
  await owner.getByRole("button", { name: "Tìm" }).click();
  await owner.getByRole("list", { name: "Danh sách nhân sự" }).getByRole("link").first().click();
  await expect(owner.getByRole("heading", { level: 1, name: "Thầy Tâm (giả lập)" })).toBeVisible();
  await owner.getByRole("button", { name: "Thêm vai trò" }).click();
  await owner.getByRole("combobox", { name: "Vai trò" }).selectOption("branch_manager");
  await owner.getByRole("combobox", { name: "Chi nhánh" }).selectOption({ label: B2 });
  await owner.getByRole("button", { name: "Thêm vai trò" }).click();
  await expect(owner.getByText("Đã thêm vai trò.")).toBeVisible({ timeout: 15_000 });
  await owner.goto("/chi-nhanh");
  await expect(owner.getByRole("main")).toContainText("Thầy Tâm (giả lập)");
  await expectNoA11yViolations(owner);
});

test("US5: owner exports administrative data and downloads it in the browser (FR-039, FR-031)", async ({
  browser,
}, info) => {
  await owner.goto("/cai-dat/xuat-du-lieu");
  await expect(owner.getByRole("heading", { level: 1, name: "Xuất dữ liệu" })).toBeVisible();
  await owner.getByRole("button", { name: "Tạo tệp" }).click();
  // Step-up may be requested (the owner authenticated a while ago in this run).
  const reauth = owner.getByRole("dialog", { name: "Xác nhận lại để tiếp tục" });
  if (await reauth.isVisible().catch(() => false)) throw new Error("unexpected reauth in this run");
  await expect(owner.getByText("Sẵn sàng").first()).toBeVisible({ timeout: 30_000 });
  const [download] = await Promise.all([
    owner.waitForEvent("download"),
    owner
      .getByRole("link", { name: /Tải về/ })
      .first()
      .click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^xuat-du-lieu-org_admin-\d{4}-\d{2}-\d{2}\.(csv|xlsx)$/);
  const path = await download.path();
  expect(path).toBeTruthy();
  // The same link opened by a different person (fresh browser, no session) does not return the file.
  const url = download.url();
  const ctx = await browser.newContext({ viewport: info.project.use.viewport ?? undefined });
  const other = await ctx.newPage();
  const res = await other.goto(url.replace(/^https?:\/\/[^/]+/, ""));
  expect(res?.status()).toBe(401);
  await ctx.close();
});
