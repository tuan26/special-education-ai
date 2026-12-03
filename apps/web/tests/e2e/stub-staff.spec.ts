import { expect, test, type Page } from "@playwright/test";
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

// Staff, invitations, add person, member detail (US2/US4/US7) with a stubbed API and synthetic people.
const M1 = "00000000-0000-7000-8000-0000000000a1";
const MEMBERS = [
  {
    id: M1,
    userId: "00000000-0000-7000-8000-0000000000b1",
    displayName: "Cô Hoa (giả lập)",
    email: "co.hoa@vi-du.invalid",
    username: null,
    status: "active",
    activatedAt: "2026-11-05T02:00:00Z",
    roles: [
      {
        assignmentId: "00000000-0000-7000-8000-0000000000c1",
        role: "teacher",
        branchId: BRANCH_1,
        branchName: "Chi nhánh 1 (giả lập)",
      },
    ],
    pendingActivation: null,
  },
  {
    id: "00000000-0000-7000-8000-0000000000a2",
    userId: "00000000-0000-7000-8000-0000000000b2",
    displayName: "Thầy Minh (giả lập)",
    email: null,
    username: "minh.gv",
    status: "active",
    activatedAt: "2026-11-06T02:00:00Z",
    roles: [
      {
        assignmentId: "00000000-0000-7000-8000-0000000000c2",
        role: "specialist",
        branchId: null,
        branchName: null,
      },
    ],
    pendingActivation: null,
  },
];
const INVITATIONS = [
  {
    id: "00000000-0000-7000-8000-0000000000d1",
    kind: "email_invite",
    email: "moi.gv@vi-du.invalid",
    username: null,
    displayName: null,
    roles: [{ role: "teacher", branchId: BRANCH_1 }],
    expiresAt: "2026-12-09T02:00:00Z",
    expired: false,
    createdAt: "2026-12-02T02:00:00Z",
  },
  {
    id: "00000000-0000-7000-8000-0000000000d2",
    kind: "username_activation",
    email: null,
    username: "ph.an",
    displayName: "Phụ huynh bé An (giả lập)",
    roles: [{ role: "parent", branchId: BRANCH_1 }],
    expiresAt: "2026-11-30T02:00:00Z",
    expired: true,
    createdAt: "2026-11-27T02:00:00Z",
  },
];

async function stubStaff(page: Page, session: unknown = OWNER_SESSION) {
  await stubCsrf(page);
  await stubSession(page, () => session);
  await stubApi(page, "GET", "/branches", (r) => r.fulfill(json({ items: BRANCHES })));
  await stubApi(page, "GET", "/invitations", (r) => r.fulfill(json({ items: INVITATIONS })));
}

test("list: tabs, search and filters go to the API, accessible at both sizes", async ({ page }) => {
  await stubStaff(page);
  const queries: string[] = [];
  await stubApi(page, "GET", "/members", (r, req) => {
    const url = new URL(req.url());
    queries.push(url.search);
    const status = url.searchParams.get("status");
    const q = url.searchParams.get("q");
    if (status === "deactivated") return r.fulfill(json({ items: [], nextCursor: null }));
    if (status === "invited") return r.fulfill(json({ items: [], nextCursor: null }));
    return r.fulfill(json({ items: q ? MEMBERS.slice(0, 1) : MEMBERS, nextCursor: null }));
  });
  await page.goto("/nhan-su");
  await expect(page.getByRole("heading", { level: 1, name: "Nhân sự" })).toBeVisible();
  const list = page.getByRole("list", { name: "Danh sách nhân sự" });
  await expect(list.getByRole("link")).toHaveCount(2);
  await expect(list).toContainText("Giáo viên · Chi nhánh 1 (giả lập)");
  await expect(list).toContainText("Chuyên gia · Toàn trung tâm");
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);

  await page.getByLabel("Tìm theo tên, email hoặc tên đăng nhập").fill("hoa");
  await page.getByRole("button", { name: "Tìm" }).click();
  await expect(list.getByRole("link")).toHaveCount(1);
  await page.getByRole("combobox", { name: "Vai trò" }).selectOption("teacher");
  await expect.poll(() => queries.at(-1)).toContain("role=teacher");
  expect(queries.at(-1)).toContain("q=hoa");

  await page.getByRole("tab", { name: "Đã vô hiệu hóa" }).click();
  await expect(page).toHaveURL(/tab=da-vo-hieu-hoa/);
  await expect(page.getByText("Không tìm thấy ai phù hợp")).toBeVisible();
  await page.getByRole("tab", { name: "Đã vô hiệu hóa" }).press("ArrowLeft");
  await expect(page.getByRole("tab", { name: "Chờ kích hoạt" })).toBeFocused();
  await expect(page.getByRole("tab", { name: "Chờ kích hoạt" })).toHaveAttribute("aria-selected", "true");
});

