import type { Page } from "@playwright/test";
import { OWNER_PERMISSIONS, OWNER_SESSION, SESSION, stubCsrf, stubSession } from "./support";

/**
 * Feature 002 screens run against the SYNTHETIC student adapter (build with NEXT_PUBLIC_APP_ENV=test
 * NEXT_PUBLIC_STUDENT_DATA_SOURCE=mock, see apps/web/lib/students/README.md). Only GET /session is stubbed here.
 */
const STUDENT_MODULES = ["students"];

export const STUDENT_OWNER = {
  ...OWNER_SESSION,
  enabledModules: STUDENT_MODULES,
  permissions: [
    ...OWNER_PERMISSIONS,
    "student.read_minimal",
    "student.create",
    "assignment.manage",
    "guardian.manage",
    "import.run",
    "transfer.request",
    "transfer.decide",
  ],
};

/** Branch manager of the synthetic "Chi nhánh Hoa Sen" (the adapter maps an unknown branch id to it). */
export const STUDENT_MANAGER = {
  ...STUDENT_OWNER,
  user: { ...STUDENT_OWNER.user, displayName: "Quản lý Hoa Sen (GIẢ LẬP)" },
  activeRole: "branch_manager",
  roles: [{ ...SESSION.roles[0]!, role: "branch_manager" }],
  scopes: [
    { kind: "branch", branchId: SESSION.roles[0]!.branchId, branchName: "Chi nhánh Hoa Sen (GIẢ LẬP)" },
  ],
};

export const STUDENT_TEACHER = {
  ...SESSION,
  user: { ...SESSION.user, displayName: "Cô Mai Anh (GIẢ LẬP)" },
  enabledModules: STUDENT_MODULES,
  permissions: ["student.read_minimal", "profile.add_quick_items"],
};

export const STUDENT_SPECIALIST = {
  ...SESSION,
  user: { ...SESSION.user, displayName: "Chuyên gia Ngọc Lan (GIẢ LẬP)" },
  activeRole: "specialist",
  roles: [{ ...SESSION.roles[0]!, role: "specialist", branchId: null, branchName: null }],
  scopes: [{ kind: "org" }],
  enabledModules: STUDENT_MODULES,
  permissions: ["student.read_minimal", "profile.read"],
};

/** Synthetic child with a full profile (mock-fixtures.ts #1, "Trần Gia Bảo"). */
export const BAO_ID = "00000000-0000-7002-8000-000000000001";

export async function signInAs(page: Page, session: unknown) {
  await stubCsrf(page);
  await stubSession(page, () => session);
}
