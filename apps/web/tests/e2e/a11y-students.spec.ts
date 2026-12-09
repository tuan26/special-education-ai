import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { pickChildren, stateFile, type SeedUser } from "../full/seed-002";

// T160 (FR-081, SC-008): axe (WCAG 2.2 AA tags) on every Feature 002 screen, per role, at 360 px and 1280 px, against
// the REAL stack seeded with synthetic data (playwright.full-002.config.ts). The same visit scans the rendered text
// for internal codes and raw states (T182 / FR-081a, DOM part). Synthetic data only (GIẢ LẬP).
const INTERNAL_CODE = /\b(S[0-3]|S2F|S3M|M[1-5]|N[1-6]|V[1-3])\b/;
const RAW_STATE =
  /\b(pending|failed|unverified|quarantined|consent_m1|lead_teacher|lead_specialist|not_found|internal_error|consent_required)\b/;

const around = (text: string, re: RegExp) => {
  const m = re.exec(text);
  return m ? text.slice(Math.max(0, m.index - 60), m.index + 40).replace(/\s+/g, " ") : null;
};

async function check(page: Page, screen: string, opts: { dialog?: boolean } = {}) {
  await page.waitForLoadState("networkidle");
  // An open modal hides the page (aria-hidden), so the dialog is checked instead of the page heading.
  const scope = opts.dialog
    ? page.getByRole("dialog").or(page.getByRole("alertdialog"))
    : page.locator("main");
  if (opts.dialog) await expect(scope).toBeVisible();
  else await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const violations = axe.violations.map(
    (v) =>
      `${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(" ")} — ${v.nodes[0]?.failureSummary?.split("\n")[1]?.trim() ?? ""}`,
  );
  expect.soft(violations, `axe ${screen}`).toEqual([]);
  const text = await scope.first().innerText();
  // A screen that only shows its error state is not "checked": fail loudly instead.
  expect
    .soft(text.includes("Đã có lỗi xảy ra") ? text.slice(0, 120) : null, `error state on ${screen}`)
    .toBeNull();
  expect.soft(around(text, INTERNAL_CODE), `internal code on ${screen}`).toBeNull();
  expect.soft(around(text, RAW_STATE), `raw state on ${screen}`).toBeNull();
}

const as = (user: SeedUser) => test.use({ storageState: stateFile(user) });
const TABS = ["tong-quan", "nguoi-giam-ho", "ho-so-kham", "danh-gia", "diem-manh", "lich-su", "tai-lieu"];

