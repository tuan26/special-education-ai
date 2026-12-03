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
} from "./support";

// Audit log (FR-026): read-only list with filters, Vietnamese labels.
const EVENTS = [
  {
    id: "e2",
    seq: 12,
    createdAt: "2026-12-02T07:05:00Z",
    actorType: "user",
    actorUserId: "00000000-0000-7000-8000-000000000011",
    actorName: "Chủ trung tâm (giả lập)",
    action: "role.granted",
    targetType: "membership",
    targetId: "m1",
    outcome: "success",
    branchId: BRANCH_1,
    branchName: "Chi nhánh 1 (giả lập)",
    reason: null,
    before: null,
    after: { role: "teacher" },
    ipAddress: "192.0.2.10",
    requestId: "req-1",
  },
  {
    id: "e1",
    seq: 11,
    createdAt: "2026-12-01T01:00:00Z",
    actorType: "system",
    actorUserId: null,
    actorName: null,
    action: "access.denied",
    targetType: null,
    targetId: null,
    outcome: "denied",
    branchId: null,
    branchName: null,
    reason: "GET /api/v1/members → not_found",
    before: null,
    after: null,
    ipAddress: null,
    requestId: "req-0",
  },
];

test.beforeEach(async ({ page }) => {
  await stubCsrf(page);
  await stubApi(page, "GET", "/branches", (r) => r.fulfill(json({ items: BRANCHES })));
  await stubApi(page, "GET", "/members", (r) => r.fulfill(json({ items: [], nextCursor: null })));
});

test("owner: entries with labels, outcome badges, details; filters build the query; load more", async ({
  page,
}) => {
  await stubSession(page, () => OWNER_SESSION);
  const queries: URLSearchParams[] = [];
  await stubApi(page, "GET", "/audit-events", (r, req) => {
    const p = new URL(req.url()).searchParams;
    queries.push(p);
    if (p.get("cursor") === "11")
      return r.fulfill(
        json({
          items: [{ ...EVENTS[1], id: "e0", seq: 10, action: "branch.created", outcome: "success" }],
          nextCursor: null,
        }),
      );
    return r.fulfill(json({ items: EVENTS, nextCursor: "11" }));
  });
  await page.goto("/cai-dat/nhat-ky");
  await expect(page.getByRole("heading", { level: 1, name: "Nhật ký kiểm toán" })).toBeVisible();
  const list = page.getByRole("list", { name: "Danh sách hoạt động" });
  await expect(list).toContainText("Gán vai trò");
  await expect(list).toContainText("Truy cập bị từ chối");
  await expect(list).toContainText("Bị từ chối");
  await expect(list).toContainText("Hệ thống");
  await expect(list).toContainText("02/12/2026 14:05");
  await expect(page.getByRole("button", { name: /Sửa|Xóa/ })).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);
  await list.getByText("Chi tiết thay đổi").click();
  await expect(list.getByText('"role": "teacher"')).toBeVisible();

  await page.getByRole("button", { name: "Xem thêm" }).click();
  await expect(list).toContainText("Thêm chi nhánh");

  await page.getByLabel("Từ ngày").fill("2026-12-03");
  await page.getByLabel("Đến ngày").fill("2026-12-01");
  await page.getByRole("button", { name: "Lọc", exact: true }).click();
  await expect(page.getByText("Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.")).toBeVisible();
  await page.getByLabel("Từ ngày").fill("2026-12-01");
  await page.getByLabel("Đến ngày").fill("2026-12-02");
  await page.getByLabel("Loại hoạt động").selectOption({ label: "Vai trò" });
  await page.getByRole("combobox", { name: "Chi nhánh" }).selectOption({ label: "Chi nhánh 1 (giả lập)" });
  await page.getByRole("button", { name: "Lọc", exact: true }).click();
  await expect.poll(() => queries.at(-1)?.get("action")).toBe("role.");
  const q = queries.at(-1)!;
  expect(q.get("from")).toBe("2026-11-30T17:00:00.000Z");
  expect(q.get("to")).toBe("2026-12-02T17:00:00.000Z");
  expect(q.get("branchId")).toBe(BRANCH_1);
});

test("empty and error states", async ({ page }) => {
  await stubSession(page, () => MANAGER_SESSION);
  let fail = true;
  await stubApi(page, "GET", "/audit-events", (r) =>
    fail
      ? r.fulfill(problem(403, "recovery_setup_required"))
      : r.fulfill(json({ items: [], nextCursor: null })),
  );
  await page.goto("/cai-dat/nhat-ky");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("cần thêm cách khôi phục");
  await expectNoA11yViolations(page);
  fail = false;
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByText("Không có hoạt động nào phù hợp.")).toBeVisible();
  await expectNoA11yViolations(page);
});
