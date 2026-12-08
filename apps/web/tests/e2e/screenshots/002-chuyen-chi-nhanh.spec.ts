import { expect, test } from "@playwright/test";
import { signInAs, STUDENT_OWNER } from "../students-support";
import { shot } from "./shot";

// T189 — nhóm "chuyen-chi-nhanh": đề nghị, duyệt, cảnh báo chi nhánh ngừng hoạt động.
const G = "chuyen-chi-nhanh";

test("chuyển chi nhánh", async ({ page }, info) => {
  await signInAs(page, STUDENT_OWNER);
  await page.goto("/hoc-sinh/chuyen-chi-nhanh");
  await expect(page.getByText(/đang ở chi nhánh đã ngừng hoạt động/)).toBeVisible();
  await shot(page, info, G, "01-canh-bao-va-de-nghi-cho", { full: true });

  await page.getByLabel("Trẻ cần chuyển").selectOption({ label: "Châu Gia Hưng" });
  await page
    .getByLabel("Chuyển đến chi nhánh")
    .selectOption({ label: "CN001 — Chi nhánh Hoa Sen (GIẢ LẬP)" });
  await page.getByLabel("Lý do").selectOption({ label: "Chi nhánh ngừng hoạt động" });
  await page.getByRole("button", { name: "Gửi đề nghị" }).click();
  await shot(page, info, G, "02-xac-nhan-chuyen", { dialog: true });
  await page.getByRole("alertdialog").getByRole("button", { name: "Xác nhận chuyển" }).click();
  await expect(page.getByText(/Đã chuyển Châu Gia Hưng/)).toBeVisible();

  await page.getByRole("button", { name: "Đồng ý chuyển Đỗ Hải Đăng" }).click();
  await shot(page, info, G, "03-duyet-de-nghi", { dialog: true });
  await page.getByRole("alertdialog").getByRole("button", { name: "Đồng ý chuyển" }).click();
  await expect(page.getByText("Không có đề nghị nào đang chờ.")).toBeVisible();
  await shot(page, info, G, "04-da-chuyen-thanh-cong", { full: true });
});
