import { expect, test } from "@playwright/test";
import { signInAs, STUDENT_OWNER } from "../students-support";
import { shot } from "./shot";

// T188 — nhóm "nhap-excel": 5 bước nhập, xem trước có trường bị từ chối, xác nhận, kết quả, hoàn tác
// (dữ liệu GIẢ LẬP của adapter giả lập).
const G = "nhap-excel";

test("nhập Excel 5 bước và hoàn tác", async ({ page }, info) => {
  await signInAs(page, STUDENT_OWNER);
  await page.goto("/hoc-sinh/nhap-du-lieu");
  await expect(page.getByRole("link", { name: "Tải tệp mẫu" })).toBeVisible();
  await page.getByLabel("Tệp danh sách").setInputFiles({
    name: "danh-sach-tre-gia-lap.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from("GIẢ LẬP"),
  });
  await shot(page, info, G, "01-tai-tep-len", { full: true });

  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(page.getByRole("heading", { name: "Chọn trang tính có danh sách trẻ" })).toBeVisible();
  await shot(page, info, G, "02-chon-trang-tinh");

  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(page.getByRole("heading", { name: "Ghép cột trong tệp với thông tin trẻ" })).toBeVisible();
  await page.getByLabel("Nguồn cho cột “Sở thích”").selectOption({ label: "Gia đình cho biết" });
  await shot(page, info, G, "03-ghep-cot", { full: true });

  await page.getByRole("button", { name: "Kiểm tra dữ liệu" }).click();
  await expect(page.getByRole("heading", { name: "Xem trước trước khi nhập" })).toBeVisible();
  await shot(page, info, G, "04-xem-truoc-tu-choi", { full: true });

  await page.getByRole("button", { name: /^Nhập \d+ dòng$/ }).click();
  await shot(page, info, G, "05-xac-nhan", { dialog: true });
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: /^Nhập \d+ dòng$/ })
    .click();
  await expect(page.getByRole("heading", { name: "Kết quả nhập" })).toBeVisible();
  await shot(page, info, G, "06-ket-qua", { full: true });

  await page.getByRole("button", { name: "Hoàn tác lô nhập" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Hoàn tác lô nhập" }).click();
  await expect(page.getByText("Đã hoàn tác lô nhập.")).toBeVisible();
  await shot(page, info, G, "07-hoan-tac", { full: true });
});
