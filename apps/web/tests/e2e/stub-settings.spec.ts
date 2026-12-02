import { expect, test } from "@playwright/test";
import {
  expectNoA11yViolations,
  expectNoHorizontalScroll,
  json,
  MANAGER_SESSION,
  OWNER_SESSION,
  stubApi,
  stubCsrf,
  stubSession,
  validationProblem,
} from "./support";

// Organization settings (US6, D-24a) with a stubbed API.
const ORG = {
  id: "00000000-0000-7000-8000-0000000000aa",
  displayName: "Trung tâm Hoa Mai (giả lập)",
  contactEmail: "lienhe@vi-du.invalid",
  contactPhone: "0240000000",
  address: "Số 1 Phố Mẫu, Hà Nội (giả lập)",
  timezone: "Asia/Ho_Chi_Minh",
  logoFileId: null as string | null,
  status: "active",
  version: 4,
  isSynthetic: true,
  activeOwnerCount: 1,
  singleOwnerWarning: true,
};
// 1×1 transparent PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

test.beforeEach(async ({ page }) => {
  await stubCsrf(page);
  await stubApi(page, "GET", "/org/modules", (r) => r.fulfill(json([{ moduleKey: "core", enabled: true }])));
});

test("owner: edit info (with version), conflict reloads, single-owner advice, modules read-only", async ({
  page,
}) => {
  await stubSession(page, () => OWNER_SESSION);
  let org = { ...ORG };
  await stubApi(page, "GET", "/org", (r) => r.fulfill(json(org)));
  const patches: unknown[] = [];
  await stubApi(page, "PATCH", "/org", (r, req) => {
    patches.push(req.postDataJSON());
    if (patches.length === 1) {
      org = { ...org, version: 5, contactPhone: "0249999999" };
      return r.fulfill({
        status: 409,
        contentType: "application/problem+json",
        body: JSON.stringify({ type: "x", title: "x", status: 409, code: "conflict" }),
      });
    }
    org = { ...org, version: 6, displayName: "Trung tâm Hoa Mai Mới (giả lập)" };
    return r.fulfill(json({ displayName: org.displayName, version: 6 }));
  });
  await page.goto("/cai-dat");
  await expect(page.getByRole("heading", { level: 1, name: "Thông tin trung tâm" })).toBeVisible();
  await expect(page.getByText("Nên có thêm một chủ trung tâm")).toBeVisible();
  await expect(page.getByText("Chức năng cốt lõi: tài khoản, chi nhánh, nhân sự")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Mục cài đặt" }).getByRole("link")).toHaveCount(3);
  await expect(page.getByText("Dữ liệu giả lập")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);

  await page.getByLabel("Tên trung tâm").fill("Trung tâm Hoa Mai Mới (giả lập)");
  await page.getByRole("button", { name: "Lưu thông tin" }).click();
  await expect(page.getByText("Thông tin vừa được người khác thay đổi")).toBeVisible();
  expect(patches[0]).toMatchObject({ version: 4 });
  await expect(page.getByLabel("Số điện thoại")).toHaveValue("0249999999");
  await page.getByLabel("Tên trung tâm").fill("Trung tâm Hoa Mai Mới (giả lập)");
  await page.getByRole("button", { name: "Lưu thông tin" }).click();
  await expect(page.getByText("Đã lưu thông tin trung tâm.")).toBeVisible();
  expect(patches[1]).toMatchObject({ displayName: "Trung tâm Hoa Mai Mới (giả lập)", version: 5 });
});

test("logo: type and size checked before upload, preview, server error shown", async ({ page }) => {
  await stubSession(page, () => OWNER_SESSION);
  let org = { ...ORG, singleOwnerWarning: false };
  await stubApi(page, "GET", "/org", (r) => r.fulfill(json(org)));
  let calls = 0;
  await stubApi(page, "PUT", "/org/logo", (r, req) => {
    calls += 1;
    expect(req.headers()["content-type"]).toContain("multipart/form-data");
    if (calls === 1) return r.fulfill(validationProblem([{ path: "file", message: "Ảnh không hợp lệ" }]));
    org = { ...org, logoFileId: "00000000-0000-7000-8000-0000000000f9" };
    return r.fulfill(json({ logoFileId: org.logoFileId }));
  });
  await stubApi(page, "GET", "/org/logo", (r) =>
    r.fulfill({ status: 200, contentType: "image/png", body: PNG }),
  );
  await page.goto("/cai-dat");
  await expect(page.getByText("Chưa có logo.")).toBeVisible();
  const input = page.getByLabel("Chọn ảnh logo");
  await input.setInputFiles({ name: "logo.gif", mimeType: "image/gif", buffer: PNG });
  await expect(page.getByText("Chỉ nhận ảnh PNG, JPG hoặc WebP.")).toBeVisible();
  await input.setInputFiles({
    name: "big.png",
    mimeType: "image/png",
    buffer: Buffer.alloc(1024 * 1024 + 1),
  });
  await expect(page.getByText("Ảnh lớn hơn 1 MB.")).toBeVisible();
  await input.setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByRole("img", { name: "Ảnh xem trước logo mới" })).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByRole("button", { name: "Tải logo lên" }).click();
  await expect(page.getByText("Ảnh không hợp lệ")).toBeVisible();
  await page.getByRole("button", { name: "Tải logo lên" }).click();
  await expect(page.getByText("Đã cập nhật logo.")).toBeVisible();
  await expect(page.getByRole("img", { name: "Logo hiện tại của trung tâm" })).toBeVisible();
});

