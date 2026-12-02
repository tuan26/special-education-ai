import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** WCAG 2.2 AA automated check (SC-008 / FR-036). */
export async function expectNoA11yViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
}

export const problem = (status: number, code: string) => ({
  status,
  contentType: "application/problem+json",
  body: JSON.stringify({ type: `https://errors.sea.invalid/${code}`, title: code, status, code }),
});

export const SESSION = {
  user: { id: "00000000-0000-7000-8000-000000000001", displayName: "Cô Lan (dữ liệu giả lập)" },
  mfaPending: false,
  activeOrg: null,
  activeRole: null,
  roles: [
    {
      orgId: "00000000-0000-7000-8000-0000000000aa",
      role: "teacher",
      branchId: "00000000-0000-7000-8000-0000000000bb",
    },
  ],
};
