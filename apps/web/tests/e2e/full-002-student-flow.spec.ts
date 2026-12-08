import { expect, test, type Browser, type Page } from "@playwright/test";
import { psql, SEED_USERS, stateFile, type SeedUser } from "../full/seed-002";

// T161 — TC-19, FULL STACK on a 360 px phone (real web, API, worker, PostgreSQL; synthetic seed, GIẢ LẬP):
// branch manager creates a child → verifies the guardian + records consent in one intake step → assigns the lead
// teacher and lead specialist → the teacher opens the child card from "Học sinh" (≤ 2 taps) and adds an interest →
// the specialist adds an external record; a SECOND person (owner, with a reason) verifies it; the specialist shares a
// recommendation → the teacher sees it → the timeline shows the whole story. Run with playwright.full-002.config.ts.
// Every step goes through the web UI only (Lane H): no API shortcut, no SQL besides reading staff display names.
test.describe.configure({ mode: "serial" });
test.skip(({ viewport }) => (viewport?.width ?? 0) > 400, "TC-19 is specified on a 360 px phone");

const CHILD = `Lý Gia Hân E2E ${Date.now().toString(36)} (GIẢ LẬP)`;
const GUARDIAN = "Mẹ Lý E2E (GIẢ LẬP)";
const INTEREST = "Thích tô màu bằng ngón tay (GIẢ LẬP)";
const FACILITY = "Phòng khám Nhi Mẫu E2E (GIẢ LẬP)";
const SHARED = "Cho trẻ nghỉ ngắn 2 phút giữa các hoạt động (GIẢ LẬP)";
let childId = "";

async function open(browser: Browser, user: SeedUser): Promise<Page> {
  const ctx = await browser.newContext({
    storageState: stateFile(user),
    viewport: { width: 360, height: 780 },
    isMobile: true,
    hasTouch: true,
    locale: "vi-VN",
    timezoneId: "Asia/Ho_Chi_Minh",
  });
  return ctx.newPage();
}
const staffName = (email: string) => psql(`SELECT display_name FROM users WHERE email = '${email}'`)[0]!;

