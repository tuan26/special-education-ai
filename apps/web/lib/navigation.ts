import type { OrgRole } from "@sea/contracts";
import { vi } from "@/messages/vi";

/**
 * Role-based menus (T037, FR-036, Master Requirements §5.2–5.5, ux-design.md §2–§5).
 * Four interface groups. An item is shown only when
 * - its module is enabled for the organization (`module: null` = core),
 * - the active role has its `permission` (any of the listed actions, from GET /session `permissions`), and
 * - its page is built (`available !== false`).
 * So the UI never offers a feature that is not built or not allowed.
 *
 * Student records ("Học sinh", "Yêu cầu dữ liệu") belong to the always-on `core` module (spec 002: "002 không
 * thêm khóa module mới"), so they are gated by permission only.
 */
export type NavGroup = "teacher" | "specialist" | "parent" | "management";

export interface NavItem {
  key: string;
  label: string;
  /** Short label for the mobile bottom bar. */
  shortLabel?: string;
  href: string;
  icon:
    | "home"
    | "students"
    | "record"
    | "reports"
    | "user"
    | "review"
    | "assessment"
    | "iep"
    | "progress"
    | "library"
    | "branches"
    | "staff"
    | "schedule"
    | "quality"
    | "finance"
    | "settings"
    | "child"
    | "activity"
    | "messages";
  module: string | null;
  /** Shown only when the session has at least one of these permissions. */
  permission?: readonly string[];
  /** `false` while the page is not built yet (core items gated only by permission). */
  available?: boolean;
  /** Primary action rendered emphasised in the bottom bar (teacher "Ghi nhận"). */
  primary?: boolean;
}

const n = vi.nav;

/**
 * "Học sinh" (T038, Feature 002): shown to roles holding `student.read_minimal` (owner, branch manager, admin staff,
 * assigned teacher/specialist — contracts/permissions.md). Parents never get it; they have "Con của tôi".
 */
export const STUDENT_READ = ["student.read_minimal"] as const;

export const MENUS: Record<NavGroup, NavItem[]> = {
  teacher: [
    { key: "today", label: n.teacher.today, href: "/", icon: "home", module: null },
    {
      key: "students",
      label: n.teacher.students,
      href: "/hoc-sinh",
      icon: "students",
      module: null,
      permission: STUDENT_READ,
    },
    {
      key: "record",
      label: n.teacher.sessionLog,
      shortLabel: n.teacher.sessionLogShort,
      href: "/ghi-nhan",
      icon: "record",
      module: "session_logs",
      primary: true,
    },
    { key: "reports", label: n.teacher.reports, href: "/bao-cao", icon: "reports", module: "reports" },
    { key: "profile", label: n.teacher.profile, href: "/ca-nhan", icon: "user", module: null },
  ],
  specialist: [
    {
      key: "review",
      label: n.specialist.reviewQueue,
      shortLabel: n.specialist.reviewQueueShort,
      href: "/",
      icon: "review",
      module: null,
    },
    {
      key: "students",
      label: n.specialist.students,
      href: "/hoc-sinh",
      icon: "students",
      module: null,
      permission: STUDENT_READ,
    },
    {
      key: "assessments",
      label: n.specialist.assessments,
      href: "/danh-gia",
      icon: "assessment",
      module: "assessments",
    },
    {
      key: "iep",
      label: n.specialist.iep,
      shortLabel: n.specialist.iepShort,
      href: "/iep",
      icon: "iep",
      module: "iep",
    },
    { key: "progress", label: n.specialist.progress, href: "/tien-bo", icon: "progress", module: "progress" },
    { key: "library", label: n.specialist.library, href: "/thu-vien", icon: "library", module: "library" },
    { key: "profile", label: n.profile, href: "/ca-nhan", icon: "user", module: null },
  ],
  parent: [
    { key: "child", label: n.parent.myChild, href: "/con-cua-toi", icon: "child", module: null },
    { key: "progress", label: n.parent.progress, href: "/tien-bo", icon: "progress", module: "progress" },
    { key: "reports", label: n.parent.reports, href: "/bao-cao", icon: "reports", module: "reports" },
    {
      key: "home",
      label: n.parent.homeActivities,
      shortLabel: n.parent.homeActivitiesShort,
      href: "/o-nha",
      icon: "activity",
      module: "home_activities",
    },
    { key: "messages", label: n.parent.messages, href: "/trao-doi", icon: "messages", module: "messages" },
    { key: "profile", label: n.profile, href: "/ca-nhan", icon: "user", module: null },
  ],
  management: [
    { key: "overview", label: n.manager.overview, href: "/", icon: "home", module: null },
    {
      key: "branches",
      label: n.manager.branches,
      href: "/chi-nhanh",
      icon: "branches",
      module: null,
      permission: ["branch.read"],
    },
    {
      key: "students",
      label: n.manager.students,
      href: "/hoc-sinh",
      icon: "students",
      module: null,
      permission: STUDENT_READ,
    },
    {
      key: "dataRequests",
      label: n.manager.dataRequests,
      href: "/yeu-cau-du-lieu",
      icon: "review",
      module: null,
      permission: ["dsr.record", "dsr.process"],
    },
    {
      key: "staff",
      label: n.manager.staff,
      href: "/nhan-su",
      icon: "staff",
      module: null,
      permission: ["member.read"],
    },
    { key: "schedule", label: n.manager.schedule, href: "/lich-hoc", icon: "schedule", module: "schedule" },
    { key: "quality", label: n.manager.quality, href: "/chat-luong", icon: "quality", module: "quality" },
    { key: "finance", label: n.manager.finance, href: "/tai-chinh", icon: "finance", module: "finance" },
    {
      key: "settings",
      label: n.manager.settings,
      href: "/cai-dat",
      icon: "settings",
      module: null,
      permission: ["org.update", "audit.read"],
    },
    { key: "profile", label: n.profile, href: "/ca-nhan", icon: "user", module: null },
  ],
};

export function groupForRole(role: OrgRole): NavGroup {
  switch (role) {
    case "teacher":
      return "teacher";
    case "specialist":
      return "specialist";
    case "parent":
      return "parent";
    default:
      return "management";
  }
}

/** Items visible for a role, given enabled modules and the role's permissions (FR-003, FR-036). */
export function menuFor(
  role: OrgRole,
  enabledModules: readonly string[],
  permissions: readonly string[] = [],
): NavItem[] {
  const enabled = new Set(enabledModules);
  const granted = new Set(permissions);
  return MENUS[groupForRole(role)].filter(
    (item) =>
      item.available !== false &&
      (item.module === null || enabled.has(item.module)) &&
      (!item.permission || item.permission.some((p) => granted.has(p))),
  );
}

/** Mobile bottom bar shows at most 5 items; the rest go under "Thêm". */
export function splitForBottomBar(items: NavItem[], max = 5): { bar: NavItem[]; overflow: NavItem[] } {
  if (items.length <= max) return { bar: items, overflow: [] };
  return { bar: items.slice(0, max - 1), overflow: items.slice(max - 1) };
}
