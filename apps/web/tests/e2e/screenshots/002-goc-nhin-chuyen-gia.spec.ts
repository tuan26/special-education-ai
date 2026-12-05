import { expect, test } from "@playwright/test";
import { BAO_ID, signInAs, STUDENT_SPECIALIST } from "../students-support";
import { shot } from "./shot";

// T187 (một phần), T181 — nhóm "goc-nhin-chuyen-gia": góc nhìn chuyên gia trong tab Tổng quan.
const G = "goc-nhin-chuyen-gia";

test("chuyên gia: tổng quan để lập kế hoạch", async ({ page }, info) => {
  await signInAs(page, STUDENT_SPECIALIST);
  await page.goto(`/hoc-sinh/${BAO_ID}`);
  await expect(page.getByText("6/9 lĩnh vực có thông tin")).toBeVisible();
  await shot(page, info, G, "01-goc-nhin-chuyen-gia", { full: true });

  for (const part of [
    "Thông tin còn thiếu",
    "Lịch sử đánh giá",
    "Mong muốn của gia đình",
    "Hoạt động và phương pháp đã áp dụng",
  ])
    await page.getByText(part, { exact: true }).click();
  await page.getByText("Hồ sơ phát triển 9 lĩnh vực").click();
  await page.getByText("Chuẩn bị lập kế hoạch IEP").click();
  await expect(page.getByText("Lịch trình trực quan bằng hình ảnh")).toBeVisible();
  await page.getByText("Lịch sử đánh giá", { exact: true }).scrollIntoViewIfNeeded();
  await shot(page, info, G, "02-mo-danh-gia-gia-dinh-phuong-phap", { full: true });
});

test("chuyên gia: nguồn dữ liệu và cập nhật chuyên môn", async ({ page }, info) => {
  await signInAs(page, STUDENT_SPECIALIST);
  await page.goto(`/hoc-sinh/${BAO_ID}`);
  await expect(page.getByText("6/9 lĩnh vực có thông tin")).toBeVisible();
  await page.getByText("Hồ sơ phát triển 9 lĩnh vực").click();
  await page.getByText("Chuẩn bị lập kế hoạch IEP").click();
  await page.getByText("Nguồn dữ liệu", { exact: true }).click();
  await page.getByText("Cập nhật chuyên môn gần đây", { exact: true }).click();
  await page.getByText("Cập nhật chuyên môn gần đây", { exact: true }).scrollIntoViewIfNeeded();
  await shot(page, info, G, "03-nguon-du-lieu-cap-nhat", { full: true });
});
