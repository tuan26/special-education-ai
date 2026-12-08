import { expect, test } from "@playwright/test";
import { signInAs, STUDENT_OWNER } from "../students-support";
import { shot } from "./shot";

// T197 — nhóm "nguoi-giam-ho": tab Người giám hộ đầy đủ (thêm/tìm, xác minh, hạn chế, lịch sử thay đổi).
// Dữ liệu GIẢ LẬP (mock #1).
const G = "nguoi-giam-ho";
const BAO_ID = "00000000-0000-7002-8000-000000000001";
const MANAGER = {
  ...STUDENT_OWNER,
  permissions: [...STUDENT_OWNER.permissions, "guardian.verify_relationship"],
};

test("người giám hộ: thêm, xác minh, lịch sử thay đổi", async ({ page }, info) => {
  await signInAs(page, MANAGER);
  await page.goto(`/hoc-sinh/${BAO_ID}?tab=nguoi-giam-ho`);
  await expect(page.getByRole("button", { name: "Thêm người giám hộ" })).toBeVisible();
  await shot(page, info, G, "01-danh-sach", { full: true });

  await page.getByRole("button", { name: "Thêm người giám hộ" }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByLabel("Tìm theo số điện thoại, email hoặc tên").fill("0900 000 999");
  await dialog.getByRole("button", { name: "Tìm" }).click();
  await expect(dialog.getByText(/Người này đã có trong tổ chức/)).toBeVisible();
  await shot(page, info, G, "02-tim-ngoai-pham-vi", { dialog: true });

  await dialog.getByLabel("Tìm theo số điện thoại, email hoặc tên").fill("0911 222 333");
  await dialog.getByRole("button", { name: "Tìm" }).click();
  await dialog.getByLabel("Họ tên người giám hộ").fill("Dì Hạnh (GIẢ LẬP)");
  await dialog.getByLabel("Quan hệ với trẻ").selectOption("other_caregiver");
  await shot(page, info, G, "03-them-nguoi-moi", { dialog: true });
  await dialog.getByRole("button", { name: "Thêm", exact: true }).click();
  await expect(page.getByText(/Đã thêm Dì Hạnh/)).toBeVisible();

  const hanh = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 3, name: "Dì Hạnh (GIẢ LẬP)" }) });
  await hanh.getByRole("button", { name: "Xác minh quan hệ" }).click();
  await dialog.getByLabel("Giấy khai sinh của trẻ").check();
  await shot(page, info, G, "04-xac-minh", { dialog: true });
  await dialog.getByRole("button", { name: "Xác nhận đã xác minh" }).click();
  await expect(page.getByText(/Đã xác minh quan hệ/)).toBeVisible();

  await hanh.getByText("Lịch sử thay đổi").click();
  await expect(hanh.locator("details li")).toHaveCount(2);
  await hanh.scrollIntoViewIfNeeded();
  await shot(page, info, G, "05-lich-su-thay-doi");
});
