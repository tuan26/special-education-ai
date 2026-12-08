import { expect, test } from "@playwright/test";
import {
  BRANCH_1,
  BRANCHES,
  expectNoA11yViolations,
  expectNoHorizontalScroll,
  json,
  MANAGER_SESSION,
  OWNER_SESSION,
  problem,
  stubApi,
  stubCsrf,
  stubSession,
  validationProblem,
} from "./support";

// Branches (FR-004) with a stubbed API and synthetic branches.
test.beforeEach(async ({ page }) => {
  await stubCsrf(page);
});

test("owner: list as cards on phones and a table on desktop, managers and status shown", async ({
  page,
}, info) => {
  await stubSession(page, () => OWNER_SESSION);
  await stubApi(page, "GET", "/branches", (r) => r.fulfill(json({ items: BRANCHES })));
  await page.goto("/chi-nhanh");
  await expect(page.getByRole("heading", { level: 1, name: "Chi nhánh" })).toBeVisible();
  if (info.project.name === "mobile-360") {
    const list = page.getByRole("list", { name: "Danh sách chi nhánh" });
    await expect(list).toContainText("Quản lý: Quản lý CN 1 (giả lập)");
    await expect(list).toContainText("Chưa có quản lý");
  } else {
    const table = page.getByRole("table", { name: "Danh sách chi nhánh" });
    await expect(table.getByRole("row", { name: /Chi nhánh 2/ })).toContainText("Ngừng hoạt động");
  }
  await expect(page.getByRole("navigation", { name: "Điều hướng chính" }).first()).toBeAttached();
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);
});

test("create: duplicate name is shown on the field, then success", async ({ page }) => {
  await stubSession(page, () => OWNER_SESSION);
  let created = false;
  await stubApi(page, "GET", "/branches", (r) =>
    r.fulfill(
      json({
        items: created
          ? [...BRANCHES, { ...BRANCHES[1], id: "x", name: "Chi nhánh 3 (giả lập)", status: "active" }]
          : BRANCHES,
      }),
    ),
  );
  await stubApi(page, "POST", "/branches", (r, req) => {
    const body = req.postDataJSON() as { name: string };
    if (body.name === "Chi nhánh 1 (giả lập)")
      return r.fulfill(validationProblem([{ path: "name", message: "Tên chi nhánh đã tồn tại" }]));
    created = true;
    return r.fulfill(json({ id: "x" }, 201));
  });
  await page.goto("/chi-nhanh");
  await page.getByRole("button", { name: "Thêm chi nhánh" }).click();
  const dialog = page.getByRole("dialog", { name: "Thêm chi nhánh mới" });
  await dialog.getByRole("button", { name: "Thêm chi nhánh" }).click();
  await expect(dialog.getByText("Vui lòng nhập tên chi nhánh.")).toBeVisible();
  await expect(dialog.getByLabel("Tên chi nhánh")).toBeFocused();
  await expectNoA11yViolations(page);
  await dialog.getByLabel("Tên chi nhánh").fill("Chi nhánh 1 (giả lập)");
  await dialog.getByRole("button", { name: "Thêm chi nhánh" }).click();
  await expect(dialog.getByText("Tên chi nhánh đã tồn tại")).toBeVisible();
  await dialog.getByLabel("Tên chi nhánh").fill("Chi nhánh 3 (giả lập)");
  await dialog.getByRole("button", { name: "Thêm chi nhánh" }).click();
  await expect(page.getByText("Đã thêm Chi nhánh 3 (giả lập).")).toBeVisible();
});

test("edit sends the version; deactivate asks for confirmation and re-auth", async ({ page }) => {
  await stubSession(page, () => OWNER_SESSION);
  await stubApi(page, "GET", "/branches", (r) => r.fulfill(json({ items: BRANCHES })));
  let patch: unknown = null;
  await stubApi(page, "PATCH", `/branches/${BRANCH_1}`, (r, req) => {
    patch = req.postDataJSON();
    return r.fulfill(json({ ...BRANCHES[0], version: 3 }));
  });
  let reauthed = false;
  let deactivate: unknown = null;
  await stubApi(page, "POST", `/branches/${BRANCH_1}/deactivate`, (r, req) => {
    if (!reauthed) return r.fulfill(problem(403, "reauth_required"));
    deactivate = req.postDataJSON();
    return r.fulfill(json({ id: BRANCH_1, status: "inactive", version: 3 }));
  });
  await stubApi(page, "POST", "/auth/reauth", (r) => {
    reauthed = true;
    return r.fulfill({ status: 204 });
  });
  await page.goto("/chi-nhanh");
  await page.getByRole("button", { name: "Sửa Chi nhánh 1 (giả lập)" }).filter({ visible: true }).click();
  const dialog = page.getByRole("dialog", { name: "Sửa chi nhánh" });
  await dialog.getByLabel("Số điện thoại (không bắt buộc)").fill("0240000009");
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(page.getByText("Đã lưu Chi nhánh 1 (giả lập).")).toBeVisible();
  expect(patch).toMatchObject({ name: "Chi nhánh 1 (giả lập)", phone: "0240000009", version: 2 });

  await page
    .getByRole("button", { name: "Ngừng hoạt động Chi nhánh 1 (giả lập)" })
    .filter({ visible: true })
    .click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("Dữ liệu và tài khoản hiện có được giữ nguyên");
  await confirm.getByLabel("Lý do (không bắt buộc)").fill("Tạm đóng để sửa chữa");
  await confirm.getByRole("button", { name: "Ngừng hoạt động" }).click();
  const reauth = page.getByRole("dialog", { name: "Xác nhận lại để tiếp tục" });
  await reauth.getByLabel("Mật khẩu", { exact: true }).fill("mật khẩu chủ trung tâm");
  await reauth.getByLabel("Mã 6 số").fill("123456");
  await reauth.getByRole("button", { name: "Xác nhận" }).click();
  await expect(page.getByText("Đã ngừng hoạt động Chi nhánh 1 (giả lập).")).toBeVisible();
  expect(deactivate).toEqual({ reason: "Tạm đóng để sửa chữa" });
});