test("branch manager: read-only info, only audit and export links", async ({ page }) => {
  await stubSession(page, () => MANAGER_SESSION);
  await stubApi(page, "GET", "/org", (r) => r.fulfill(json(ORG)));
  await page.goto("/cai-dat");
  await expect(page.getByText("Chỉ chủ trung tâm sửa được thông tin này.")).toBeVisible();
  await expect(page.getByLabel("Tên trung tâm")).toHaveCount(0);
  await expect(page.getByText("Nên có thêm một chủ trung tâm")).toHaveCount(0);
  await expect(page.getByLabel("Chọn ảnh logo")).toHaveCount(0);
  const nav = page.getByRole("navigation", { name: "Mục cài đặt" });
  await expect(nav.getByRole("link", { name: "Nhật ký kiểm toán" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Xuất dữ liệu" })).toBeVisible();
  await expectNoA11yViolations(page);
});

test("owner home shows quick counts and the single-owner advice", async ({ page }) => {
  await stubSession(page, () => OWNER_SESSION);
  await stubApi(page, "GET", "/org", (r) => r.fulfill(json(ORG)));
  await stubApi(page, "GET", "/invitations", (r) =>
    r.fulfill(
      json({
        items: [
          {
            id: "i1",
            kind: "email_invite",
            email: "a@vi-du.invalid",
            username: null,
            displayName: null,
            roles: [],
            expiresAt: "2026-12-09T00:00:00Z",
            expired: false,
            createdAt: "2026-12-01T00:00:00Z",
          },
          {
            id: "i2",
            kind: "email_invite",
            email: "b@vi-du.invalid",
            username: null,
            displayName: null,
            roles: [],
            expiresAt: "2026-11-09T00:00:00Z",
            expired: true,
            createdAt: "2026-11-01T00:00:00Z",
          },
        ],
      }),
    ),
  );
  await stubApi(page, "GET", "/members", (r, req) =>
    r.fulfill(
      json({
        items:
          new URL(req.url()).searchParams.get("status") === "active"
            ? [{}, {}, {}].map((_, i) => ({
                id: `m${i}`,
                userId: `u${i}`,
                displayName: "x",
                email: null,
                username: null,
                status: "active",
                activatedAt: null,
                roles: [],
              }))
            : [],
        nextCursor: null,
      }),
    ),
  );
  await stubApi(page, "GET", "/branches", (r) => r.fulfill(json({ items: [] })));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Tổng quan" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Lời mời chờ kích hoạt\s*1/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Người đang làm việc\s*3/ })).toHaveAttribute(
    "href",
    "/nhan-su?tab=dang-lam-viec",
  );
  await expect(page.getByText("Nên có thêm một chủ trung tâm")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);
});
