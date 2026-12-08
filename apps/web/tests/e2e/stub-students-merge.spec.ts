import { expect, test } from "@playwright/test";
import { expectNoA11yViolations, expectNoHorizontalScroll } from "./support";
import { signInAs, STUDENT_OWNER, STUDENT_TEACHER } from "./students-support";

// T196 (FR-006, FR-006a, founder D-40): simple merge screen on 360 px and 1280 px with the synthetic adapter —
// pick the duplicate and the kept profile, easy preview (different / missing / same), a choice for every different
// field, review, confirm. axe WCAG 2.2 AA on every step, no sideways scroll, no technical codes. GIẢ LẬP data.
const VI_ID = "00000000-0000-7002-8000-000000000012";
const MERGER = { ...STUDENT_OWNER, permissions: [...STUDENT_OWNER.permissions, "student.merge"] };

test("owner merges a probable duplicate with a preview and per-field choices", async ({ page }) => {
  await signInAs(page, MERGER);
  await page.goto(`/hoc-sinh/${VI_ID}`);
  await page.getByRole("link", { name: "Gộp hồ sơ trùng" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Gộp hồ sơ trùng" })).toBeVisible();
  await expect(page.getByText("Bước 1/3: Chọn hồ sơ")).toBeVisible();
  await expectNoA11yViolations(page);

  await page.getByRole("button", { name: "Xem trước" }).isDisabled();
  await page.getByLabel("Tìm hồ sơ trùng theo tên hoặc mã học sinh").fill("tuong vi");
  await page.getByRole("radio", { name: /Ly Tuong Vi/ }).check();
  await expect(page.getByRole("radio", { name: /Giữ hồ sơ này: Lý Tường Vi/ })).toBeChecked();
  await expectNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Xem trước" }).click();

  await expect(page.getByText("Bước 2/3: Xem trước")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Thông tin khác nhau — hãy chọn" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Họ và tên" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Ngày sinh" })).toContainText("01/10/2020");
  await expect(page.getByRole("checkbox", { name: /Ngôn ngữ ở nhà: Tiếng Việt/ })).toBeChecked();
  await expect(page.getByRole("heading", { name: "Cần xem xét" })).toBeVisible();
  await expect(page.getByText(/đã phụ trách hồ sơ giữ lại — giữ một/)).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);
  const text = await page.locator("main").innerText();
  expect(text).not.toMatch(/full_name|date_of_birth|home_language|conflict|\bfill\b/);

  // Every different field needs a choice.
  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(page.getByText(/Còn 3 mục khác nhau chưa chọn giá trị/)).toBeVisible();
  await page.getByRole("group", { name: "Họ và tên" }).getByRole("radio", { name: /^Giữ:/ }).check();
  await page
    .getByRole("group", { name: "Ngày sinh" })
    .getByRole("radio", { name: /Lấy từ hồ sơ bị gộp/ })
    .check();
  await page.getByRole("group", { name: "Ghi chú hành chính" }).getByRole("radio", { name: /^Giữ:/ }).check();
  await page.getByRole("checkbox", { name: /Ngôn ngữ ở nhà/ }).uncheck();
  await page.getByRole("button", { name: "Tiếp tục" }).click();

  await expect(page.getByText("Bước 3/3: Xác nhận")).toBeVisible();
  await expect(page.getByText("Lấy từ hồ sơ bị gộp")).toBeVisible();
  await expect(page.getByText("Ngày sinh: 01/10/2020")).toBeVisible();
  await expect(page.getByText("Không bổ sung")).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByLabel("Lý do gộp").selectOption({ label: "Trùng do nhập danh sách" });
  await page.getByRole("button", { name: "Gộp hồ sơ" }).click();
  await expect(page.getByText(/Đã gộp hồ sơ HS00014 vào hồ sơ HS00012/)).toBeVisible();
  await page.getByRole("link", { name: "Mở hồ sơ giữ lại" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Lý Tường Vi/ })).toBeVisible();
});

test("teacher has no merge entry", async ({ page }) => {
  await signInAs(page, STUDENT_TEACHER);
  await page.goto(`/hoc-sinh/00000000-0000-7002-8000-000000000001`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Gộp hồ sơ trùng" })).toHaveCount(0);
});
