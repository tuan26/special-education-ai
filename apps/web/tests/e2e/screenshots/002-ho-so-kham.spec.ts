import { expect, test, type Browser } from "@playwright/test";
import { apiFromPage, assignStaff, childWithGuardian, verifyAndConsent } from "../../full/api-002";
import {
  membershipOf,
  seedBranch,
  seedFormVersion,
  SEED_USERS,
  stateFile,
  type SeedUser,
} from "../../full/seed-002";
import { shot } from "./shot";

// T186 — nhóm "ho-so-kham" (HỆ THỐNG THẬT, dữ liệu giả lập): siêu dữ liệu, mở có lý do, xem nội dung + xác minh bởi người
// thứ hai, chia sẻ khuyến nghị (biên tập), giáo viên thấy bản chia sẻ, tài liệu đang kiểm tra an toàn.
// Hồ sơ khám được tạo qua API thật vì tab chưa có biểu mẫu thêm (đã báo cáo). Chạy với playwright.full-002.config.ts.
const G = "ho-so-kham";
const FACILITY = "Bệnh viện Nhi Mẫu (GIẢ LẬP)";
const SHARED = "Báo trước 1 phút khi chuyển hoạt động, dùng tranh minh họa (GIẢ LẬP)";

async function as(
  browser: Browser,
  user: SeedUser,
  viewport: { width: number; height: number } | null,
  mobile: boolean,
) {
  const ctx = await browser.newContext({
    storageState: stateFile(user),
    viewport: viewport ?? { width: 1280, height: 800 },
    deviceScaleFactor: 2,
    isMobile: mobile,
    hasTouch: mobile,
    locale: "vi-VN",
    timezoneId: "Asia/Ho_Chi_Minh",
  });
  return ctx.newPage();
}

test("hồ sơ khám: siêu dữ liệu, mở có lý do, xác minh, chia sẻ, tài liệu", async ({
  browser,
  viewport,
}, info) => {
  const mobile = info.project.name === "mobile-360";
  const m = await as(browser, "manager", viewport, mobile);
  await m.goto("/hoc-sinh");
  const sid = await childWithGuardian(m, seedBranch(), `Trịnh Minh Khang ${mobile ? "Một" : "Hai"}`);
  await verifyAndConsent(m, sid, seedFormVersion());
  await assignStaff(m, sid, membershipOf(SEED_USERS.specialist), "lead_specialist");
  await assignStaff(m, sid, membershipOf(SEED_USERS.teacher), "lead_teacher");
  await m.context().close();

  const sp = await as(browser, "specialist", viewport, mobile);
  await sp.goto("/hoc-sinh");
  const created = await apiFromPage(sp, "POST", `/api/v1/students/${sid}/external-assessments`, {
    recordType: "developmental_assessment",
    facilityName: FACILITY,
    facilityType: "hospital",
    examinedOn: "2026-10-15",
    providedBy: "guardian",
    content: {
      verbatimResult: "Trẻ chậm phát triển ngôn ngữ biểu đạt so với độ tuổi (chép nguyên văn, GIẢ LẬP).",
      recommendationsOriginal: "Can thiệp ngôn ngữ 2 buổi/tuần; dùng hỗ trợ trực quan (GIẢ LẬP).",
    },
  });
  expect(created.status, created.body).toBe(201);
  await sp.goto(`/hoc-sinh/${sid}?tab=ho-so-kham`);
  await expect(sp.getByText(FACILITY).first()).toBeVisible();
  await shot(sp, info, G, "01-sieu-du-lieu-cho-xac-minh");
  await sp.getByRole("button", { name: "Xem", exact: true }).first().click();
  await expect(sp.getByText(/chép nguyên văn, GIẢ LẬP/).first()).toBeVisible();
  await shot(sp, info, G, "02-chuyen-gia-xem-noi-dung", { full: true });

  const owner = await as(browser, "owner", viewport, mobile);
  await owner.goto(`/hoc-sinh/${sid}?tab=ho-so-kham`);
  await expect(owner.getByText(FACILITY).first()).toBeVisible();
  await shot(owner, info, G, "03-chu-tt-chi-thay-sieu-du-lieu");
  await owner.getByRole("button", { name: "Mở nội dung có lý do" }).click();
  const dlg = owner.getByRole("alertdialog");
  await dlg.getByLabel("Lý do").selectOption({ label: "Xác minh hồ sơ" });
  await dlg.getByLabel("Ghi chú (10–200 ký tự)").fill("Đối chiếu bản gốc phụ huynh mang tới (GIẢ LẬP)");
  await shot(owner, info, G, "04-mo-co-ly-do", { dialog: true });
  await dlg.getByRole("button", { name: "Mở nội dung có lý do" }).click();
  await expect(owner.getByText(/Đang mở đến/)).toBeVisible();
  await owner.getByRole("button", { name: "Xem", exact: true }).first().click();
  await expect(owner.getByRole("button", { name: "Xác minh (đã đối chiếu bản gốc)" })).toBeVisible();
  await shot(owner, info, G, "05-noi-dung-va-xac-minh-nguoi-thu-hai", { full: true });
  await owner.getByRole("button", { name: "Xác minh (đã đối chiếu bản gốc)" }).click();
  await expect(owner.getByText("Đã xác minh").first()).toBeVisible();
  await owner.context().close();

  await sp.goto(`/hoc-sinh/${sid}?tab=ho-so-kham`);
  await sp.getByRole("button", { name: "Xem", exact: true }).first().click();
  await sp.getByLabel("Câu chữ chia sẻ cho giáo viên").fill(SHARED);
  await sp.getByLabel("Tôi xác nhận câu chữ không làm sai lệch nội dung chuyên môn").check();
  await sp.getByLabel("Câu chữ chia sẻ cho giáo viên").scrollIntoViewIfNeeded();
  await shot(sp, info, G, "06-bien-tap-chia-se-khuyen-nghi", { full: true });
  await sp.getByRole("button", { name: "Chia sẻ khuyến nghị cho giáo viên" }).click();
  await expect(sp.getByRole("alert").or(sp.getByRole("status")).first()).toBeVisible();

  await sp.goto(`/hoc-sinh/${sid}?tab=tai-lieu`);
  await sp.getByLabel("Loại tài liệu").selectOption({ label: "Hồ sơ khám" });
  await sp.locator('input[type="file"]').setInputFiles({
    name: "phieu-kham-gia-lap.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n% GIA LAP\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"),
  });
  await sp.getByRole("button", { name: "Tải tài liệu lên" }).last().click();
  await expect(sp.getByText(/Đang kiểm tra an toàn tệp|Sẵn sàng/).first()).toBeVisible();
  await shot(sp, info, G, "07-tai-lieu-dang-kiem-tra", { full: true });
  await sp.context().close();

  const t = await as(browser, "teacher", viewport, mobile);
  await t.goto(`/hoc-sinh/${sid}`);
  await expect(t.getByText(SHARED)).toBeVisible();
  await t.getByText(SHARED).scrollIntoViewIfNeeded();
  await shot(t, info, G, "08-giao-vien-thay-khuyen-nghi-da-chia-se", { full: true });
  await t.context().close();
});
