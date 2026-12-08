import { expect, test } from "@playwright/test";
import { signInAs, STUDENT_OWNER } from "../students-support";
import { shot } from "./shot";

// T196 — nhóm "gop-ho-so": gộp hồ sơ trùng có xem trước (FR-006a, D-40). Dữ liệu GIẢ LẬP (mock #12 và #14).
const G = "gop-ho-so";
const VI_ID = "00000000-0000-7002-8000-000000000012";
const MERGER = { ...STUDENT_OWNER, permissions: [...STUDENT_OWNER.permissions, "student.merge"] };

test("gộp hồ sơ trùng: chọn, xem trước, xác nhận", async ({ page }, info) => {
  await signInAs(page, MERGER);
  await page.goto(`/hoc-sinh/${VI_ID}/gop-ho-so`);
  await page.getByLabel("Tìm hồ sơ trùng theo tên hoặc mã học sinh").fill("tuong vi");
  await page.getByRole("radio", { name: /Ly Tuong Vi/ }).check();
  await shot(page, info, G, "01-chon-ho-so-trung", { full: true });

  await page.getByRole("button", { name: "Xem trước" }).click();
  await expect(page.getByText("Bước 2/3: Xem trước")).toBeVisible();
  await page.getByRole("group", { name: "Họ và tên" }).getByRole("radio", { name: /^Giữ:/ }).check();
  await page
    .getByRole("group", { name: "Ngày sinh" })
    .getByRole("radio", { name: /Lấy từ hồ sơ bị gộp/ })
    .check();
  await shot(page, info, G, "02-xem-truoc", { full: true });

  await page.getByRole("group", { name: "Ghi chú hành chính" }).getByRole("radio", { name: /^Giữ:/ }).check();
  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(page.getByText("Bước 3/3: Xác nhận")).toBeVisible();
  await shot(page, info, G, "03-xac-nhan", { full: true });

  await page.getByRole("button", { name: "Gộp hồ sơ" }).click();
  await expect(page.getByText(/Đã gộp hồ sơ HS00014/)).toBeVisible();
  await shot(page, info, G, "04-da-gop");
});
