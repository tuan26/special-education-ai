import { registerAuditRedaction } from "../audit/index.ts";

/**
 * Consent audit catalog (T034, R2-15, FR-076; contracts/api-v1.md §10). Consent decisions and gate refusals target the
 * child (`target_type = 'student'`, allow-list in students/audit.ts); form versions, data requests and platform data
 * controls have their own allow-lists: IDs, statuses, flags only — never the form text or a requester's details.
 */
export const CONSENT_AUDIT_ACTIONS = [
  "consent.recorded",
  "consent.withdrawn",
  "consent.form_version_created",
  "consent.gate.denied",
  "consent.settings_updated",
  "dsr.created",
  "dsr.updated",
  "dsr.closed",
  "platform.data_controls.changed",
] as const;
export type ConsentAuditAction = (typeof CONSENT_AUDIT_ACTIONS)[number];

export const CONSENT_AUDIT_FIELDS = {
  consent_form_version: ["versionLabel", "effectiveFrom", "purposes", "status"],
  data_request: ["requestType", "status", "assigneeUserId", "dueOn", "studentId", "relationshipId", "reason"],
  consent_settings: ["secondVerifierRequired", "version", "dsrDueDays", "dsrWarningDays"],
  org_data_controls: ["realDataEnabled", "guardianV2Enabled", "bulkVerificationEnabled"],
} as const;

for (const [targetType, fields] of Object.entries(CONSENT_AUDIT_FIELDS))
  registerAuditRedaction(targetType, fields);
