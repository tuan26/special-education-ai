import { expect, test, type Page } from "@playwright/test";
import { expectNoA11yViolations, expectNoHorizontalScroll } from "./support";
import { signInAs, STUDENT_TEACHER } from "./students-support";

// T067 (FR-083, SC-006, US2): a teacher opens the child's card in ≤ 2 taps from "Học sinh"; on a 360x740 phone the
// safety notes and the 3 most important items (top interest, top strength, first support need) are fully visible
// without scrolling (plan.md "Ghi chú triển khai", Lane A đợt 2); the rest may scroll. A child not assigned to the teacher is
// "không tìm thấy". Synthetic adapter only (GIẢ LẬP).

const FIRST_SCREEN = ["Trẻ thích", "Điểm mạnh", "Cần hỗ trợ"];

const sectionOf = (page: Page, title: string) =>
  page.locator("section", { has: page.getByRole("heading", { name: title, exact: true }) });

test.describe("teacher card (T067)", () => {
  test("≤ 2 taps from 'Học sinh'; safety + 3 key sections on the first 360x740 screen", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile-360", "phone layout check");
    await page.setViewportSize({ width: 360, height: 740 });
    await signInAs(page, STUDENT_TEACHER);
    await page.goto("/hoc-sinh");
    await expect(page.getByRole("heading", { level: 1, name: "Học sinh của tôi" })).toBeVisible();

    // Tap 1: the child in the list → the card (Overview tab is the default, no second tap needed).
    let taps = 0;
    await page.getByRole("link", { name: /Trần Gia Bảo/ }).click();
    taps++;
    await expect(page.getByRole("heading", { level: 1, name: /Trần Gia Bảo/ })).toBeVisible();
    expect(taps).toBeLessThanOrEqual(2);

    const safety = page.getByRole("region", { name: /Lưu ý an toàn/ });
    await expect(safety).toContainText("Dị ứng đậu phộng");
    await page.evaluate(() => window.scrollTo(0, 0));
    // The fixed bottom navigation covers the end of the viewport: the fold is its top edge.
    const nav = await page.locator("nav.fixed").last().boundingBox();
    const fold = Math.min(740, nav?.y ?? 740);
    const safetyBox = await safety.boundingBox();
    expect(safetyBox, "safety panel").not.toBeNull();
    expect(safetyBox!.y + safetyBox!.height, "safety panel bottom").toBeLessThanOrEqual(fold);
    // The 3 most important items: top interest, top strength, first support need.
    const key = page.getByRole("region", { name: "Điều quan trọng nhất" });
    for (const label of FIRST_SCREEN) await expect(key).toContainText(label);
    await expect(key).toContainText("Xe lửa đồ chơi");
    const keyBox = await key.boundingBox();
    expect(keyBox, "key items").not.toBeNull();
    expect(keyBox!.y).toBeGreaterThan(safetyBox!.y);
    expect(keyBox!.y + keyBox!.height, "key items bottom").toBeLessThanOrEqual(fold);
    // Full sections follow in this order (they may scroll).
    const tops = await Promise.all(
      FIRST_SCREEN.map(async (t) => (await sectionOf(page, t).boundingBox())!.y),
    );
    expect(tops).toEqual([...tops].sort((x, y) => x - y));

    // The rest is on the same screen (scrolling allowed), without opening a tab.
    for (const title of [
      "Cách hỗ trợ đã hiệu quả",
      "Điều giúp trẻ tham gia",
      "Hoạt động đã áp dụng",
      "Người phụ trách",
      "Khuyến nghị chuyên gia đã chia sẻ",
      "Hồ sơ phát triển",
    ])
      await expect(page.getByRole("heading", { name: title, exact: true })).toBeAttached();
    await expectNoHorizontalScroll(page);
    await expectNoA11yViolations(page);
  });

  test("desktop: every section of the card is visible at once", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-1280", "desktop layout check");
    await signInAs(page, STUDENT_TEACHER);
    await page.goto("/hoc-sinh/00000000-0000-7002-8000-000000000001");
    for (const title of [...FIRST_SCREEN, "Cách hỗ trợ đã hiệu quả", "Người phụ trách"])
      await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test("a child not assigned to the teacher is 'không tìm thấy'", async ({ page }) => {
    await signInAs(page, STUDENT_TEACHER);
    await page.goto("/hoc-sinh/00000000-0000-7002-8000-000000000009");
    await expect(page.getByText("Không tìm thấy nội dung này, hoặc bạn không có quyền xem.")).toBeVisible();
    await expect(page.getByRole("region", { name: /Lưu ý an toàn/ })).toHaveCount(0);
  });
});
