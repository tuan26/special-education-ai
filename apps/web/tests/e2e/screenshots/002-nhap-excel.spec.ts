import { expect, test } from "@playwright/test";
import { signInAs, STUDENT_OWNER } from "../students-support";
import { shot } from "./shot";

// T188 (một phần) — nhóm "nhap-excel": tải mẫu, tải tệp, ghép cột, xem trước có dòng/trường bị từ chối.
const G = "nhap-excel";

test("nhập Excel bước 1–4", async ({ page }, info) => {
  await signInAs(page, STUDENT_OWNER);
  await page.goto("/hoc-sinh/nhap-du-lieu");
  await expect(page.getByRole("link", { name: "Tải tệp mẫu" })).toBeVisible();
  await shot(page, info, G, "01-tai-mau");

  await page.getByRole("button", { name: "Tôi đã có tệp" }).click();
  await page.getByLabel("Tệp danh sách").setInputFiles({
    name: "danh-sach-tre-gia-lap.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Họ tên trẻ;Ngày sinh\nNguyễn An Khang (GIẢ LẬP);12/04/2020\n"),
  });
  await shot(page, info, G, "02-tai-tep-len");

  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(page.getByRole("heading", { name: "Ghép cột trong tệp với thông tin trẻ" })).toBeVisible();
  await shot(page, info, G, "03-ghep-cot", { full: true });

  await page.getByRole("button", { name: "Kiểm tra dữ liệu" }).click();
  await expect(page.getByRole("heading", { name: "Xem trước trước khi nhập" })).toBeVisible();
  await shot(page, info, G, "04-xem-truoc-tu-choi", { full: true });
});
