import { expect, test } from "@playwright/test";
import { childWithGuardian } from "../../full/api-002";
import { psql, stateFile } from "../../full/seed-002";
import { shot } from "./shot";

// T185 — nhóm "dong-y-va-yeu-cau-du-lieu" (HỆ THỐNG THẬT, dữ liệu giả lập): xác minh + đồng ý trong một luồng tiếp nhận,
// huy hiệu đồng ý theo mục đích, rút đồng ý (tự tạo mục xử lý), sổ yêu cầu dữ liệu. Chạy với playwright.full-002.config.ts.
const G = "dong-y-va-yeu-cau-du-lieu";
test.use({ storageState: stateFile("manager") });

test("xác minh, đồng ý, rút đồng ý, sổ yêu cầu dữ liệu", async ({ page }, info) => {
  const branch = psql(`SELECT id FROM branches WHERE name = 'Cơ sở Hoàn Kiếm'`)[0]!;
  await page.goto("/hoc-sinh");
  const sid = await childWithGuardian(
    page,
    branch,
    `Đỗ An Nhiên ${info.project.name === "mobile-360" ? "Một" : "Hai"}`,
  );

  await page.goto(`/hoc-sinh/${sid}?tab=nguoi-giam-ho`);
  await expect(page.getByText("Chưa xác minh").first()).toBeVisible();
  await shot(page, info, G, "01-quan-he-chua-xac-minh", { full: true });

  await page.getByRole("button", { name: "Xác minh và ghi đồng ý" }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByLabel("Gặp trực tiếp, đối chiếu bản gốc giấy tờ").check();
  await dialog.getByLabel("Giấy khai sinh của trẻ").check();
  await dialog.getByLabel("Giấy tờ tùy thân của người giám hộ").check();
  await shot(page, info, G, "02-tiep-nhan-buoc-1-xac-minh", { dialog: true });
  await dialog.getByRole("button", { name: "Tiếp tục" }).click();
  for (const purpose of ["Hồ sơ giáo dục", "Hồ sơ khám, sức khỏe", "Ảnh của trẻ"])
    await dialog.getByRole("combobox", { name: purpose }).selectOption({ label: "Đồng ý" });
  await dialog.getByRole("combobox", { name: "Xử lý bằng AI" }).selectOption({ label: "Không đồng ý" });
  await shot(page, info, G, "03-tiep-nhan-buoc-2-dong-y", { dialog: true });
  await dialog.getByRole("button", { name: "Xác minh và lưu đồng ý" }).click();
  await expect(page.getByText("Đã xác minh quan hệ và ghi nhận đồng ý.")).toBeVisible();
  await shot(page, info, G, "04-huy-hieu-dong-y-theo-muc-dich", { full: true });

  await page.getByRole("button", { name: "Ghi nhận rút đồng ý" }).click();
  const w = page.getByRole("alertdialog");
  await w.getByLabel("Ảnh của trẻ").check();
  await w.getByLabel("Tôi đã đọc hậu quả và người giám hộ đã xác nhận rút đồng ý.").check();
  await shot(page, info, G, "05-rut-dong-y-hau-qua", { dialog: true });
  await w.getByRole("button", { name: "Xác nhận rút đồng ý" }).click();
  await expect(page.getByText(/Đã ghi nhận rút đồng ý/)).toBeVisible();
  await shot(page, info, G, "06-sau-rut-dong-y", { full: true });

  await page.getByRole("button", { name: "Ghi nhận yêu cầu" }).click();
  await shot(page, info, G, "07-ghi-nhan-yeu-cau-du-lieu", { dialog: true });
  await page.keyboard.press("Escape");

  await page.goto("/yeu-cau-du-lieu");
  await page
    .getByRole("button", { name: "Đang mở" })
    .or(page.getByRole("tab", { name: "Đang mở" }))
    .first()
    .click();
  await expect(page.getByText(/Đỗ An Nhiên/).first()).toBeVisible();
  await shot(page, info, G, "08-so-yeu-cau-du-lieu", { full: true });
});
