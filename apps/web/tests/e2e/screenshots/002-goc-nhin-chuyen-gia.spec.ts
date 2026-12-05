import { expect, test } from "@playwright/test";
import { BAO_ID, signInAs, STUDENT_SPECIALIST } from "../students-support";
import { shot } from "./shot";

// T187 (một phần) — nhóm "goc-nhin-chuyen-gia": góc nhìn chuyên gia trong tab Tổng quan.
const G = "goc-nhin-chuyen-gia";

test("chuyên gia: tổng quan để lập kế hoạch", async ({ page }, info) => {
  await signInAs(page, STUDENT_SPECIALIST);
  await page.goto(`/hoc-sinh/${BAO_ID}`);
  await expect(page.getByText("6/9 lĩnh vực có thông tin")).toBeVisible();
  await shot(page, info, G, "01-goc-nhin-chuyen-gia", { full: true });

  for (const part of [
    "Đánh giá giáo dục đã có",
    "Hồ sơ khám (chỉ thông tin chung)",
    "Mong muốn của gia đình",
    "Hoạt động và phương pháp đã áp dụng",
  ])
    await page.getByText(part, { exact: true }).click();
  await page.getByText("Hồ sơ phát triển 9 lĩnh vực").click();
  await expect(page.getByText("Lịch trình trực quan bằng hình ảnh")).toBeVisible();
  await page.getByText("Mong muốn của gia đình").scrollIntoViewIfNeeded();
  await shot(page, info, G, "02-mo-danh-gia-gia-dinh-phuong-phap", { full: true });
});
