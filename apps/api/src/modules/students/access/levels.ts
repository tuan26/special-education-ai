import type { OrgRole } from "@sea/contracts";

/**
 * Per-child access levels at the APPLICATION layer (T028; contracts/permissions.md §3, data-model.md §3.1,
 * research R2-02). Pure function of the facts loaded for (caller, child). The SQL twin `app_student_levels`
 * (migration 0019) implements the same rule independently; parity is tested cell by cell (T010).
 */
export type AccessLevel = "S0" | "S1" | "S2" | "S2F" | "S3M" | "S3" | "P0";
export const ACCESS_LEVELS: readonly AccessLevel[] = ["S0", "S1", "S2", "S2F", "S3M", "S3", "P0"];

export type CareRole = "lead_teacher" | "teacher" | "lead_specialist" | "consulting_specialist";
export type EnrollmentStatus = "intake" | "active" | "paused" | "withdrawn" | "merged";
export type ConsentPurposeState = "granted" | "refused" | "withdrawn" | "conflict" | "none";

export interface StudentAccessFacts {
  /** Role the caller acts in (null = no active role in the context). */
  activeRole: OrgRole | null;
  /** The child in the caller's organization; null = not found / other organization. */
  student: { enrollmentStatus: EnrollmentStatus } | null;
  /** Membership active and organization active. */
  membershipActive: boolean;
  /** The active role is held now (not revoked) and covers the child's CURRENT branch (org-wide or that branch). */
  activeRoleCoversBranch: boolean;
  /** Effective assignments (started, not ended) of the caller's membership to this child. */
  careRoles: readonly CareRole[];
  /** A valid "access with reason" session: this user, this child, this active role, not ended, not expired. */
  reasonSessionValid: boolean;
  /** Verified account link of the caller + relationship verified and active. */
  parentLinkVerified: boolean;
  consent: { M1_EDUCATION_RECORD: ConsentPurposeState; M2_HEALTH_RECORD: ConsentPurposeState };
  /** The caller is the assignee of the open withdrawal follow-up for the purpose (FR-018). */
  withdrawalHandlerFor: { M1_EDUCATION_RECORD: boolean; M2_HEALTH_RECORD: boolean };
}

const EMPTY: ReadonlySet<AccessLevel> = new Set();
const hidesData = (s: ConsentPurposeState) => s === "withdrawn" || s === "conflict";

/**
 * Levels of the caller for one child. `applyConsent: false` gives the base levels (no consent-based removal),
 * used by the FR-018c essential-safety exception and functions that must not depend on consent.
 */
export function computeStudentLevels(
  f: StudentAccessFacts,
  opts: { applyConsent?: boolean } = {},
): ReadonlySet<AccessLevel> {
  if (!f.activeRole || !f.student || !f.membershipActive || !f.activeRoleCoversBranch) return EMPTY;
  const status = f.student.enrollmentStatus;
  let levels: AccessLevel[];

  switch (f.activeRole) {
    case "owner":
    case "branch_manager":
      levels = ["S0", "S1", "S2", "S2F", "S3M"];
      if (f.reasonSessionValid) levels.push("S3");
      break;
    case "specialist": {
      if (status === "withdrawn") return EMPTY;
      if (f.careRoles.includes("lead_specialist")) levels = ["S0", "S1", "S2", "S2F", "S3M", "S3"];
      else if (f.careRoles.includes("consulting_specialist")) {
        levels = ["S0", "S1", "S2", "S2F", "S3M"];
        if (f.reasonSessionValid) levels.push("S3");
      } else levels = ["S0"];
      break;
    }
    case "teacher":
      if (status === "withdrawn") return EMPTY;
      if (!f.careRoles.some((c) => c === "lead_teacher" || c === "teacher")) return EMPTY;
      levels = ["S0", "S2"];
      break;
    case "admin_staff":
      if (status === "withdrawn") return EMPTY; // FR-007a (migration 0034)
      levels = ["S0", "S1"];
      break;
    case "parent":
      if (!(status === "intake" || status === "active" || status === "paused") || !f.parentLinkVerified)
        return EMPTY;
      return new Set<AccessLevel>(["P0"]);
    default:
      return EMPTY;
  }

  if ((opts.applyConsent ?? true) && f.activeRole !== "owner") {
    if (hidesData(f.consent.M1_EDUCATION_RECORD) && !f.withdrawalHandlerFor.M1_EDUCATION_RECORD)
      levels = levels.filter((l) => l !== "S2" && l !== "S2F");
    if (hidesData(f.consent.M2_HEALTH_RECORD) && !f.withdrawalHandlerFor.M2_HEALTH_RECORD)
      levels = levels.filter((l) => l !== "S3M" && l !== "S3");
  }
  return new Set(levels);
}
