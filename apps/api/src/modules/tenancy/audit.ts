import { registerAuditRedaction } from "../audit/index.ts";

/**
 * Tenancy audit catalog (T050, FR-026, FR-027). Only these snapshot fields are kept in before/after;
 * every other field is dropped by the allow-list.
 * Actions: org.created, org.updated, org.suspended, org.reactivated, invitation.sent, invitation.resent,
 * invitation.revoked, membership.activated, membership.deactivated, membership.reactivated, role.granted,
 * role.revoked, branch.created, branch.updated, branch.deactivated, branch.activated, member.username_created,
 * member.account_replaced, module.enabled, module.disabled, tenant.context_rejected; 002 T191: org.branch_code_changed
 * (before/after `branchCode` only — branch codes are not personal data).
 */
registerAuditRedaction("organization", [
  "name",
  "status",
  "displayName",
  "address",
  "contactPhone",
  "timezone",
  "contactEmail",
]);
registerAuditRedaction("invitation", ["roles"]);
registerAuditRedaction("membership", ["roles", "status"]);
registerAuditRedaction("role_assignment", ["role", "branchId"]);
registerAuditRedaction("branch", ["name", "branchCode", "address", "phone", "status"]);
registerAuditRedaction("module", ["moduleKey", "enabled"]);
