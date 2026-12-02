import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, type Request, type Route } from "@playwright/test";

/** WCAG 2.2 AA automated check (SC-008 / FR-036). */
export async function expectNoA11yViolations(page: Page) {
  // Client-side navigation sets document.title a moment after the new page renders.
  await expect(page).toHaveTitle(/\S/);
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

// Synthetic identifiers only (no real people or centres).
export const ORG_A = "00000000-0000-7000-8000-0000000000aa";
export const ORG_B = "00000000-0000-7000-8000-0000000000ab";
export const BRANCH_1 = "00000000-0000-7000-8000-0000000000bb";

/** GET /session for a teacher with one role (the server already picked the context). */
export const SESSION = {
  user: {
    id: "00000000-0000-7000-8000-000000000001",
    displayName: "Cô Lan (dữ liệu giả lập)",
    email: "co.lan@vi-du.invalid",
    username: null,
  },
  mfa: { enabled: false, verified: false, setupRequired: false },
  mfaPending: false,
  isPlatformAdmin: false,
  platformContext: false,
  activeOrg: { id: ORG_A, name: "Trung tâm Hoa Mai (giả lập)" },
  activeRole: "teacher",
  roles: [
    {
      orgId: ORG_A,
      orgName: "Trung tâm Hoa Mai (giả lập)",
      role: "teacher",
      branchId: BRANCH_1,
      branchName: "Chi nhánh 1 (giả lập)",
    },
  ],
  scopes: [{ kind: "branch", branchId: BRANCH_1, branchName: "Chi nhánh 1 (giả lập)" }],
  permissions: [] as string[],
  enabledModules: [] as string[],
  rememberDevice: false,
};
export type SessionFixture = typeof SESSION;

export const json = (body: unknown, status = 200) => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});

export const validationProblem = (errors: { path: string; message: string }[]) => ({
  status: 400,
  contentType: "application/problem+json",
  body: JSON.stringify({
    type: "https://errors.sea.invalid/validation_failed",
    title: "validation_failed",
    status: 400,
    code: "validation_failed",
    errors,
  }),
});

type Handler = (route: Route, request: Request) => unknown;

/** Stub one API endpoint by exact path (+ optional method); other methods fall through. */
export async function stubApi(page: Page, method: string, path: string, handler: Handler) {
  await page.route(
    (url) => url.pathname === `/api/v1${path}`,
    (route, request) => (request.method() === method ? handler(route, request) : route.fallback()),
  );
}

export async function stubCsrf(page: Page) {
  await stubApi(page, "GET", "/auth/csrf", (r) => r.fulfill(json({ csrfToken: "x" })));
}

/** Serves GET /session from a mutable getter so tests can change it mid-flow. */
export async function stubSession(page: Page, get: () => unknown) {
  await stubApi(page, "GET", "/session", (r) => {
    const s = get();
    return s ? r.fulfill(json(s)) : r.fulfill(problem(401, "unauthenticated"));
  });
}

/** U2 / 360 px: the page must never scroll sideways. */
export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
}