test("1. manager creates the child with a guardian (3 steps)", async ({ browser }) => {
  const page = await open(browser, "manager");
  await page.goto("/hoc-sinh/tao-moi");
  await page.getByLabel("Họ và tên trẻ (bắt buộc)").fill(CHILD);
  await page.getByLabel("Ngày sinh (bắt buộc)").fill("2021-02-14");
  const branch = page.getByLabel("Chi nhánh (bắt buộc)");
  if (await branch.isEditable().catch(() => false))
    // Options read "CNnnn — name" since FR-078a (T192): pick by the visible name.
    await branch
      .selectOption({
        value:
          (await branch.locator("option", { hasText: "Cơ sở Hoàn Kiếm" }).first().getAttribute("value")) ??
          "",
      })
      .catch(() => undefined);
  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(page.getByText("Bước 2/3")).toBeVisible();
  await page.getByLabel("Họ tên người giám hộ").fill(GUARDIAN);
  await page.getByLabel("Số điện thoại").fill("0900111222");
  await page.getByLabel("Quan hệ với trẻ").selectOption({ label: "Mẹ" });
  await page.getByLabel(/Người này có quyền đồng ý thay trẻ/).check();
  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(page.getByText("Bước 3/3")).toBeVisible();
  await expect(page.getByText(/Có quyền đồng ý thay trẻ · Được liên hệ/)).toBeVisible();
  await page.getByRole("button", { name: "Lưu hồ sơ" }).click();
  await expect(page.getByText(/Đã tạo hồ sơ .* \(mã /)).toBeVisible({ timeout: 15_000 });
  await page
    .getByRole("link", { name: "Mở hồ sơ" })
    .or(page.getByRole("button", { name: "Mở hồ sơ" }))
    .click();
  await page.waitForURL(/\/hoc-sinh\/[0-9a-f-]{36}/);
  childId = page.url().match(/hoc-sinh\/([0-9a-f-]{36})/)![1]!;
  await expect(page.getByText("Đang tiếp nhận").first()).toBeVisible();
  await page.context().close();
});

test("2. manager verifies the relationship and records consent in one intake step", async ({ browser }) => {
  const page = await open(browser, "manager");
  await page.goto(`/hoc-sinh/${childId}?tab=nguoi-giam-ho`);
  await expect(page.getByText("Có quyền đồng ý thay trẻ")).toBeVisible();
  // The guardian card edits the relationship with the read model's version (two saves in a row: optimistic lock).
  for (const contact of [false, true]) {
    await page.getByRole("button", { name: "Sửa quan hệ" }).click();
    const edit = page.getByRole("dialog").or(page.getByRole("alertdialog"));
    await edit.getByLabel("Trung tâm được liên hệ với người này").setChecked(contact);
    await edit.getByRole("button", { name: "Lưu thay đổi" }).click();
    await expect(page.getByText("Đã lưu thay đổi quan hệ giám hộ.")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("· Không liên hệ")).toHaveCount(contact ? 0 : 1);
  }
  await page.getByRole("button", { name: "Xác minh và ghi đồng ý" }).click();
  const dialog = page.getByRole("dialog").or(page.getByRole("alertdialog"));
  await dialog.getByLabel("Gặp trực tiếp, đối chiếu bản gốc giấy tờ").check();
  await dialog.getByLabel("Giấy khai sinh của trẻ").check();
  await dialog.getByLabel("Giấy tờ tùy thân của người giám hộ").check();
  await dialog.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(dialog.getByText("Bước 2/2 · Ghi đồng ý").first()).toBeVisible();
  for (const purpose of ["Hồ sơ giáo dục", "Hồ sơ khám, sức khỏe"])
    await dialog.getByRole("combobox", { name: purpose }).selectOption({ label: "Đồng ý" });
  await dialog.getByRole("button", { name: "Xác minh và lưu đồng ý" }).click();
  await expect(page.getByText("Đã xác minh quan hệ và ghi nhận đồng ý.")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Đã xác minh").first()).toBeVisible();
  await page.context().close();
});

test("3. manager assigns the lead teacher and the lead specialist", async ({ browser }) => {
  const page = await open(browser, "manager");
  for (const [role, email] of [
    ["Giáo viên chính", SEED_USERS.teacher],
    ["Chuyên gia chính", SEED_USERS.specialist],
  ] as const) {
    await page.goto(`/hoc-sinh/${childId}/phan-cong`);
    await page.getByLabel("Vai trò phụ trách").selectOption({ label: role });
    const person = page.getByRole("combobox", { name: "Người phụ trách", exact: true });
    const name = staffName(email);
    const option = person
      .locator("option")
      .filter({ hasText: new RegExp(`^${name.replace(/[()]/g, "\\$&")} —`) });
    await expect(option).toHaveCount(1);
    await person.selectOption({ label: (await option.textContent())!.trim() });
    await page.getByRole("button", { name: "Phân công", exact: true }).click();
    await expect(
      page.getByRole("region", { name: "Đang phụ trách" }).getByText(`${role} · Từ`, { exact: false }),
    ).toBeVisible();
  }
  await page.context().close();
});

test("4. teacher reaches the child card in ≤ 2 taps and adds an interest", async ({ browser }) => {
  const page = await open(browser, "teacher");
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Điều hướng chính" })
    .locator("visible=true")
    .getByRole("link", { name: /Học sinh/ })
    .first()
    .click(); // tap 1
  await page.getByRole("link", { name: new RegExp(CHILD.replace(/[()]/g, "\\$&")) }).click(); // tap 2
  await expect(page.getByRole("region", { name: /Lưu ý an toàn/ })).toBeVisible();
  await expect(page.getByText("Người phụ trách")).toBeVisible();
  await expect(page.getByText("Người giám hộ", { exact: true })).toHaveCount(0); // no family tab for teachers
  await page.getByRole("tab", { name: "Điểm mạnh và nhu cầu hỗ trợ" }).click();
  await page.getByRole("button", { name: "Thêm ghi nhận nhanh" }).click();
  const sheet = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await sheet.getByRole("button", { name: "Sở thích", exact: true }).click();
  await sheet.getByLabel("Nội dung").fill(INTEREST);
  await sheet.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(page.getByText(INTEREST).first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("tab", { name: "Tổng quan" }).click();
  await expect(page.getByText(INTEREST).first()).toBeVisible();
  await page.context().close();
});

test("5. specialist adds an external record; owner (second person, with a reason) verifies it", async ({
  browser,
}) => {
  const sp = await open(browser, "specialist");
  await sp.goto(`/hoc-sinh/${childId}?tab=ho-so-kham`);
  await sp.getByRole("button", { name: "Thêm hồ sơ khám" }).click();
  const form = sp.getByRole("form", { name: "Thêm hồ sơ khám" });
  await form.getByLabel("Loại hồ sơ").selectOption({ label: "Đánh giá phát triển" });
  await form.getByLabel("Tên cơ sở").fill(FACILITY);
  await form.getByLabel("Loại cơ sở").selectOption({ label: "Phòng khám" });
  await form.getByLabel("Ngày khám").fill("2026-11-20");
  await form.getByLabel("Nguồn tài liệu").selectOption({ label: "Người giám hộ cung cấp" });
  await form.getByRole("button", { name: "Tiếp tục" }).click();
  await form.getByLabel("Kết quả (chép nguyên văn)").fill("Kết quả chép nguyên văn E2E (GIẢ LẬP)");
  await form.getByLabel(/Khuyến nghị của cơ sở/).fill("Khuyến nghị gốc của cơ sở E2E (GIẢ LẬP)");
  // Attach the scanned document: upload, wait for the (fake) malware scan, then pick it.
  await form.getByLabel(/Tệp \(PDF, ảnh/).setInputFiles({
    name: "phieu-kham-e2e-gia-lap.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"),
  });
  await form.getByRole("button", { name: "Tải tài liệu lên" }).click();
  const doc = form.getByRole("checkbox", { name: "phieu-kham-e2e-gia-lap.pdf" });
  await expect(async () => {
    await form.getByRole("button", { name: "Làm mới danh sách" }).click();
    await expect(doc).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await doc.check();
  await form.getByRole("button", { name: "Lưu hồ sơ khám" }).click();
  await expect(sp.getByText(/Đã thêm hồ sơ khám/)).toBeVisible({ timeout: 15_000 });
  // Second-person rule: the author is not offered the verification.
  await sp.getByRole("button", { name: "Xem", exact: true }).first().click();
  await expect(sp.getByText("Kết quả chép nguyên văn E2E (GIẢ LẬP)")).toBeVisible();
  await expect(sp.getByRole("button", { name: "Xác minh (đã đối chiếu bản gốc)" })).toHaveCount(0);
  await expect(sp.getByText(FACILITY).first()).toBeVisible({ timeout: 15_000 });
  await expect(sp.getByText("Chờ xác minh").first()).toBeVisible();
  await sp.context().close();

  const owner = await open(browser, "owner");
  await owner.goto(`/hoc-sinh/${childId}?tab=ho-so-kham`);
  await owner.getByRole("button", { name: "Mở nội dung có lý do" }).click();
  const dlg = owner.getByRole("alertdialog").or(owner.getByRole("dialog"));
  await dlg.getByLabel("Lý do").selectOption({ label: "Xác minh hồ sơ" });
  await dlg.getByLabel("Ghi chú (10–200 ký tự)").fill("Đối chiếu bản gốc do phụ huynh mang tới (GIẢ LẬP)");
  await dlg.getByRole("button", { name: "Mở nội dung có lý do" }).click();
  await expect(owner.getByText(/Đang mở đến/)).toBeVisible({ timeout: 15_000 });
  await owner.getByRole("button", { name: "Xem", exact: true }).first().click();
  await expect(owner.getByText("Kết quả chép nguyên văn E2E (GIẢ LẬP)")).toBeVisible(); // content, verbatim
  await owner.getByRole("button", { name: "Xác minh (đã đối chiếu bản gốc)" }).first().click();
  await expect(owner.getByText("Đã xác minh").first()).toBeVisible({ timeout: 15_000 });
  await owner.context().close();
});

test("6. specialist shares a recommendation; the teacher sees it", async ({ browser }) => {
  const sp = await open(browser, "specialist");
  await sp.goto(`/hoc-sinh/${childId}?tab=ho-so-kham`);
  await sp.getByRole("button", { name: "Xem", exact: true }).first().click();
  await sp.getByLabel("Câu chữ chia sẻ cho giáo viên").fill(SHARED);
  await sp.getByLabel("Tôi xác nhận câu chữ không làm sai lệch nội dung chuyên môn").check();
  await sp.getByRole("button", { name: "Chia sẻ khuyến nghị cho giáo viên" }).click();
  await expect(sp.getByRole("alert").or(sp.getByRole("status")).first()).toBeVisible({ timeout: 15_000 });
  await sp.context().close();

  const t = await open(browser, "teacher");
  await t.goto(`/hoc-sinh/${childId}`);
  await expect(t.getByText(SHARED)).toBeVisible();
  await expect(t.getByText(new RegExp(`Theo ${FACILITY.replace(/[()]/g, "\\$&")}`))).toBeVisible();
  await expect(t.getByText("Kết quả chép nguyên văn E2E (GIẢ LẬP)")).toHaveCount(0); // never S3 content
  await t.context().close();
});

test("7. the timeline tells the story without content", async ({ browser }) => {
  const page = await open(browser, "manager");
  await page.goto(`/hoc-sinh/${childId}?tab=lich-su`);
  const main = page.locator("main");
  await expect(main.getByText(/Tạo hồ sơ|Bắt đầu tiếp nhận|hồ sơ được tạo/i).first()).toBeVisible({
    timeout: 15_000,
  });
  const text = await main.innerText();
  expect(text).not.toContain("Kết quả chép nguyên văn E2E");
  expect(text).not.toMatch(/\b(S[0-3]|M[1-5]|N[1-6])\b/);
  await page.context().close();
});
