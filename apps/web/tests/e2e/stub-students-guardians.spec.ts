import { expect, type Page, test } from "@playwright/test";
import { expectNoA11yViolations, expectNoHorizontalScroll } from "./support";
import { signInAs, STUDENT_OWNER, STUDENT_TEACHER } from "./students-support";

// T197 (FR-010 → FR-013, FR-011a): the full Guardians tab with the synthetic adapter, 360 px and 1280 px — add a new
// person (search first; outside the scope only "đã có trong tổ chức"), verify, restrict, end, and read the change
// history (type, who, when). axe WCAG 2.2 AA on the tab and every dialog; no sideways scroll. GIẢ LẬP data.
const BAO_ID = "00000000-0000-7002-8000-000000000001";
const MANAGER = {
  ...STUDENT_OWNER,
  permissions: [...STUDENT_OWNER.permissions, "guardian.verify_relationship"],
};
const card = (page: Page, name: string) =>
  page.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 3, name }) });

test("owner adds, verifies, restricts and ends a guardian relationship; history shows each change", async ({
  page,
}) => {
  await signInAs(page, MANAGER);
  await page.goto(`/hoc-sinh/${BAO_ID}?tab=nguoi-giam-ho`);
  await page.getByRole("button", { name: "Thêm người giám hộ" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByRole("heading", { name: "Thêm người giám hộ cho trẻ" })).toBeVisible();
  await expectNoA11yViolations(page);

  // Outside the scope: only "already in the organization".
  await dialog.getByLabel("Tìm theo số điện thoại, email hoặc tên").fill("0900 000 999");
  await dialog.getByRole("button", { name: "Tìm" }).click();
  await expect(dialog.getByText(/Người này đã có trong tổ chức/)).toBeVisible();

  // Not found → enter the new person (phone prefilled).
  await dialog.getByLabel("Tìm theo số điện thoại, email hoặc tên").fill("0911 222 333");
  await dialog.getByRole("button", { name: "Tìm" }).click();
  await expect(dialog.getByText(/Không tìm thấy người phù hợp/)).toBeVisible();
  await expect(dialog.getByLabel("Số điện thoại", { exact: true })).toHaveValue("0911 222 333");
  await dialog.getByLabel("Họ tên người giám hộ").fill("Dì Hạnh (GIẢ LẬP)");
  await dialog.getByLabel("Quan hệ với trẻ").selectOption("other_caregiver");
  await expect(dialog.getByText(/Quan hệ mới ở trạng thái Chưa xác minh/)).toBeVisible();
  await expectNoHorizontalScroll(page);
  await dialog.getByRole("button", { name: "Thêm", exact: true }).click();
  await expect(page.getByText("Đã thêm Dì Hạnh (GIẢ LẬP). Quan hệ chưa xác minh.")).toBeVisible();

  // Verify the new relationship (the intake flow's verification step).
  const hanh = card(page, "Dì Hạnh (GIẢ LẬP)");
  await hanh.getByRole("button", { name: "Xác minh quan hệ" }).click();
  await expect(dialog.getByRole("heading", { name: "Xác minh quan hệ giám hộ" })).toBeVisible();
  await dialog.getByRole("button", { name: "Xác nhận đã xác minh" }).click();
  await expect(dialog.getByText("Chọn ít nhất một loại giấy tờ đã đối chiếu.")).toBeVisible();
  await dialog.getByLabel("Giấy khai sinh của trẻ").check();
  await expectNoA11yViolations(page);
  await dialog.getByRole("button", { name: "Xác nhận đã xác minh" }).click();
  await expect(page.getByText("Đã xác minh quan hệ của Dì Hạnh (GIẢ LẬP).")).toBeVisible();

  // Restrict, then end.
  await hanh.getByRole("button", { name: "Hạn chế" }).click();
  await dialog.getByRole("button", { name: "Hạn chế" }).click();
  await expect(hanh.getByText("Không cung cấp thông tin về trẻ cho người này.")).toBeVisible();
  await hanh.getByRole("button", { name: "Kết thúc quan hệ" }).click();
  await dialog.getByRole("button", { name: "Kết thúc quan hệ" }).click();
  await expect(dialog).toBeHidden();

  // History: type, who, when — newest first, no codes.
  await hanh.getByText("Lịch sử thay đổi").click();
  const lines = hanh.locator("details li");
  await expect(lines).toHaveCount(4);
  await expect(lines.nth(0)).toContainText("Kết thúc quan hệ");
  await expect(lines.nth(3)).toContainText("Thêm quan hệ");
  expect(await hanh.innerText()).not.toMatch(/restricted|ended|other_caregiver|guardian_request/);
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);
});

test("existing guardian found by name in scope; edit keeps working in the prototype", async ({ page }) => {
  await signInAs(page, MANAGER);
  await page.goto(`/hoc-sinh/${BAO_ID}?tab=nguoi-giam-ho`);
  await page.getByRole("button", { name: "Thêm người giám hộ" }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByLabel("Tìm theo số điện thoại, email hoặc tên").fill("tran van nam");
  await dialog.getByRole("button", { name: "Tìm" }).click();
  await dialog.getByRole("button", { name: "Chọn Trần Văn Nam (GIẢ LẬP)" }).click();
  await expect(dialog.getByText("Đã chọn: Trần Văn Nam (GIẢ LẬP)")).toBeVisible();
  await expect(dialog.getByLabel("Họ tên người giám hộ")).toHaveCount(0);
  await dialog.getByLabel("Quan hệ với trẻ").selectOption("father");
  await dialog.getByRole("button", { name: "Thêm", exact: true }).click();
  // Already linked to this child → refused, nothing added.
  await expect(dialog.getByRole("alert")).toBeVisible();
  await page.keyboard.press("Escape");

  const nam = card(page, "Trần Văn Nam (GIẢ LẬP)");
  await nam.getByRole("button", { name: "Sửa quan hệ" }).click();
  await dialog.getByLabel("Trung tâm được liên hệ với người này").uncheck();
  await dialog.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(dialog).toBeHidden();
  await nam.getByText("Lịch sử thay đổi").click();
  await expect(nam.locator("details li").first()).toContainText("Sửa thông tin quan hệ");
});

test("teacher has no guardian management", async ({ page }) => {
  await signInAs(page, STUDENT_TEACHER);
  await page.goto(`/hoc-sinh/${BAO_ID}?tab=nguoi-giam-ho`);
  await expect(page.getByRole("button", { name: "Thêm người giám hộ" })).toHaveCount(0);
});
