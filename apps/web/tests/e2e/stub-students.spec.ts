import { expect, test } from "@playwright/test";
import { expectNoA11yViolations, expectNoHorizontalScroll } from "./support";
import {
  BAO_ID,
  signInAs,
  STUDENT_MANAGER,
  STUDENT_OWNER,
  STUDENT_SPECIALIST,
  STUDENT_TEACHER,
} from "./students-support";

// Feature 002 prototype screens (T053–T055, T065, T066, T119, T136, T181) on 360 px and 1280 px with the synthetic
// adapter. Every screen: axe WCAG 2.2 AA, no sideways scroll, synthetic label visible.

test.describe("manager list (FR-009a)", () => {
  test("search, filters, record status, shortcuts", async ({ page }) => {
    await signInAs(page, STUDENT_OWNER);
    await page.goto("/hoc-sinh");
    await expect(page.getByRole("heading", { level: 1, name: "Học sinh" })).toBeVisible();
    await expect(page.getByText("Bản thử giao diện với dữ liệu giả lập.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "13 trẻ" })).toBeVisible();
    await expect(page.getByTitle("Dữ liệu giả lập, không phải trẻ thật").first()).toBeVisible();
    await expect(page.getByText(/Hồ sơ đủ \d\/8 nhóm/).first()).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectNoA11yViolations(page);

    // Accent-insensitive search from 2 characters.
    await page.getByLabel("Tìm trẻ").fill("gia bao");
    await expect(page.getByRole("heading", { name: "1 trẻ" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Trần Gia Bảo/ })).toBeVisible();
    await page.getByLabel("Tìm trẻ").fill("");

    // Quick filter: not assigned → every row says so.
    await page.getByRole("button", { name: "Chưa phân công", exact: true }).click();
    await expect(page.getByRole("button", { name: "Chưa phân công", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const rows = page.locator("main li");
    await expect(rows.first()).toContainText("Chưa có người phụ trách");
    for (const row of await rows.all()) await expect(row).toContainText("Chưa có người phụ trách");

    // Status filter with nothing matching → empty state with a way out.
    await page.getByLabel("Trạng thái").selectOption({ label: "Tạm nghỉ" });
    await expect(page.getByText("Không có trẻ nào khớp")).toBeVisible();
    await page.getByRole("button", { name: "Bỏ lọc" }).click();
    await expect(page.getByRole("heading", { name: "13 trẻ" })).toBeVisible();
  });
});

test.describe("quick create (FR-082)", () => {
  test("4 required fields, draft, guardian skipped, duplicate warning", async ({ page }) => {
    await signInAs(page, STUDENT_OWNER);
    await page.goto("/hoc-sinh/tao-moi");
    await expect(page.getByText("Bước 1/3: Thông tin trẻ")).toBeVisible();
    await expectNoA11yViolations(page);

    await page.getByRole("button", { name: "Tiếp tục" }).click();
    await expect(page.getByText("Vui lòng nhập họ và tên trẻ.")).toBeVisible();
    await expect(page.getByText("Vui lòng nhập ngày sinh.")).toBeVisible();
    await expect(page.getByText("Vui lòng nhập chi nhánh.")).toBeVisible();

    await page.getByLabel("Họ và tên trẻ (bắt buộc)").fill("Trần Gia Bảo");
    await page.getByLabel("Ngày sinh (bắt buộc)").fill("2020-03-14");
    await page.getByLabel("Chi nhánh (bắt buộc)").selectOption({ label: "Chi nhánh Hoa Sen (GIẢ LẬP)" });
    await page.getByRole("button", { name: "Lưu nháp" }).click();
    await expect(page.getByText(/Đã lưu nháp lúc/)).toBeVisible();
    await page.getByRole("button", { name: "Tiếp tục" }).click();

    await expect(page.getByText("Bước 2/3: Người giám hộ")).toBeVisible();
    await expectNoHorizontalScroll(page);
    await page.getByRole("button", { name: "Bổ sung sau" }).click();

    await expect(page.getByText("Bước 3/3: Xem lại")).toBeVisible();
    await expect(page.getByText("Chưa nhập — bổ sung sau")).toBeVisible();
    await page.getByRole("button", { name: "Lưu hồ sơ" }).click();
    await expect(page.getByText("Có thể trẻ này đã có hồ sơ")).toBeVisible();
    await expectNoA11yViolations(page);
    await page.getByRole("button", { name: "Đây là trẻ khác, vẫn tạo" }).click();
    await expect(page.getByText(/Đã tạo hồ sơ Trần Gia Bảo \(mã HS\d+\)/)).toBeVisible();
  });
});

test.describe("teacher card (FR-083, SC-006)", () => {
  test("from 'Học sinh' to the card in 1 tap; safety notes visible without scrolling", async ({ page }) => {
    await signInAs(page, STUDENT_TEACHER);
    await page.goto("/hoc-sinh");
    await expect(page.getByRole("heading", { level: 1, name: "Học sinh của tôi" })).toBeVisible();
    await expectNoA11yViolations(page);
    await page.getByRole("link", { name: /Trần Gia Bảo/ }).click();

    await expect(page.getByRole("heading", { level: 1, name: /Trần Gia Bảo/ })).toBeVisible();
    const safety = page.getByRole("region", { name: /Lưu ý an toàn/ });
    await expect(safety).toContainText("Dị ứng đậu phộng");
    await expect(safety).toBeInViewport();
    for (const title of [
      "Trẻ thích",
      "Điểm mạnh",
      "Cần hỗ trợ",
      "Cách hỗ trợ đã hiệu quả",
      "Người phụ trách",
    ])
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
    // Tabs the teacher may not open are not rendered at all.
    await expect(page.getByRole("tab", { name: "Tổng quan" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Người giám hộ" })).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "Hồ sơ khám" })).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    await expectNoA11yViolations(page);
  });

  test("a child not assigned to the teacher is 'not found'", async ({ page }) => {
    await signInAs(page, STUDENT_TEACHER);
    await page.goto("/hoc-sinh/00000000-0000-7002-8000-000000000009");
    await expect(page.getByText("Không tìm thấy nội dung này, hoặc bạn không có quyền xem.")).toBeVisible();
  });
});

test.describe("specialist overview (FR-083b)", () => {
  test("9 domains, prior assessments, family wishes, approaches in the Overview tab", async ({ page }) => {
    await signInAs(page, STUDENT_SPECIALIST);
    await page.goto(`/hoc-sinh/${BAO_ID}`);
    await expect(page.getByRole("heading", { name: "Góc nhìn chuyên gia" })).toBeVisible();
    await expect(page.getByText("6/9 lĩnh vực có thông tin")).toBeVisible();
    for (const d of ["Giao tiếp và ngôn ngữ", "Vận động", "Nhu cầu hỗ trợ cảm giác"])
      await expect(page.getByText(d, { exact: true })).toBeVisible();
    await expect(page.getByRole("tab")).toHaveCount(7);
    for (const part of [
      "Chuẩn bị lập kế hoạch IEP",
      "Thông tin còn thiếu",
      "Lịch sử đánh giá",
      "Nguồn dữ liệu",
      "Cập nhật chuyên môn gần đây",
    ])
      await expect(page.getByText(part, { exact: true })).toBeVisible();
    await expect(page.getByText("5/5 mục đã có")).toBeVisible();
    await page.getByText("Mong muốn của gia đình", { exact: true }).click();
    await expect(page.getByText(/tự đi vệ sinh/)).toBeVisible();
    await page.getByText("Hoạt động và phương pháp đã áp dụng", { exact: true }).click();
    await expect(page.getByText("Lịch trình trực quan bằng hình ảnh")).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectNoA11yViolations(page);
  });
});

test.describe("guardians, assignments, import", () => {
  test("guardians tab shows verification state in words", async ({ page }) => {
    await signInAs(page, STUDENT_OWNER);
    await page.goto(`/hoc-sinh/${BAO_ID}?tab=nguoi-giam-ho`);
    await expect(page.getByRole("tab", { name: "Người giám hộ" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText(/Đã xác minh ngày/)).toBeVisible();
    await expect(page.getByText("Chưa xác minh").first()).toBeVisible();
    await expect(page.getByText("Không cung cấp thông tin về trẻ cho người này.")).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectNoA11yViolations(page);
  });

  test("assign and end an assignment with its consequence stated", async ({ page }) => {
    await signInAs(page, STUDENT_OWNER);
    await page.goto(`/hoc-sinh/${BAO_ID}/phan-cong`);
    await expect(page.getByRole("heading", { level: 1, name: "Phân công phụ trách" })).toBeVisible();
    await expectNoA11yViolations(page);
    // Only one lead teacher.
    await page.getByLabel("Người phụ trách", { exact: true }).selectOption({ index: 2 });
    await page.getByRole("button", { name: "Phân công", exact: true }).click();
    await expect(page.getByText(/Trẻ đã có giáo viên chính/)).toBeVisible();
    await page.getByLabel("Vai trò phụ trách").selectOption({ label: "Giáo viên" });
    await page
      .getByLabel("Người phụ trách", { exact: true })
      .selectOption("00000000-0000-7002-8000-000000000802");
    await page.getByRole("button", { name: "Phân công", exact: true }).click();
    await expect(page.getByText("Đã phân công Thầy Quang (GIẢ LẬP).")).toBeVisible();

    await page.getByRole("button", { name: "Kết thúc Thầy Quang (GIẢ LẬP)" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("không còn thấy hồ sơ và thẻ của trẻ");
    await expectNoA11yViolations(page);
    await dialog.getByRole("button", { name: "Kết thúc phân công" }).click();
    await expect(page.getByText("Đã kết thúc phân công của Thầy Quang (GIẢ LẬP).")).toBeVisible();
    await expectNoHorizontalScroll(page);
  });

  test("import: template, upload, mapping, preview with rejected fields and reasons", async ({ page }) => {
    await signInAs(page, STUDENT_OWNER);
    await page.goto("/hoc-sinh/nhap-du-lieu");
    await expect(page.getByRole("link", { name: "Tải tệp mẫu" })).toHaveAttribute("download", /\.csv$/);
    await expectNoA11yViolations(page);
    await page.getByRole("button", { name: "Tôi đã có tệp" }).click();
    await page.getByRole("button", { name: "Tiếp tục" }).click();
    await expect(page.getByText("Vui lòng chọn tệp.")).toBeVisible();
    await page.getByLabel("Tệp danh sách").setInputFiles({
      name: "danh-sach-gia-lap.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("Họ tên trẻ;Ngày sinh\nNguyễn An Khang (GIẢ LẬP);12/04/2020\n"),
    });
    await page.getByRole("button", { name: "Tiếp tục" }).click();
    await expect(page.getByRole("heading", { name: "Ghép cột trong tệp với thông tin trẻ" })).toBeVisible();
    await expectNoA11yViolations(page);
    await page.getByLabel("Ghép cột: Cơ sở").selectOption({ label: "Không nhập cột này" });
    await page.getByRole("button", { name: "Kiểm tra dữ liệu" }).click();
    await expect(page.getByText(/Cần ghép đủ 4 thông tin bắt buộc/).first()).toBeVisible();
    await page.getByLabel("Ghép cột: Cơ sở").selectOption({ label: "Chi nhánh (bắt buộc)" });
    await page.getByRole("button", { name: "Kiểm tra dữ liệu" }).click();

    await expect(page.getByRole("heading", { name: "Xem trước trước khi nhập" })).toBeVisible();
    await expect(
      page.getByText("6 ô sẽ không được nhập vì gia đình chưa đồng ý lưu hồ sơ giáo dục."),
    ).toBeVisible();
    await expect(page.getByText("Không nhập ô “Bé thích”")).toBeVisible();
    await expect(page.getByText("Cột “Ngày sinh”: Ngày không đúng dạng ngày/tháng/năm")).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectNoA11yViolations(page);
  });
});

test.describe("roles, transfers, screen states", () => {
  test("branch manager only sees their branch, with the same tools", async ({ page }) => {
    await signInAs(page, STUDENT_MANAGER);
    await page.goto("/hoc-sinh");
    await expect(page.getByRole("heading", { name: /^\d+ trẻ$/ })).toBeVisible();
    for (const row of await page.locator("main li").all()) await expect(row).toContainText("Hoa Sen");
    await expect(page.getByRole("link", { name: "Chuyển chi nhánh" })).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("transfer: inactive-branch warning, request with consequences, accept pending", async ({ page }) => {
    await signInAs(page, STUDENT_OWNER);
    await page.goto("/hoc-sinh/chuyen-chi-nhanh");
    await expect(
      page.getByText("1 trẻ đang ở chi nhánh đã ngừng hoạt động.", { exact: false }),
    ).toBeVisible();
    await expectNoA11yViolations(page);
    await page.getByRole("button", { name: "Gửi đề nghị" }).click();
    await expect(page.getByText("Vui lòng nhập trẻ cần chuyển.")).toBeVisible();
    await page.getByLabel("Trẻ cần chuyển").selectOption({ label: "Châu Gia Hưng" });
    await expect(page.getByText("Đang ở: Chi nhánh Sao Mai (GIẢ LẬP)")).toBeVisible();
    await page.getByLabel("Chuyển đến chi nhánh").selectOption({ label: "Chi nhánh Hoa Sen (GIẢ LẬP)" });
    await page.getByLabel("Lý do").selectOption({ label: "Chi nhánh ngừng hoạt động" });
    await page.getByRole("button", { name: "Gửi đề nghị" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("Phân công ở chi nhánh cũ kết thúc");
    await expectNoA11yViolations(page);
    await dialog.getByRole("button", { name: "Xác nhận chuyển" }).click();
    await expect(page.getByText("Đã chuyển Châu Gia Hưng sang Chi nhánh Hoa Sen (GIẢ LẬP).")).toBeVisible();
    await expect(page.getByText(/đang ở chi nhánh đã ngừng hoạt động/)).toHaveCount(0);

    await page.getByRole("button", { name: "Đồng ý chuyển Đỗ Hải Đăng" }).click();
    await expect(page.getByRole("alertdialog")).toContainText("Lịch sử theo học vẫn được giữ");
    await page.getByRole("alertdialog").getByRole("button", { name: "Đồng ý chuyển" }).click();
    await expect(page.getByText("Không có đề nghị nào đang chờ.")).toBeVisible();
    await expectNoHorizontalScroll(page);
  });

  test("loading, error and empty states (synthetic ?gia-lap=)", async ({ page }) => {
    await signInAs(page, STUDENT_OWNER);
    await page.goto("/hoc-sinh?gia-lap=cho");
    await expect(page.getByRole("status").filter({ hasText: "Đang tải…" }).first()).toBeAttached();
    await page.goto("/hoc-sinh?gia-lap=loi");
    await expect(page.getByRole("alert").filter({ hasText: "Hệ thống đang gặp sự cố" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Thử lại" })).toBeVisible();
    await expectNoA11yViolations(page);
    await page.goto("/hoc-sinh?gia-lap=rong");
    await expect(page.getByText("Chưa có hồ sơ trẻ nào")).toBeVisible();
    await page.goto(`/hoc-sinh/${BAO_ID}?gia-lap=loi`);
    await expect(page.getByRole("alert").filter({ hasText: "Hệ thống đang gặp sự cố" })).toBeVisible();
    await page.goto(`/hoc-sinh/${BAO_ID}?tab=nguoi-giam-ho&gia-lap=rong`);
    await expect(
      page.getByText("Chưa có hồ sơ trẻ nào").or(page.getByText("Chưa có người giám hộ")),
    ).toBeVisible();
  });
});

test("interactive demo: pick a synthetic role without the API", async ({ page }) => {
  await page.goto("/demo-hoc-sinh");
  await page.getByRole("button", { name: "Giáo viên (Cô Mai Anh)" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Học sinh của tôi" })).toBeVisible();
  await page.goto("/demo-hoc-sinh");
  await expect(page.getByText("Đang dùng thử với vai trò: Giáo viên (Cô Mai Anh)")).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByRole("button", { name: "Chủ trung tâm — thấy mọi chi nhánh" }).click();
  await expect(page.getByRole("heading", { name: "13 trẻ" })).toBeVisible();
});