test("pending: open invitations, resend a username invitation prints a new sheet, revoke asks first", async ({
  page,
}) => {
  await stubStaff(page);
  await stubApi(page, "GET", "/members", (r) => r.fulfill(json({ items: [], nextCursor: null })));
  await stubApi(page, "POST", `/invitations/${INVITATIONS[1]!.id}/resend`, (r) =>
    r.fulfill(
      json({ id: "new", username: "ph.an", activationCode: "QW7E-RT8Y", expiresAt: "2026-12-05T07:05:00Z" }),
    ),
  );
  let revoked = false;
  await stubApi(page, "DELETE", `/invitations/${INVITATIONS[0]!.id}`, (r) => {
    revoked = true;
    return r.fulfill({ status: 204 });
  });
  await page.goto("/nhan-su?tab=cho-kich-hoat");
  await expect(page.getByRole("heading", { name: "Lời mời đang mở" })).toBeVisible();
  await expect(page.getByText("Đã hết hạn")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);

  await page.getByRole("button", { name: "Thu hồi lời mời của moi.gv@vi-du.invalid" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("không dùng được nữa");
  await page.getByRole("alertdialog").getByRole("button", { name: "Thu hồi" }).click();
  await expect(page.getByText("Đã thu hồi lời mời.")).toBeVisible();
  expect(revoked).toBe(true);

  await page.getByRole("button", { name: "Gửi lại lời mời cho Phụ huynh bé An (giả lập)" }).click();
  await expect(page.getByRole("heading", { name: "Phiếu kích hoạt tài khoản" })).toBeFocused();
  await expect(page.getByTestId("sheet-code")).toHaveText("QW7E-RT8Y");
  await expect(page.getByText("Dùng trước 14:05 ngày 05/12/2026")).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByRole("button", { name: "Xong" }).click();
  await expect(page.getByText("Vui lòng xác nhận đã in hoặc trao phiếu")).toBeVisible();
  await page.getByLabel("Tôi đã in hoặc trao phiếu cho người dùng").check();
  await page.getByRole("button", { name: "Xong" }).click();
  await expect(page.getByRole("heading", { name: "Lời mời đang mở" })).toBeVisible();
});

test("add person by e-mail: role and branch limited for a branch manager", async ({ page }) => {
  await stubStaff(page, MANAGER_SESSION);
  let body: unknown = null;
  await stubApi(page, "POST", "/invitations", (r, req) => {
    body = req.postDataJSON();
    return r.fulfill(json({ id: "i1", expiresAt: "2026-12-09T02:00:00Z" }, 201));
  });
  await page.goto("/nhan-su/them");
  await expect(page.getByRole("heading", { level: 1, name: "Thêm người" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Vai trò" })).toBeVisible();
  const roles = await page.getByRole("combobox", { name: "Vai trò" }).locator("option").allTextContents();
  expect(roles).toEqual(["Giáo viên", "Chuyên gia", "Phụ huynh", "Nhân viên hành chính"]);
  // Only the manager's own active branch is offered (pre-selected).
  const branches = await page
    .getByRole("combobox", { name: "Chi nhánh" })
    .locator("option")
    .allTextContents();
  expect(branches).toEqual(["Chi nhánh 1 (giả lập)"]);
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);

  await page.getByRole("button", { name: "Gửi lời mời" }).click();
  await expect(page.getByText("Vui lòng nhập email.")).toBeVisible();
  await page.getByLabel("Email", { exact: true }).fill("gv.moi@vi-du.invalid");
  await page.getByRole("button", { name: "Gửi lời mời" }).click();
  await expect(
    page.getByText("Đã gửi lời mời tới gv.moi@vi-du.invalid. Lời mời có hạn tới 09/12/2026."),
  ).toBeVisible();
  expect(body).toEqual({ email: "gv.moi@vi-du.invalid", roles: [{ role: "teacher", branchId: BRANCH_1 }] });
});

test("add person with a username: printable activation sheet with recovery codes, shown once", async ({
  page,
}) => {
  await stubStaff(page);
  let body: unknown = null;
  await stubApi(page, "POST", "/members/username-accounts", (r, req) => {
    body = req.postDataJSON();
    return r.fulfill(
      json(
        {
          memberId: "m9",
          username: "gv.482731",
          activationCode: "K7QM-2XPA",
          recoveryCodes: ["AAAA-1111", "BBBB-2222", "CCCC-3333", "DDDD-4444", "EEEE-5555"],
          expiresAt: "2026-12-05T07:05:00Z",
        },
        201,
      ),
    );
  });
  await page.goto("/nhan-su/them");
  await page.getByLabel(/Tạo tên đăng nhập/).check();
  await expect(page.getByRole("combobox", { name: "Vai trò" })).toBeVisible();
  const roles = await page.getByRole("combobox", { name: "Vai trò" }).locator("option").allTextContents();
  expect(roles).toEqual(["Giáo viên", "Phụ huynh", "Nhân viên hành chính"]);
  // Teachers need a branch; the only active one is pre-selected.
  await expect(page.getByRole("combobox", { name: "Chi nhánh" })).toHaveValue(BRANCH_1);
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(page.getByText("Vui lòng nhập họ và tên.")).toBeVisible();
  await page.getByLabel("Họ và tên").fill("Cô Lan (giả lập)");
  // CHK007: the username is generated by the system; there is no field to type one.
  await expect(page.getByText(/Tên đăng nhập do hệ thống tự tạo/)).toBeVisible();
  await expect(page.getByLabel(/^Tên đăng nhập/)).toHaveCount(0);
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();

  await expect(page.getByText("Phiếu chỉ hiện một lần")).toBeVisible();
  const sheet = page.getByRole("article", { name: "Phiếu kích hoạt tài khoản" });
  await expect(sheet).toContainText("Trung tâm Hoa Mai (giả lập)");
  await expect(sheet.getByTestId("sheet-username")).toHaveText("gv.482731");
  await expect(sheet.getByRole("list", { name: "Mã khôi phục tài khoản" }).getByRole("listitem")).toHaveCount(
    5,
  );
  await expect(sheet).toContainText("Mỗi mã dùng một lần");
  await expect(sheet).toContainText("/kich-hoat");
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);
  expect(body).toEqual({ displayName: "Cô Lan (giả lập)", roles: [{ role: "teacher", branchId: BRANCH_1 }] });
  await page.getByLabel("Tôi đã in hoặc trao phiếu cho người dùng").check();
  await page.getByRole("button", { name: "Xong" }).click();
  await expect(page.getByLabel("Họ và tên")).toHaveValue("");
});

test("member detail: add role with re-auth, last owner error explained, deactivate", async ({ page }) => {
  await stubStaff(page);
  type Role = { assignmentId: string; role: string; branchId: string | null; branchName: string | null };
  let member: Omit<(typeof MEMBERS)[number], "roles"> & { roles: Role[] } = { ...MEMBERS[0]! };
  await stubApi(page, "GET", `/members/${M1}`, (r) => r.fulfill(json(member)));
  let reauthed = false;
  await stubApi(page, "POST", "/auth/reauth", (r) => {
    reauthed = true;
    return r.fulfill({ status: 204 });
  });
  let grant: unknown = null;
  await stubApi(page, "POST", `/members/${M1}/roles`, (r, req) => {
    if (!reauthed) return r.fulfill(problem(403, "reauth_required"));
    grant = req.postDataJSON();
    member = {
      ...member,
      roles: [
        ...member.roles,
        {
          assignmentId: "00000000-0000-7000-8000-0000000000c9",
          role: "specialist",
          branchId: null,
          branchName: null,
        },
      ],
    };
    return r.fulfill(json({ assignmentId: "c9" }, 201));
  });
  await page.route(
    (url) => url.pathname.startsWith(`/api/v1/members/${M1}/roles/`),
    (r) => r.fulfill(problem(409, "last_owner")),
  );
  let deactivated: unknown = null;
  await stubApi(page, "POST", `/members/${M1}/deactivate`, (r, req) => {
    deactivated = req.postDataJSON();
    member = { ...member, status: "deactivated" };
    return r.fulfill({ status: 204 });
  });

  await page.goto(`/nhan-su/${M1}`);
  await expect(page.getByRole("heading", { level: 1, name: "Cô Hoa (giả lập)" })).toBeVisible();
  await expect(page.getByText("Kích hoạt ngày 05/11/2026")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);

  await page.getByRole("button", { name: "Thêm vai trò" }).click();
  await page.getByRole("combobox", { name: "Vai trò" }).selectOption("specialist");
  await page.getByRole("combobox", { name: "Chi nhánh" }).selectOption({ label: "Toàn trung tâm" });
  await page.getByRole("button", { name: "Thêm vai trò" }).click();
  const reauth = page.getByRole("dialog", { name: "Xác nhận lại để tiếp tục" });
  await reauth.getByLabel("Mật khẩu", { exact: true }).fill("mật khẩu chủ trung tâm");
  await reauth.getByLabel("Mã 6 số").fill("123456");
  await reauth.getByRole("button", { name: "Xác nhận" }).click();
  await expect(page.getByText("Đã thêm vai trò.")).toBeVisible();
  expect(grant).toEqual({ role: "specialist", branchId: null });

  await page.getByRole("button", { name: "Gỡ vai trò Giáo viên · Chi nhánh 1 (giả lập)" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Gỡ" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("chủ trung tâm cuối cùng");
  await page.getByRole("alertdialog").getByRole("button", { name: "Hủy" }).click();

  await page.getByRole("button", { name: "Vô hiệu hóa tài khoản" }).click();
  await page.getByRole("alertdialog").getByLabel("Lý do (không bắt buộc)").fill("Nghỉ việc");
  await page.getByRole("alertdialog").getByRole("button", { name: "Vô hiệu hóa tài khoản" }).click();
  await expect(page.getByText("Đã vô hiệu hóa tài khoản.")).toBeVisible();
  expect(deactivated).toEqual({ reason: "Nghỉ việc" });
  await expect(page.getByRole("button", { name: "Mở lại tài khoản" })).toBeVisible();
});

test("branch manager cannot change someone outside their branches", async ({ page }) => {
  await stubStaff(page, MANAGER_SESSION);
  await stubApi(page, "GET", `/members/${MEMBERS[1]!.id}`, (r) => r.fulfill(json(MEMBERS[1])));
  await page.goto(`/nhan-su/${MEMBERS[1]!.id}`);
  await expect(page.getByText("Bạn chỉ xem được người này.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Thêm vai trò" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Vô hiệu hóa tài khoản" })).toHaveCount(0);
});

test("member not found shows an error state with a way back", async ({ page }) => {
  await stubStaff(page);
  await stubApi(page, "GET", `/members/${M1}`, (r) => r.fulfill(problem(404, "not_found")));
  await page.goto(`/nhan-su/${M1}`);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Không tìm thấy nội dung này");
  await expect(page.getByRole("link", { name: "Về danh sách nhân sự" })).toBeVisible();
  await expectNoA11yViolations(page);
});
