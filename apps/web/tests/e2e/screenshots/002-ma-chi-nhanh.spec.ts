import { expect, test } from "@playwright/test";
import { BRANCHES, json, problem, stubApi } from "../support";
import { signInAs, STUDENT_OWNER } from "../students-support";
import { shot } from "./shot";

// T192 (FR-078a, D-38) — nhóm "ma-chi-nhanh": mã chi nhánh trong danh sách, tìm theo mã, sửa mã (trùng → báo lỗi),
// chuyển chi nhánh hiển thị mã + tên. Dữ liệu giả lập; API chi nhánh được giả lập trong trình duyệt.
const G = "ma-chi-nhanh";
const ITEMS = [
  ...BRANCHES,
  {
    ...BRANCHES[0]!,
    id: "00000000-0000-7000-8000-0000000000b3",
    code: "Q7-HCM",
    name: "Cơ sở Quận 7 (giả lập)",
    address: "Số 7 Đường Mẫu, TP. Hồ Chí Minh (giả lập)",
    managers: [],
    version: 1,
  },
];

test("mã chi nhánh", async ({ page }, info) => {
  await signInAs(page, STUDENT_OWNER);
  await stubApi(page, "GET", "/branches", (r) => r.fulfill(json({ items: ITEMS })));
  await stubApi(page, "PATCH", `/branches/${ITEMS[0]!.id}`, (r) =>
    r.fulfill(problem(409, "branch_code_taken")),
  );
  await page.goto("/chi-nhanh");
  await expect(page.getByText("Q7-HCM").filter({ visible: true }).first()).toBeVisible();
  await shot(page, info, G, "01-danh-sach-co-ma", { full: true });

  await page.getByLabel("Tìm chi nhánh theo mã hoặc tên").fill("q7");
  await expect(page.getByText("Chi nhánh 2 (giả lập)").filter({ visible: true })).toHaveCount(0);
  await shot(page, info, G, "02-tim-theo-ma");
  await page.getByLabel("Tìm chi nhánh theo mã hoặc tên").fill("");

  await page.getByRole("button", { name: "Sửa Chi nhánh 1 (giả lập)" }).filter({ visible: true }).click();
  const dialog = page.getByRole("dialog", { name: "Sửa chi nhánh" });
  await dialog.getByLabel("Mã chi nhánh").fill("Q7-HCM");
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog.getByText("Mã chi nhánh này đã được dùng trong trung tâm.")).toBeVisible();
  await shot(page, info, G, "03-sua-ma-bi-trung", { modal: true });
});

test("chuyển chi nhánh: chọn chi nhánh đích theo mã + tên", async ({ page }, info) => {
  await signInAs(page, STUDENT_OWNER);
  await page.goto("/hoc-sinh/chuyen-chi-nhanh");
  const target = page.getByLabel("Chuyển đến chi nhánh");
  await expect(target.locator("option", { hasText: "CN001 — Chi nhánh Hoa Sen (GIẢ LẬP)" })).toHaveCount(1);
  await page.getByLabel("Trẻ cần chuyển").selectOption({ label: "Châu Gia Hưng" });
  await target.selectOption({ label: "CN002 — Chi nhánh Bình Minh (GIẢ LẬP)" });
  await target.scrollIntoViewIfNeeded();
  await shot(page, info, G, "04-chuyen-chi-nhanh-ma-va-ten");
});