test.describe("owner", () => {
  as("owner");
  test("list, create, detail tabs, assignment, transfers, import, data requests, exports", async ({
    page,
  }) => {
    const { specialistChild } = pickChildren();
    await page.goto("/hoc-sinh");
    await check(page, "danh sách (chủ TT)");
    await page.goto("/hoc-sinh/tao-moi");
    await check(page, "tạo hồ sơ bước 1");
    for (const tab of TABS) {
      await page.goto(`/hoc-sinh/${specialistChild}?tab=${tab}`);
      await check(page, `chi tiết tab ${tab} (chủ TT)`);
    }
    await page.goto(`/hoc-sinh/${specialistChild}?tab=ho-so-kham`);
    // The owner's 30-minute reason window may still be open from an earlier spec in this run (e.g. 002-ho-so-kham on
    // the other viewport); close it so this check does not depend on spec order.
    const close = page.getByRole("button", { name: "Đóng nội dung" });
    const open = page.getByRole("button", { name: "Mở nội dung có lý do" });
    await expect(close.or(open).first()).toBeVisible();
    if (await close.isVisible()) await close.click();
    await open.click();
    await check(page, "hộp thoại mở có lý do", { dialog: true });
    await page.keyboard.press("Escape");
    // Lane H: the new create form (US4) and the relationship edit dialog (US3 intake).
    await page.getByRole("button", { name: "Thêm hồ sơ khám" }).click();
    await check(page, "thêm hồ sơ khám bước 1");
    await page.goto(`/hoc-sinh/${specialistChild}?tab=nguoi-giam-ho`);
    await page.getByRole("button", { name: "Ghi nhận đồng ý" }).first().click();
    await check(page, "ghi nhận đồng ý", { dialog: true });
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Sửa quan hệ" }).first().click();
    await check(page, "sửa quan hệ giám hộ", { dialog: true });
    await page.keyboard.press("Escape");
    // Lane I (T197): add-guardian dialog and the change history of a relationship.
    await page.getByRole("button", { name: "Thêm người giám hộ" }).click();
    await check(page, "thêm người giám hộ", { dialog: true });
    await page.keyboard.press("Escape");
    const history = page
      .locator("details")
      .filter({ has: page.locator("summary", { hasText: "Lịch sử thay đổi" }) })
      .first();
    await history.locator("summary").click();
    // Seeded relationships may have no audit trail yet ("Chưa có thay đổi…"); wait until loading ends.
    await expect(history.getByText("Đang tải lịch sử…")).toBeHidden();
    await check(page, "lịch sử thay đổi quan hệ");
    await page.goto(`/hoc-sinh/${specialistChild}/phan-cong`);
    await check(page, "phân công");
    // Lane I (T196): the merge screen, step 1 (pick the duplicate and the kept profile).
    await page.goto(`/hoc-sinh/${specialistChild}/gop-ho-so`);
    await check(page, "gộp hồ sơ bước 1");
    await page.goto(`/hoc-sinh/${specialistChild}?tab=tong-quan`);
    await page.getByRole("button", { name: "Xuất trọn bộ hồ sơ" }).click();
    await check(page, "xuất trọn bộ hồ sơ", { dialog: true });
    await page.keyboard.press("Escape");
    for (const [path, name] of [
      ["/hoc-sinh/chuyen-chi-nhanh", "chuyển chi nhánh"],
      ["/hoc-sinh/nhap-du-lieu", "nhập Excel bước 1"],
      ["/yeu-cau-du-lieu", "sổ yêu cầu dữ liệu"],
      ["/cai-dat/xuat-du-lieu", "xuất dữ liệu"],
    ] as const) {
      await page.goto(path);
      await check(page, name);
    }
    // Lane H (h): at 360 px the data-request filters wrap; every filter stays inside the viewport.
    await page.goto("/yeu-cau-du-lieu");
    const width = page.viewportSize()!.width;
    const filters = page.getByRole("group", { name: "Sổ yêu cầu dữ liệu" }).getByRole("button");
    await expect(filters.first()).toBeVisible();
    for (const box of await filters.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON())))
      expect
        .soft((box as DOMRect).right, "data-request filter inside the viewport")
        .toBeLessThanOrEqual(width);
  });
});

test.describe("branch manager", () => {
  as("manager");
  test("list and child detail", async ({ page }) => {
    const { teacherChild } = pickChildren();
    await page.goto("/hoc-sinh");
    await check(page, "danh sách (quản lý CN)");
    await page.goto(`/hoc-sinh/${teacherChild}?tab=nguoi-giam-ho`);
    await check(page, "người giám hộ (quản lý CN)");
  });
});

test.describe("teacher", () => {
  as("teacher");
  test("my children and the one-screen child card", async ({ page }) => {
    const { teacherChild } = pickChildren();
    await page.goto("/hoc-sinh");
    await check(page, "học sinh của tôi (GV)");
    for (const tab of ["tong-quan", "danh-gia", "diem-manh", "lich-su", "tai-lieu"]) {
      await page.goto(`/hoc-sinh/${teacherChild}?tab=${tab}`);
      await check(page, `thẻ trẻ tab ${tab} (GV)`);
    }
  });
});

test.describe("specialist", () => {
  as("specialist");
  test("specialist overview and records", async ({ page }) => {
    const { specialistChild } = pickChildren();
    for (const tab of TABS) {
      await page.goto(`/hoc-sinh/${specialistChild}?tab=${tab}`);
      await check(page, `chi tiết tab ${tab} (CG)`);
    }
  });
});

test.describe("admin staff", () => {
  as("adminStaff");
  test("list and guardians", async ({ page }) => {
    const { teacherChild } = pickChildren();
    await page.goto("/hoc-sinh");
    await check(page, "danh sách (HC)");
    await page.goto(`/hoc-sinh/${teacherChild}?tab=nguoi-giam-ho`);
    await check(page, "người giám hộ (HC)");
  });
});

test.describe("parent", () => {
  as("parent");
  test("my children", async ({ page }) => {
    await page.goto("/con-cua-toi");
    await check(page, "con của tôi (PH)");
  });
});
