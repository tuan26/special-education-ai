import type { OrgRole } from "@sea/contracts";

/**
 * Pure routing decisions for sign-in and the session gate (kept free of React so they can be unit-tested).
 */

export const ROUTES = {
  home: "/",
  login: "/dang-nhap",
  mfaSetup: "/thiet-lap-xac-thuc",
  mfaVerify: "/xac-thuc",
  chooseRole: "/chon-vai-tro",
  platformHome: "/nen-tang",
  profile: "/ca-nhan",
} as const;

/** Pages of the (app) group that a platform admin may also open while in platform context. */
const SHARED_WITH_PLATFORM = [ROUTES.profile];

/** Where to go after login or activation (POST /auth/login, /auth/activate response). */
export function afterSignInPath(result: { mfaRequired: boolean; mfaSetupRequired: boolean }): string {
  if (result.mfaSetupRequired) return ROUTES.mfaSetup;
  if (result.mfaRequired) return ROUTES.mfaVerify;
  return ROUTES.home;
}

export interface RoleAssignmentLike {
  orgId: string;
  orgName: string;
  role: OrgRole;
  branchId: string | null;
  branchName: string | null;
}

export interface GateSession {
  mfaPending: boolean;
  mfa: { setupRequired: boolean };
  isPlatformAdmin: boolean;
  platformContext: boolean;
  activeOrg: { id: string; name: string } | null;
  activeRole: OrgRole | null;
  roles: RoleAssignmentLike[];
}

export type RoleChoice =
  | {
      kind: "org";
      key: string;
      orgId: string;
      orgName: string;
      role: OrgRole;
      /** Branch names this role is limited to; empty when the role covers the whole organization. */
      branchNames: string[];
    }
  | { kind: "platform"; key: "platform" };

/** Distinct organization+role pairs (branches merged), then the platform context for platform admins. */
export function roleChoices(session: Pick<GateSession, "roles" | "isPlatformAdmin">): RoleChoice[] {
  const byKey = new Map<string, Extract<RoleChoice, { kind: "org" }> & { orgWide: boolean }>();
  for (const r of session.roles) {
    const key = `${r.orgId}|${r.role}`;
    let choice = byKey.get(key);
    if (!choice) {
      choice = {
        kind: "org",
        key,
        orgId: r.orgId,
        orgName: r.orgName,
        role: r.role,
        branchNames: [],
        orgWide: false,
      };
      byKey.set(key, choice);
    }
    if (r.branchId === null) choice.orgWide = true;
    else if (r.branchName && !choice.branchNames.includes(r.branchName))
      choice.branchNames.push(r.branchName);
  }
  const choices: RoleChoice[] = [...byKey.values()].map(({ orgWide, ...c }) => ({
    ...c,
    branchNames: orgWide ? [] : c.branchNames,
  }));
  if (session.isPlatformAdmin) choices.push({ kind: "platform", key: "platform" });
  return choices;
}

export const hasActiveContext = (s: Pick<GateSession, "platformContext" | "activeRole">) =>
  s.platformContext || s.activeRole !== null;

/** The "Đổi vai trò" entry is offered only when there is something to switch to. */
export const canSwitchRole = (s: Pick<GateSession, "roles" | "isPlatformAdmin">) => roleChoices(s).length > 1;

export function isCurrentChoice(s: GateSession, choice: RoleChoice): boolean {
  if (choice.kind === "platform") return s.platformContext;
  return !s.platformContext && s.activeOrg?.id === choice.orgId && s.activeRole === choice.role;
}

export type GateArea = "app" | "platform";
export type GateDecision = { kind: "render"; shell: "app" | "platform" } | { kind: "redirect"; to: string };

const matches = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

/**
 * SessionGate routing:
 * 1. MFA pending → finish MFA first (setup or verify).
 * 2. Platform area needs the platform context.
 * 3. No active context but something to choose → role picker (it applies a single choice by itself).
 * 4. Platform context inside the organization area → platform home, except shared pages (profile).
 */
export function decideGate(s: GateSession, area: GateArea, pathname: string): GateDecision {
  if (s.mfaPending) return { kind: "redirect", to: s.mfa.setupRequired ? ROUTES.mfaSetup : ROUTES.mfaVerify };

  if (area === "platform") {
    if (s.platformContext) return { kind: "render", shell: "platform" };
    return { kind: "redirect", to: s.isPlatformAdmin ? ROUTES.chooseRole : ROUTES.home };
  }

  if (s.platformContext) {
    return SHARED_WITH_PLATFORM.some((p) => matches(pathname, p))
      ? { kind: "render", shell: "platform" }
      : { kind: "redirect", to: ROUTES.platformHome };
  }
  if (!hasActiveContext(s) && roleChoices(s).length > 0) return { kind: "redirect", to: ROUTES.chooseRole };
  return { kind: "render", shell: "app" };
}

/** Roles that must use two-step verification (mirrors the API's MFA_REQUIRED_ROLES; display hint only). */
const MFA_MANDATORY_ROLES: readonly OrgRole[] = ["owner", "branch_manager"];
export const mfaMandatory = (s: Pick<GateSession, "roles" | "isPlatformAdmin">) =>
  s.isPlatformAdmin || s.roles.some((r) => MFA_MANDATORY_ROLES.includes(r.role));
