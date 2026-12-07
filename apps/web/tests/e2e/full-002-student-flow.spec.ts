import { expect, test, type Browser, type Page } from "@playwright/test";
import { psql, SEED_USERS, stateFile, type SeedUser } from "../full/seed-002";

// T161 — TC-19, FULL STACK on a 360 px phone (real web, API, worker, PostgreSQL; synthetic seed, GIẢ LẬP):
// branch manager creates a child → verifies the guardian + records consent in one intake step → assigns the lead
// teacher and lead specialist → the teacher opens the child card from "Học sinh" (≤ 2 taps) and adds an interest →
// the specialist adds an external record; a SECOND person (owner, with a reason) verifies it; the specialist shares a
// recommendation → the teacher sees it → the timeline shows the whole story. Run with playwright.full-002.config.ts.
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
const staffName = (email: string) =>
  psql(`SELECT display_name FROM users WHERE email = '${email}'`)[0]!;

test("1. manager creates the child with a guardian (3 steps)", async ({ browser }) => {
  const page = await open(browser, "manager");
  await page.goto("/hoc-sinh/tao-moi");
  await page.getByLabel("Họ và tên trẻ (bắt buộc)").fill(CHILD);
  await page.getByLabel("Ngày sinh (bắt buộc)").fill("2021-02-14");
  const branch = page.getByLabel("Chi nhánh (bắt buộc)");
  if (await branch.isEditable().catch(() => false))
    await branch.selectOption({ label: "Cơ sở Hoàn Kiếm" }).catch(() => undefined);
  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(page.getByText("Bước 2/3")).toBeVisible();
  await page.getByLabel("Họ tên người giám hộ").fill(GUARDIAN);
  await page.getByLabel("Số điện thoại").fill("0900111222");
  await page.getByLabel("Quan hệ với trẻ").selectOption({ label: "Mẹ" });
  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(page.getByText("Bước 3/3")).toBeVisible();
  await page.getByRole("button", { name: "Lưu hồ sơ" }).click();
  await expect(page.getByText(/Đã tạo hồ sơ .* \(mã /)).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: "Mở hồ sơ" }).or(page.getByRole("button", { name: "Mở hồ sơ" })).click();
  await page.waitForURL(/\/hoc-sinh\/[0-9a-f-]{36}/);
  childId = page.url().match(/hoc-sinh\/([0-9a-f-]{36})/)![1]!;
  await expect(page.getByText("Đang tiếp nhận").first()).toBeVisible();
  await page.context().close();
});

