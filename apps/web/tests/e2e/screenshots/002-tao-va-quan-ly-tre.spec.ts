import { expect, test } from "@playwright/test";
import { BAO_ID, signInAs, STUDENT_MANAGER, STUDENT_OWNER } from "../students-support";
import { shot } from "./shot";

// T183 — nhóm "tao-va-quan-ly-tre": danh sách/quản lý, tạo trẻ 3 bước + nháp, chi tiết Tổng quan, tab Người giám hộ.
const G = "tao-va-quan-ly-tre";

test("danh sách, tạo hồ sơ, chi tiết", async ({ page }, info) => {
  await signInAs(page, STUDENT_OWNER);
  await page.goto("/hoc-sinh");
  await expect(page.getByRole("heading", { name: "13 trẻ" })).toBeVisible();
  await shot(page, info, G, "01-danh-sach-quan-ly", { full: true });

  await page.getByRole("button", { name: "Thiếu thông tin", exact: true }).click();
  await expect(page.getByRole("button", { name: "Thiếu thông tin", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.waitForTimeout(400);
  await shot(page, info, G, "02-loc-thieu-thong-tin");

  await page.goto("/hoc-sinh/tao-moi");
  await page.getByLabel("Họ và tên trẻ (bắt buộc)").fill("Nguyễn Hoàng Phúc");
  await page.getByLabel("Ngày sinh (bắt buộc)").fill("2021-04-18");
  await page
    .getByLabel("Chi nhánh (bắt buộc)")
    .selectOption({ label: "CN001 — Chi nhánh Hoa Sen (GIẢ LẬP)" });
  await page.getByRole("button", { name: "Lưu nháp" }).click();
  await expect(page.getByText(/Đã lưu nháp lúc/)).toBeVisible();
  await shot(page, info, G, "03-tao-buoc-1-thong-tin-tre", { full: true });

  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(page.getByText("Bước 2/3: Người giám hộ")).toBeVisible();
  await shot(page, info, G, "04-tao-buoc-2-nguoi-giam-ho", { full: true });

  await page.getByRole("button", { name: "Bổ sung sau" }).click();
  await expect(page.getByText("Bước 3/3: Xem lại")).toBeVisible();
  await shot(page, info, G, "05-tao-buoc-3-xem-lai", { full: true });
  await page.getByRole("button", { name: "Lưu hồ sơ" }).click();
  await expect(page.getByText(/Đã tạo hồ sơ Nguyễn Hoàng Phúc/)).toBeVisible();
  await shot(page, info, G, "05b-tao-thanh-cong");

  await page.goto(`/hoc-sinh/${BAO_ID}`);
  await expect(page.getByRole("region", { name: /Lưu ý an toàn/ })).toBeVisible();
  await expect(page.getByText(/Hồ sơ đủ 8\/8 nhóm|Hồ sơ đầy đủ/).first()).toBeVisible();
  await shot(page, info, G, "06-chi-tiet-tong-quan-quan-ly", { full: true });

  await page.goto(`/hoc-sinh/${BAO_ID}?tab=nguoi-giam-ho`);
  await expect(page.getByText(/Đã xác minh ngày/)).toBeVisible();
  await shot(page, info, G, "07-tab-nguoi-giam-ho", { full: true });
});

test("quản lý chi nhánh và các trạng thái màn hình", async ({ page }, info) => {
  await signInAs(page, STUDENT_MANAGER);
  await page.goto("/hoc-sinh");
  await expect(page.getByRole("heading", { name: /^\d+ trẻ$/ })).toBeVisible();
  await shot(page, info, G, "08-danh-sach-quan-ly-chi-nhanh");

  await signInAs(page, STUDENT_OWNER);
  await page.goto("/hoc-sinh?gia-lap=cho");
  await page.waitForTimeout(600);
  await shot(page, info, G, "09-trang-thai-dang-tai");
  await page.goto("/hoc-sinh?gia-lap=loi");
  await expect(page.getByRole("button", { name: "Thử lại" })).toBeVisible();
  await shot(page, info, G, "10-trang-thai-loi");
  await page.goto("/hoc-sinh?gia-lap=rong");
  await expect(page.getByText("Chưa có hồ sơ trẻ nào")).toBeVisible();
  await shot(page, info, G, "11-trang-thai-rong");
});
