/**
 * Recovery prevention rules (T093, FR-013c(a), FR-013e, D-24a).
 * Accounts holding an MFA-mandatory role, platform administrators and accounts in several organizations must keep
 * at least two recovery methods: (1) unused recovery codes AND (2) a verified e-mail or a second authenticator.
 * Until then they are reminded, and administrative powers are blocked.
 */
export interface RecoveryState {
  needsTwoMethods: boolean;
  hasRecoveryCodes: boolean;
  hasVerifiedEmail: boolean;
  authenticatorCount: number;
  accountCodesRemaining: number | null;
}

export function recoveryMethodsMissing(s: RecoveryState): ("recovery_codes" | "email_or_second_device")[] {
  if (!s.needsTwoMethods) return [];
  const missing: ("recovery_codes" | "email_or_second_device")[] = [];
  if (!s.hasRecoveryCodes) missing.push("recovery_codes");
  if (!s.hasVerifiedEmail && s.authenticatorCount < 2) missing.push("email_or_second_device");
  return missing;
}

/** Username accounts are reminded to regenerate account recovery codes when 2 or fewer remain (FR-013a(b)). */
export const ACCOUNT_CODES_LOW = 2;

/** C3 (identity re-verification for privileged / multi-organization accounts) is not activated in the pilot. */
export const RECOVERY_C3_ENABLED = false;

/** D-24a: recommend (never force) a second owner; the "require two owners" switch exists but is off by default. */
export const REQUIRE_TWO_OWNERS_DEFAULT = false;
