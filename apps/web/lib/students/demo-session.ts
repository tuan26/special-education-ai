import type { SessionView } from "../api/session";
import { STUDENT_DATA_KIND } from "./data-source";

/**
 * Interactive demo of Feature 002 WITHOUT the API (docs/demo/feature-002-demo.md). Only active in builds where the
 * synthetic adapter is allowed (NEXT_PUBLIC_APP_ENV development/test + NEXT_PUBLIC_STUDENT_DATA_SOURCE=mock); in
 * production `STUDENT_DATA_KIND` is the constant "http" and every function here returns nothing.
 * The chosen role key (not a token, no personal data) lives in sessionStorage of this tab only.
 */
const KEY = "sea.demo002.role";

const ORG = { id: "00000000-0000-7002-8000-000000000990", name: "Trung tâm Hoa Mai (GIẢ LẬP)" };
// Same synthetic branch as mock-fixtures.ts (not imported, so production bundles never pull the fixtures in).
const BRANCH = { id: "00000000-0000-7002-8000-000000000901", name: "Chi nhánh Hoa Sen (GIẢ LẬP)" };
const MANAGE = [
  "student.read_minimal",
  "student.create",
  "assignment.manage",
  "guardian.manage",
  "guardian.verify_relationship",
  "import.run",
  "transfer.request",
  "transfer.decide",
  "student.merge",
];

export const DEMO_ROLES = {
  "chu-tt": {
    role: "owner",
    name: "Chủ trung tâm (GIẢ LẬP)",
    branch: null,
    permissions: ["branch.read", "member.read", ...MANAGE],
  },
  "quan-ly": {
    role: "branch_manager",
    name: "Quản lý Hoa Sen (GIẢ LẬP)",
    branch: BRANCH,
    permissions: ["branch.read", "member.read", ...MANAGE],
  },
  "chuyen-gia": {
    role: "specialist",
    name: "Chuyên gia Ngọc Lan (GIẢ LẬP)",
    branch: null,
    permissions: ["student.read_minimal", "profile.read"],
  },
  "giao-vien": {
    role: "teacher",
    name: "Cô Mai Anh (GIẢ LẬP)",
    branch: BRANCH,
    permissions: ["student.read_minimal", "profile.add_quick_items"],
  },
} as const;
export type DemoRoleKey = keyof typeof DEMO_ROLES;

export function demoAvailable() {
  return STUDENT_DATA_KIND === "mock";
}

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function setDemoRole(key: DemoRoleKey | null) {
  if (!demoAvailable()) return;
  const s = storage();
  if (!s) return;
  if (key) s.setItem(KEY, key);
  else s.removeItem(KEY);
}

export function currentDemoRole(): DemoRoleKey | null {
  if (!demoAvailable()) return null;
  const v = storage()?.getItem(KEY);
  return v && v in DEMO_ROLES ? (v as DemoRoleKey) : null;
}

export function readDemoSession(): SessionView | null {
  const key = currentDemoRole();
  if (!key) return null;
  const r = DEMO_ROLES[key];
  const branch = r.branch;
  return {
    user: { id: `demo-${key}`, displayName: r.name, email: null, emailVerified: false, username: null },
    mfa: { enabled: false, verified: false, setupRequired: false, mandatory: false },
    mfaPending: false,
    isPlatformAdmin: false,
    platformContext: false,
    activeOrg: ORG,
    activeRole: r.role,
    roles: [
      {
        orgId: ORG.id,
        orgName: ORG.name,
        role: r.role,
        branchId: branch?.id ?? null,
        branchName: branch?.name ?? null,
      },
    ],
    scopes: branch ? [{ kind: "branch", branchId: branch.id, branchName: branch.name }] : [{ kind: "org" }],
    permissions: [...r.permissions],
    enabledModules: ["students"],
    rememberDevice: false,
    recovery: {
      missing: [],
      accountCodesRemaining: null,
      accountCodesLow: false,
      mfaCodesRemaining: null,
      mfaCodesLow: false,
    },
  };
}
