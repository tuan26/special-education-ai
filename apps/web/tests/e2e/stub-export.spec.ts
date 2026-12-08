import { expect, test } from "@playwright/test";
import {
  expectNoA11yViolations,
  expectNoHorizontalScroll,
  json,
  MANAGER_SESSION,
  OWNER_SESSION,
  problem,
  stubApi,
  stubCsrf,
  stubSession,
} from "./support";

// Data export: request with re-auth, status polling, download link, 24 h notice.
const JOB = {
  id: "00000000-0000-7000-8000-0000000000e1",
  exportKey: "org_admin",
  format: "xlsx",
  status: "queued",
  createdAt: "2026-12-02T07:05:00Z",
  expiresAt: null as string | null,
};

test.beforeEach(async ({ page }) => {
  await stubCsrf(page);
});

test("owner: request needs re-auth, status is polled until ready, download link", async ({ page }) => {
  await stubSession(page, () => OWNER_SESSION);
  let jobs: (typeof JOB)[] = [];
  let polls = 0;
  await stubApi(page, "GET", "/exports", (r) => {
    if (jobs.length) {
      polls += 1;
      if (polls >= 2) jobs = [{ ...JOB, status: "ready", expiresAt: "2026-12-03T07:05:00Z" }];
    }
    return r.fulfill(json({ items: jobs }));
  });
  let reauthed = false;
  let body: unknown = null;
  await stubApi(page, "POST", "/exports", (r, req) => {
    if (!reauthed) return r.fulfill(problem(403, "reauth_required"));
    body = req.postDataJSON();
    jobs = [JOB];
    return r.fulfill(json({ id: JOB.id, status: "queued" }, 201));
  });
  await stubApi(page, "POST", "/auth/reauth", (r) => {
    reauthed = true;
    return r.fulfill({ status: 204 });
  });
  await page.goto("/cai-dat/xuat-du-lieu");
  await expect(page.getByRole("heading", { level: 1, name: "Xuất dữ liệu" })).toBeVisible();
  await expect(page.getByText("Tệp được giữ 24 giờ và chỉ người yêu cầu tải về được.")).toBeVisible();
  await expect(page.getByText("Bạn chưa yêu cầu tệp nào.")).toBeVisible();
  const datasets = await page.getByRole("combobox", { name: "Dữ liệu" }).locator("option").allTextContents();
  expect(datasets).toEqual(["Chi nhánh, nhân sự và vai trò", "Nhật ký kiểm toán"]);
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);

  await page.getByRole("button", { name: "Tạo tệp" }).click();
  const reauth = page.getByRole("dialog", { name: "Xác nhận lại để tiếp tục" });
  await reauth.getByLabel("Mật khẩu", { exact: true }).fill("mật khẩu chủ trung tâm");
  await reauth.getByLabel("Mã 6 số").fill("123456");
  await reauth.getByRole("button", { name: "Xác nhận" }).click();
  await expect(page.getByText("Đã nhận yêu cầu.")).toBeVisible();
  expect(body).toEqual({ exportKey: "org_admin", format: "xlsx" });
  await expect(page.getByText("Đang chờ")).toBeVisible();
  const download = page.getByRole("link", { name: "Tải về Chi nhánh, nhân sự và vai trò (XLSX)" });
  await expect(download).toBeVisible({ timeout: 15_000 });
  await expect(download).toHaveAttribute("href", `/api/v1/exports/${JOB.id}/download`);
  await expect(page.getByText("Tải được đến 03/12/2026 14:05")).toBeVisible();
  await expectNoA11yViolations(page);
});

test("branch manager: only the audit dataset; failed and expired jobs explained", async ({ page }) => {
  await stubSession(page, () => MANAGER_SESSION);
  await stubApi(page, "GET", "/exports", (r) =>
    r.fulfill(
      json({
        items: [
          { ...JOB, id: "j1", exportKey: "audit_events", format: "csv", status: "failed" },
          { ...JOB, id: "j2", exportKey: "audit_events", format: "csv", status: "expired" },
        ],
      }),
    ),
  );
  await page.goto("/cai-dat/xuat-du-lieu");
  await expect(page.getByRole("combobox", { name: "Dữ liệu" })).toBeVisible();
  const datasets = await page.getByRole("combobox", { name: "Dữ liệu" }).locator("option").allTextContents();
  expect(datasets).toEqual(["Nhật ký kiểm toán"]);
  await expect(page.getByText("Không tạo được")).toBeVisible();
  await expect(page.getByText("Hãy thử tạo lại tệp.")).toBeVisible();
  await expect(page.getByText("Đã hết hạn")).toBeVisible();
  await expect(page.getByRole("link", { name: /Tải về/ })).toHaveCount(0);
  await expectNoA11yViolations(page);
});

test("permission changed after the request (FR-065a): download refused in the page; failed job explained", async ({
  page,
}) => {
  await stubSession(page, () => MANAGER_SESSION);
  await stubApi(page, "GET", "/exports", (r) =>
    r.fulfill(
      json({
        items: [
          {
            ...JOB,
            exportKey: "audit_events",
            status: "ready",
            expiresAt: "2026-12-03T07:05:00Z",
            errorCode: null,
          },
          {
            ...JOB,
            id: "j3",
            exportKey: "audit_events",
            format: "csv",
            status: "failed",
            errorCode: "export_scope_changed",
          },
        ],
      }),
    ),
  );
  let mode: string | null = null;
  await stubApi(page, "GET", `/exports/${JOB.id}/download`, (r, req) => {
    mode = new URL(req.url()).searchParams.get("mode");
    return r.fulfill(problem(409, "export_scope_changed"));
  });
  await page.goto("/cai-dat/xuat-du-lieu");
  await expect(page.getByText("Quyền đã thay đổi — hãy tạo lại bản xuất.")).toHaveCount(1); // failed job hint
  await page.getByRole("link", { name: "Tải về Nhật ký kiểm toán (XLSX)" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Quyền đã thay đổi — hãy tạo lại bản xuất." }),
  ).toBeVisible();
  expect(mode).toBe("link");
  await expect(page).toHaveURL(/\/cai-dat\/xuat-du-lieu$/);
  await expectNoA11yViolations(page);
});