test("branch manager: may edit but not create or change status", async ({ page }) => {
  await stubSession(page, () => MANAGER_SESSION);
  await stubApi(page, "GET", "/branches", (r) => r.fulfill(json({ items: [BRANCHES[0]] })));
  await page.goto("/chi-nhanh");
  await expect(
    page.getByRole("button", { name: "Sửa Chi nhánh 1 (giả lập)" }).filter({ visible: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Thêm chi nhánh" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Ngừng hoạt động/ })).toHaveCount(0);
  await expectNoA11yViolations(page);
});

test("empty and error states", async ({ page }) => {
  await stubSession(page, () => OWNER_SESSION);
  let fail = true;
  await stubApi(page, "GET", "/branches", (r) =>
    fail ? r.fulfill(problem(500, "internal_error")) : r.fulfill(json({ items: [] })),
  );
  await page.goto("/chi-nhanh");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Hệ thống đang gặp sự cố");
  await expectNoA11yViolations(page);
  fail = false;
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByText("Chưa có chi nhánh nào")).toBeVisible();
  await expectNoA11yViolations(page);
});

test("branch code (FR-078a): shown, searchable by code, edited with 409 on a duplicate", async ({
  page,
}, info) => {
  await stubSession(page, () => OWNER_SESSION);
  await stubApi(page, "GET", "/branches", (r) => r.fulfill(json({ items: BRANCHES })));
  let patch: Record<string, unknown> | null = null;
  await stubApi(page, "PATCH", `/branches/${BRANCH_1}`, (r, req) => {
    patch = req.postDataJSON() as Record<string, unknown>;
    if (patch.code === "CN002") return r.fulfill(problem(409, "branch_code_taken"));
    return r.fulfill(json({ ...BRANCHES[0], code: patch.code, version: 3 }));
  });
  await page.goto("/chi-nhanh");
  const scope =
    info.project.name === "mobile-360"
      ? page.getByRole("list", { name: "Danh sách chi nhánh" })
      : page.getByRole("table", { name: "Danh sách chi nhánh" });
  await expect(scope).toContainText("CN001");
  await expect(scope).toContainText("CN002");
  await page.getByLabel("Tìm theo mã hoặc tên chi nhánh").fill("cn002");
  await expect(scope).toContainText("Chi nhánh 2 (giả lập)");
  await expect(scope).not.toContainText("Chi nhánh 1 (giả lập)");
  await page.getByLabel("Tìm theo mã hoặc tên chi nhánh").fill("không có");
  await expect(page.getByText("Không có chi nhánh khớp với từ khóa.")).toBeVisible();
  await page.getByLabel("Tìm theo mã hoặc tên chi nhánh").fill("");

  await page.getByRole("button", { name: "Sửa Chi nhánh 1 (giả lập)" }).filter({ visible: true }).click();
  const dialog = page.getByRole("dialog", { name: "Sửa chi nhánh" });
  const code = dialog.getByLabel("Mã chi nhánh");
  await expect(code).toHaveValue("CN001");
  await code.fill("C");
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(
    dialog.getByText("Mã chi nhánh gồm 2–20 ký tự chữ (không dấu), số hoặc dấu gạch ngang."),
  ).toBeVisible();
  await code.fill("CN002");
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog.getByText("Mã chi nhánh này đã được dùng trong trung tâm.")).toBeVisible();
  await expect(code).toBeFocused();
  await expectNoA11yViolations(page);
  await code.fill("HN-01");
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(page.getByText("Đã lưu Chi nhánh 1 (giả lập).")).toBeVisible();
  expect(patch).toMatchObject({ code: "HN-01", version: 2 });
});
