import { expect, test, type Page } from "@playwright/test";
import { expectNoA11yViolations, expectNoHorizontalScroll } from "./support";
import { signInAs, STUDENT_OWNER } from "./students-support";

// T057 (US1, FR-082, US1-6, FR-073): create a child on a 360 px phone in at most 3 steps; without network the draft is
// kept on the device ("Đã lưu trên máy", no file, S1 fields only) and sent as soon as the network is back
// ("Đã đồng bộ"), after which the device copy is gone. Synthetic adapter (GIẢ LẬP data only).
test.use({ viewport: { width: 360, height: 780 } });

const deviceDrafts = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ kind: string; level: string; payload: unknown }[]>((resolve) => {
        const req = indexedDB.open("sea-offline-drafts", 1);
        req.onupgradeneeded = () => req.result.createObjectStore("drafts", { keyPath: "key" });
        req.onsuccess = () => {
          const get = req.result.transaction("drafts", "readonly").objectStore("drafts").getAll();
          get.onsuccess = () => resolve(get.result as never);
        };
      }),
  );

test("create in 3 steps on 360 px, offline draft then synced", async ({ page, context }) => {
  await signInAs(page, STUDENT_OWNER);
  await page.goto("/hoc-sinh/tao-moi");
  await expect(page.getByText("Bước 1/3: Thông tin trẻ")).toBeVisible();
  await page.getByLabel("Họ và tên trẻ (bắt buộc)").fill("Lê Minh Thử (GIẢ LẬP)");
  await page.getByLabel("Ngày sinh (bắt buộc)").fill("2021-06-02");
  await page
    .getByLabel("Chi nhánh (bắt buộc)")
    .selectOption({ label: "CN001 — Chi nhánh Hoa Sen (GIẢ LẬP)" });

  // Network lost while typing → kept on the device.
  await context.setOffline(true);
  await page.getByRole("button", { name: "Lưu nháp" }).click();
  await expect(page.getByText(/Đã lưu trên máy/)).toBeVisible();
  const kept = await deviceDrafts(page);
  expect(kept).toHaveLength(1);
  expect(kept[0]).toMatchObject({ kind: "student.create", level: "S1" });
  expect(JSON.stringify(kept[0]!.payload)).toContain("Lê Minh Thử (GIẢ LẬP)");
  await expectNoHorizontalScroll(page);

  // Network back → sent automatically, device copy removed.
  await context.setOffline(false);
  await expect(page.getByText(/Đã đồng bộ/)).toBeVisible();
  await expect.poll(async () => (await deviceDrafts(page)).length).toBe(0);

  // Steps 2 and 3, then the profile exists.
  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(page.getByText("Bước 2/3: Người giám hộ")).toBeVisible();
  await page.getByRole("button", { name: "Bổ sung sau" }).click();
  await expect(page.getByText("Bước 3/3: Xem lại")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoA11yViolations(page);
  await page.getByRole("button", { name: "Lưu hồ sơ" }).click();
  await expect(page.getByText(/Đã tạo hồ sơ Lê Minh Thử \(GIẢ LẬP\) \(mã HS\d+\)/)).toBeVisible();
});

// T201 (FR-073): device drafts are bound to the account and a draft whose server copy changed meanwhile is never
// overwritten — both versions are shown and the person chooses.
const seedDeviceDraft = (page: Page, record: Record<string, unknown>) =>
  page.evaluate(
    (r) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("sea-offline-drafts", 1);
        req.onupgradeneeded = () => req.result.createObjectStore("drafts", { keyPath: "key" });
        req.onsuccess = () => {
          const tx = req.result.transaction("drafts", "readwrite");
          tx.objectStore("drafts").put(r);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      }),
    record,
  );

const ownerId = (STUDENT_OWNER as { user: { id: string } }).user.id;
const conflictDraft = (userId: string, id: string) => ({
  key: `${userId}:${id}`,
  userId,
  id,
  kind: "student.create",
  level: "S1",
  savedAt: new Date().toISOString(),
  base: { serverId: "draft-xung-dot", updatedAt: "2026-12-01T00:00:00.000Z" },
  payload: {
    child: {
      fullName: "Bản trên máy (GIẢ LẬP)",
      dateOfBirth: "2021-06-02",
      monthOnly: false,
      branchId: "",
      startsOn: "2026-12-09",
      preferredName: "",
    },
    guardian: { fullName: "", phone: "", relationType: "", hasConsentAuthority: false, mayBeContacted: true },
    guardianSkipped: false,
  },
});

for (const choice of ["device", "server"] as const)
  test(`offline draft whose server copy changed: nothing overwritten, person keeps the ${choice} version`, async ({
    page,
  }) => {
    await signInAs(page, STUDENT_OWNER);
    await page.goto("/dang-nhap");
    await seedDeviceDraft(page, conflictDraft(ownerId, `local-${choice}`));
    await page.goto("/hoc-sinh/tao-moi?gia-lap=xung-dot");
    const dialog = page.getByRole("alertdialog", { name: "Nháp đã được sửa ở nơi khác" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Bản trên máy (GIẢ LẬP)")).toBeVisible();
    await expect(dialog.getByText(/Bản trên máy chủ \(GIẢ LẬP\)/)).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectNoA11yViolations(page);
    // While the choice is pending the device copy is still there (nothing sent, nothing lost).
    expect(await deviceDrafts(page)).toHaveLength(1);
    if (choice === "device") {
      await dialog.getByRole("button", { name: "Giữ bản trên máy này" }).click();
      await expect(page.getByText(/Đã đồng bộ/)).toBeVisible();
      await expect(page.getByLabel("Họ và tên trẻ (bắt buộc)")).toHaveValue("Bản trên máy (GIẢ LẬP)");
    } else {
      await dialog.getByRole("button", { name: "Dùng bản trên máy chủ" }).click();
      await expect(page.getByLabel("Họ và tên trẻ (bắt buộc)")).toHaveValue("Bản trên máy chủ (GIẢ LẬP)");
    }
    await expect(dialog).toBeHidden();
    await expect.poll(async () => (await deviceDrafts(page)).length).toBe(0);
  });

test("another account signing in on the device erases the previous account's drafts", async ({ page }) => {
  await signInAs(page, STUDENT_OWNER);
  await page.goto("/dang-nhap");
  await seedDeviceDraft(page, {
    ...conflictDraft("00000000-0000-4000-8000-00000000dead", "of-someone-else"),
    base: undefined,
  });
  expect(await deviceDrafts(page)).toHaveLength(1);
  await page.goto("/hoc-sinh/tao-moi");
  await expect(page.getByText("Bước 1/3: Thông tin trẻ")).toBeVisible();
  await expect.poll(async () => (await deviceDrafts(page)).length).toBe(0);
  await expect(page.getByLabel("Họ và tên trẻ (bắt buộc)")).toHaveValue("");
});
