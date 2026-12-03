import type { OrgRole } from "@sea/contracts";

/**
 * Session policy (FR-017, D-17c). Values in seconds. Multiple roles → strictest wins;
 * "remember device" only if every role allows it and the organization has not disabled it.
 */
export const ACCESS_TOKEN_TTL = 15 * 60;
const H = 3600;
const D = 24 * H;

interface RolePolicy {
  idle: number;
  absolute: number;
  remember: { idle: number; absolute: number } | null;
}

const POLICIES: Record<OrgRole, RolePolicy> = {
  teacher: { idle: 12 * H, absolute: 12 * H, remember: { idle: 7 * D, absolute: 30 * D } },
  specialist: { idle: 12 * H, absolute: 12 * H, remember: { idle: 7 * D, absolute: 30 * D } },
  parent: { idle: 12 * H, absolute: 12 * H, remember: { idle: 7 * D, absolute: 30 * D } },
  admin_staff: { idle: 12 * H, absolute: 12 * H, remember: null },
  owner: { idle: 12 * H, absolute: 12 * H, remember: null },
  branch_manager: { idle: 12 * H, absolute: 12 * H, remember: null },
};
const PLATFORM: RolePolicy = { idle: 1 * H, absolute: 8 * H, remember: null };

export interface ComputedPolicy {
  idleSeconds: number;
  absoluteSeconds: number;
  rememberDevice: boolean;
}

export function computeSessionPolicy(input: {
  roles: readonly OrgRole[];
  platformContext: boolean;
  rememberRequested: boolean;
  orgAllowsRemember?: boolean;
  /** Organization overrides may only shorten (FR-017). */
  orgMaxIdleSeconds?: number;
  orgMaxAbsoluteSeconds?: number;
}): ComputedPolicy {
  const policies = input.platformContext
    ? [PLATFORM]
    : input.roles.length
      ? input.roles.map((r) => POLICIES[r])
      : [POLICIES.teacher];
  const rememberAllowed =
    input.rememberRequested &&
    (input.orgAllowsRemember ?? true) &&
    policies.every((p) => p.remember !== null);
  let idle = Math.min(...policies.map((p) => (rememberAllowed ? p.remember!.idle : p.idle)));
  let absolute = Math.min(...policies.map((p) => (rememberAllowed ? p.remember!.absolute : p.absolute)));
  if (input.orgMaxIdleSeconds) idle = Math.min(idle, input.orgMaxIdleSeconds);
  if (input.orgMaxAbsoluteSeconds) absolute = Math.min(absolute, input.orgMaxAbsoluteSeconds);
  return { idleSeconds: idle, absoluteSeconds: absolute, rememberDevice: rememberAllowed };
}
