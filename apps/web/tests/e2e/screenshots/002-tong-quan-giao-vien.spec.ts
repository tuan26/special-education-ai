import { expect, test } from "@playwright/test";
import { BAO_ID, signInAs, STUDENT_OWNER, STUDENT_TEACHER } from "../students-support";
import { shot } from "./shot";

// T184 — nhóm "tong-quan-giao-vien": danh sách của giáo viên, thẻ trẻ một màn hình, phân công.
const G = "tong-quan-giao-vien";

test("giáo viên: danh sách và thẻ trẻ", async ({ page }, info) => {
  await signInAs(page, STUDENT_TEACHER);
  await page.goto("/hoc-sinh");
  await expect(page.getByRole("heading", { name: /\d+ trẻ/ })).toBeVisible();
  await shot(page, info, G, "01-hoc-sinh-cua-toi");

  await page.getByRole("link", { name: /Trần Gia Bảo/ }).click();
  await expect(page.getByRole("region", { name: /Lưu ý an toàn/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Người phụ trách" })).toBeVisible();
  await shot(page, info, G, "02-the-tre-giao-vien", { full: true });
});

test("quản lý: phân công giáo viên/chuyên gia", async ({ page }, info) => {
  await signInAs(page, STUDENT_OWNER);
  await page.goto(`/hoc-sinh/${BAO_ID}/phan-cong`);
  await expect(page.getByRole("heading", { name: "Đang phụ trách" })).toBeVisible();
  await page.getByLabel("Vai trò phụ trách").selectOption({ label: "Chuyên gia tư vấn" });
  await page
    .getByLabel("Người phụ trách", { exact: true })
    .selectOption("00000000-0000-7002-8000-000000000812");
  await shot(page, info, G, "03-phan-cong", { full: true });

  await page.getByRole("button", { name: /^Kết thúc Cô Mai Anh/ }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.waitForTimeout(300);
  await shot(page, info, G, "04-ket-thuc-phan-cong-xac-nhan", { dialog: true });
});
