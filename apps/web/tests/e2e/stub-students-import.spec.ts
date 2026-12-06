import { expect, test } from "@playwright/test";
import { expectNoA11yViolations, expectNoHorizontalScroll } from "./support";
import { signInAs, STUDENT_OWNER, STUDENT_TEACHER } from "./students-support";

// T137 (US7, FR-056 → FR-063a): import a synthetic 150-row file and undo it, on 360 px and 1280 px, with the
// synthetic adapter (dev/test build only). Every step: axe WCAG 2.2 AA, no sideways scroll. FQ-3: a rejected
// field shows row + column + reason only.
const FILE = {
  name: "danh-sach-150-tre-gia-lap.xlsx",
  mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  buffer: Buffer.from("GIẢ LẬP"),
};

test("import 150 rows: upload, sheet, mapping, preview with fixes and decisions, confirm, result, undo", async ({
  page,
}) => {
  await signInAs(page, STUDENT_OWNER);
  await page.goto("/hoc-sinh/nhap-du-lieu");
  await expect(page.getByRole("heading", { level: 1, name: "Nhập danh sách trẻ từ Excel" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Tải tệp mẫu" })).toHaveAttribute("download", /\.xlsx$/);
  await expectNoA11yViolations(page);

  // Upload: client-side checks first.
  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(page.getByText("Vui lòng chọn tệp.")).toBeVisible();
  await page.getByLabel("Tệp danh sách").setInputFiles({ ...FILE, name: "co-macro.xlsm" });
  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(page.getByText("Chỉ nhận tệp .xlsx hoặc .csv.")).toBeVisible();
  await page.getByLabel("Tệp danh sách").setInputFiles(FILE);
  await page.getByRole("button", { name: "Tiếp tục" }).click();

  // Sheet (the workbook has an instructions sheet too).
  await expect(page.getByRole("heading", { name: "Chọn trang tính có danh sách trẻ" })).toBeVisible();
  await expect(page.getByLabel("Trang tính")).toHaveValue("Danh sách trẻ");
  await page.getByRole("button", { name: "Tiếp tục" }).click();

  // Mapping: diagnosis column refused; S2 column needs a source.
  await expect(page.getByRole("heading", { name: "Ghép cột trong tệp với thông tin trẻ" })).toBeVisible();
  await expect(page.getByText("Cột chẩn đoán/hồ sơ khám: không được nhập từ Excel.")).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByRole("button", { name: "Kiểm tra dữ liệu" }).click();
  await expect(page.getByText("Chọn nguồn cho cột “Sở thích”.")).toBeVisible();
  await page.getByLabel("Nguồn cho cột “Sở thích”").selectOption({ label: "Gia đình cho biết" });
  await page.getByLabel("Ghép cột: Ngày vào học").selectOption({ label: "Không nhập cột này" });
  await page.getByRole("button", { name: "Kiểm tra dữ liệu" }).click();
  await expect(page.getByText(/Cần ghép đủ 4 thông tin bắt buộc/).first()).toBeVisible();
  await page.getByLabel("Ghép cột: Ngày vào học").selectOption({ label: "Ngày bắt đầu học (bắt buộc)" });
  await page.getByRole("button", { name: "Kiểm tra dữ liệu" }).click();

  // Preview: counts, rejected fields without values, row errors with column + reason.
  await expect(page.getByRole("heading", { name: "Xem trước trước khi nhập" })).toBeVisible();
  await expect(page.getByText(/^150 dòng:/)).toBeVisible();
  await expect(
    page.getByText("50 ô sẽ không được nhập vì gia đình chưa đồng ý lưu hồ sơ giáo dục."),
  ).toBeVisible();
  await expect(page.getByText("Không nhập ô “Bé thích”").first()).toBeVisible();
  await expect(page.getByText(/Cột “Ngày sinh”: Ngày sinh không hợp lệ/)).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);

  // Fix a cell → the row is checked again.
  await page.getByLabel("Lọc dòng").selectOption({ label: "Có lỗi" });
  await page.getByRole("button", { name: "Sửa dòng 4" }).click();
  const fix = page.getByRole("alertdialog");
  await fix.getByLabel("Ngày sinh").fill("01/02/2020");
  await expectNoA11yViolations(page);
  await fix.getByRole("button", { name: "Lưu và kiểm tra lại" }).click();
  await expect(page.getByRole("button", { name: "Sửa dòng 4" })).toHaveCount(0);

  // Possible duplicate: never merged automatically; choose "create new".
  await page.getByLabel("Lọc dòng").selectOption({ label: "Có thể trùng" });
  await expect(page.getByText("Giống hồ sơ HS00042 ở Chi nhánh 1")).toBeVisible();
  await page.getByLabel("Cách xử lý dòng 9").selectOption({ label: "Đây là trẻ khác, tạo hồ sơ mới" });
  await expect(page.getByLabel("Cách xử lý dòng 9")).toHaveValue("create_new");

  // Confirm.
  await page.getByRole("button", { name: /^Nhập \d+ dòng$/ }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("Có thể hoàn tác trong 48 giờ");
  await confirm.getByRole("button", { name: /^Nhập \d+ dòng$/ }).click();

  // Result + undo.
  await expect(page.getByRole("heading", { name: "Kết quả nhập" })).toBeVisible();
  await expect(page.getByText("Đã nhập xong một phần")).toBeVisible();
  await expect(page.getByText("Hồ sơ mới")).toBeVisible();
  await expect(page.getByRole("link", { name: "Tải báo cáo lỗi (.csv)" })).toBeVisible();
  await expect(page.getByText(/Có thể hoàn tác đến/)).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);
  await page.getByRole("button", { name: "Hoàn tác lô nhập" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Hoàn tác lô nhập" }).click();
  await expect(page.getByText("Đã hoàn tác lô nhập.")).toBeVisible();
  await expect(page.getByText("Đã hoàn tác", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cần xử lý tay" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Hoàn tác lô nhập" })).toHaveCount(0);
  await expectNoA11yViolations(page);
});

test("a teacher sees a plain no-permission state", async ({ page }) => {
  await signInAs(page, STUDENT_TEACHER);
  await page.goto("/hoc-sinh/nhap-du-lieu");
  await expect(page.getByRole("heading", { name: "Bạn không có quyền nhập danh sách trẻ" })).toBeVisible();
  await expectNoA11yViolations(page);
});