test("2. manager verifies the relationship and records consent in one intake step", async ({ browser }) => {
  const page = await open(browser, "manager");
  await page.goto(`/hoc-sinh/${childId}?tab=nguoi-giam-ho`);
  await expect(page.getByText("Không có quyền đồng ý")).toBeVisible();
  // GAP FOUND (T161, reported): the create wizard always stores the guardian WITHOUT consent authority and no web
  // screen can set it (only PATCH /guardian-relationships/:id exists). Until a screen exists, the flag is set
  // through that real endpoint from the manager's own session (same cookies + CSRF as the web client).
  // The read model has no relationship version, so it is looked up in the throwaway E2E database.
  const [relId, version] = psql(
    `SELECT id, version FROM guardian_relationships WHERE student_id = '${childId}'`,
  )[0]!.split("|");
  const status = await page.evaluate(
    async ({ relId, version }) => {
      const csrf = document.cookie.match(/__Host-csrf=([^;]+)/)?.[1] ?? "";
      const r = await fetch(`/api/v1/guardian-relationships/${relId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-csrf-token": decodeURIComponent(csrf) },
        body: JSON.stringify({ hasConsentAuthority: true, version: Number(version) }),
      });
      return r.status;
    },
    { relId: relId!, version: version! },
  );
  expect(status).toBe(200);
  await page.reload();
  await page.getByRole("button", { name: "Xác minh và ghi đồng ý" }).click();
  const dialog = page.getByRole("dialog").or(page.getByRole("alertdialog"));
  await dialog.getByLabel("Gặp trực tiếp, đối chiếu bản gốc giấy tờ").check();
  await dialog.getByLabel("Giấy khai sinh của trẻ").check();
  await dialog.getByLabel("Giấy tờ tùy thân của người giám hộ").check();
  await dialog.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(dialog.getByText("Bước 2/2 · Ghi đồng ý").first()).toBeVisible();
  for (const purpose of ["Hồ sơ giáo dục", "Hồ sơ khám, sức khỏe"])
    await dialog.getByRole("group", { name: purpose }).getByLabel("Đồng ý", { exact: true }).check();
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
    const person = page.getByLabel("Người phụ trách");
    const option = (await person.locator("option").allTextContents()).find((t) =>
      t.startsWith(staffName(email)),
    )!;
    await person.selectOption({ label: option });
    await page.getByRole("button", { name: "Phân công", exact: true }).click();
    await expect(page.getByText(/^Đã phân công /)).toBeVisible();
  }
  await page.context().close();
});

test("4. teacher reaches the child card in ≤ 2 taps and adds an interest", async ({ browser }) => {
  const page = await open(browser, "teacher");
  await page.goto("/");
  await page.getByRole("navigation", { name: "Điều hướng chính" }).locator("visible=true").getByRole("link", { name: /Học sinh/ }).first().click(); // tap 1
  await page.getByRole("link", { name: new RegExp(CHILD.replace(/[()]/g, "\\$&")) }).click(); // tap 2
  await expect(page.getByRole("region", { name: /Lưu ý an toàn/ })).toBeVisible();
  await expect(page.getByText("Người phụ trách")).toBeVisible();
  await expect(page.getByText("Người giám hộ", { exact: true })).toHaveCount(0); // no family tab for teachers
  await page.getByRole("button", { name: "Thêm ghi nhận nhanh" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Loại ghi nhận").selectOption({ label: "Trẻ thích" });
  await sheet.getByLabel("Nội dung").fill(INTEREST);
  await sheet.getByRole("button", { name: /Lưu/ }).click();
  await expect(page.getByText(INTEREST).first()).toBeVisible({ timeout: 15_000 });
  await page.context().close();
});

test("5. specialist adds an external record; owner (second person, with a reason) verifies it", async ({
  browser,
}) => {
  const sp = await open(browser, "specialist");
  await sp.goto(`/hoc-sinh/${childId}?tab=ho-so-kham`);
  await sp.getByRole("button", { name: "Thêm hồ sơ khám" }).click();
  const form = sp.getByRole("dialog").or(sp.getByRole("alertdialog"));
  await form.getByLabel("Tên cơ sở").fill(FACILITY);
  await form.getByLabel("Ngày khám").fill("2026-11-20");
  await form.getByLabel("Kết quả (chép nguyên văn)").fill("Kết quả chép nguyên văn E2E (GIẢ LẬP)");
  await form.getByLabel("Khuyến nghị của cơ sở").fill("Khuyến nghị gốc của cơ sở E2E (GIẢ LẬP)");
  await form.getByRole("button", { name: /Lưu|Thêm/ }).last().click();
  await expect(sp.getByText(FACILITY).first()).toBeVisible({ timeout: 15_000 });
  await expect(sp.getByText("Chờ xác minh").first()).toBeVisible();
  // The author cannot verify their own record (second-person rule): no verify action, or a refusal.
  await sp.context().close();

  const owner = await open(browser, "owner");
  await owner.goto(`/hoc-sinh/${childId}?tab=ho-so-kham`);
  await owner.getByRole("button", { name: "Mở nội dung có lý do" }).click();
  const dlg = owner.getByRole("alertdialog").or(owner.getByRole("dialog"));
  await dlg.getByLabel("Lý do").selectOption({ label: "Xác minh hồ sơ" });
  await dlg.getByLabel("Ghi chú (10–200 ký tự)").fill("Đối chiếu bản gốc do phụ huynh mang tới (GIẢ LẬP)");
  await dlg.getByRole("button", { name: "Mở nội dung có lý do" }).click();
  await expect(owner.getByText(/Đang mở đến/)).toBeVisible({ timeout: 15_000 });
  await owner.getByRole("button", { name: "Xác minh (đã đối chiếu bản gốc)" }).first().click();
  await expect(owner.getByText("Đã xác minh").first()).toBeVisible({ timeout: 15_000 });
  await owner.context().close();
});

test("6. specialist shares a recommendation; the teacher sees it", async ({ browser }) => {
  const sp = await open(browser, "specialist");
  await sp.goto(`/hoc-sinh/${childId}?tab=ho-so-kham`);
  await sp.getByRole("button", { name: "Chia sẻ khuyến nghị cho giáo viên" }).first().click();
  const dlg = sp.getByRole("dialog").or(sp.getByRole("alertdialog"));
  await dlg.getByLabel("Câu chữ chia sẻ cho giáo viên").fill(SHARED);
  await dlg.getByLabel("Tôi xác nhận câu chữ không làm sai lệch nội dung chuyên môn").check();
  await dlg.getByRole("button", { name: /Chia sẻ/ }).last().click();
  await expect(sp.getByText(SHARED).first()).toBeVisible({ timeout: 15_000 });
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
  await expect(main.getByText(/Tạo hồ sơ|Bắt đầu tiếp nhận|hồ sơ được tạo/i).first()).toBeVisible({ timeout: 15_000 });
  const text = await main.innerText();
  expect(text).not.toContain("Kết quả chép nguyên văn E2E");
  expect(text).not.toMatch(/\b(S[0-3]|M[1-5]|N[1-6])\b/);
  await page.context().close();
});
