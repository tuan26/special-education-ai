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
  mfa: { enabled: false, verified: false, setupRequired: false, mandatory: false },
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
  recovery: {
    missing: [] as ("recovery_codes" | "email_or_second_device")[],
    accountCodesRemaining: null as number | null,
    accountCodesLow: false,
  },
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

export const BRANCH_2 = "00000000-0000-7000-8000-0000000000bc";
export const OWNER_PERMISSIONS = [
  "org.read",
  "org.update",
  "module.read",
  "branch.read",
  "branch.create",
  "branch.update",
  "branch.set_status",
  "member.read",
  "member.invite",
  "member.create_username",
  "member.assign_role",
  "member.deactivate",
  "recovery.org_assist",
  "member.replace_account",
  "audit.read",
  "export.org_admin",
  "export.audit_events",
];

/** Owner of a synthetic centre, MFA on (mandatory), context chosen. */
export const OWNER_SESSION = {
  ...SESSION,
  user: { ...SESSION.user, displayName: "Chủ trung tâm (giả lập)", email: "chu.tt@vi-du.invalid" },
  mfa: { enabled: true, verified: true, setupRequired: false, mandatory: true },
  activeRole: "owner",
  roles: [{ ...SESSION.roles[0]!, role: "owner", branchId: null, branchName: null }],
  scopes: [{ kind: "org" }],
  permissions: OWNER_PERMISSIONS,
};

/** Branch manager of Chi nhánh 1 (giả lập). */
export const MANAGER_SESSION = {
  ...OWNER_SESSION,
  user: { ...SESSION.user, displayName: "Quản lý CN 1 (giả lập)", email: "ql.cn1@vi-du.invalid" },
  activeRole: "branch_manager",
  roles: [{ ...SESSION.roles[0]!, role: "branch_manager" }],
  scopes: [{ kind: "branch", branchId: BRANCH_1, branchName: "Chi nhánh 1 (giả lập)" }],
  permissions: [
    "org.read",
    "module.read",
    "branch.read",
    "branch.update",
    "member.read",
    "member.invite",
    "member.create_username",
    "member.assign_role",
    "member.deactivate",
    "recovery.org_assist",
    "member.replace_account",
    "audit.read",
    "export.audit_events",
  ],
};

export const BRANCHES = [
  {
    id: BRANCH_1,
    code: "CN001",
    name: "Chi nhánh 1 (giả lập)",
    address: "Số 1 Phố Mẫu, Hà Nội (giả lập)",
    phone: "0240000001",
    status: "active",
    version: 2,
    createdAt: "2026-11-01T01:00:00Z",
    managers: [{ userId: "00000000-0000-7000-8000-000000000011", displayName: "Quản lý CN 1 (giả lập)" }],
  },
  {
    id: BRANCH_2,
    code: "CN002",
    name: "Chi nhánh 2 (giả lập)",
    address: null,
    phone: null,
    status: "inactive",
    version: 1,
    createdAt: "2026-11-02T01:00:00Z",
    managers: [],
  },
];
