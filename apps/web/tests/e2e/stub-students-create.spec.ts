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
