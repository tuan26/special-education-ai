import { registerAuditRedaction } from "../audit/index.ts";

/**
 * Identity audit catalog (T050, FR-026): auth.login.succeeded|failed, auth.lockout, auth.logout,
 * auth.mfa.enabled|verified|failed|disabled|factor_added|factor_removed|recovery_regenerated, auth.reauth,
 * auth.password.reset_requested|reset_completed|changed, auth.token_reuse_detected, auth.device.first_registered,
 * auth.device.new, session.context_switched, session.revoked, session.revoked_all_others, user.profile_updated,
 * platform.admin_added. Snapshots never contain secrets (the allow-list also refuses secret-like names).
 */
registerAuditRedaction("session", ["platform", "role"]);
registerAuditRedaction("user", ["displayName"]);
