import "./audit.ts";

/**
 * Public interface of the `consent` module (Feature 002, contracts/internal-interfaces.md §3, research R2-01, R2-05):
 * consent purposes and PURPOSE_GUARDS, the effective consent state, the shared consent gate (checkProcessing /
 * assertProcessing / openConsentCheckpoint), platform data controls and the ConsentSubjectDirectory port.
 *
 * Boundaries: `consent` must NOT import `students` (rule `consent-not-on-students`); it declares the
 * `ConsentSubjectDirectory` port, which `students` implements and registers at startup.
 * Gate core: T029. Recording consents/withdrawals, the data request register, form versions, settings, platform
 * data controls, the reminders job and routes: lane B (US3, T076–T080).
 */
export const CONSENT_MODULE = "consent" as const;
export { CONSENT_AUDIT_ACTIONS, type ConsentAuditAction } from "./audit.ts";
export {
  PURPOSE_CODES,
  PURPOSE_GUARDS,
  isPurposeCode,
  purposesGuarding,
  type PurposeCode,
} from "./domain/purposes.ts";
export {
  computeConsentState,
  type ConsentDecisionFact,
  type ConsentState,
  type ConsentStateResult,
} from "./domain/state.ts";
export {
  ConsentRequiredError,
  ConsentWithdrawnDuringJobError,
  type ConsentDenyReason,
} from "./domain/errors.ts";
export {
  registerConsentSubjectDirectory,
  resetConsentSubjectDirectory,
  type ConsentSubjectDirectory,
  type ConsentTimelineEvent,
  type RelationshipVerificationInput,
  type WithdrawalFollowupResult,
} from "./domain/directory.ts";
export {
  assertProcessing,
  checkProcessing,
  getConsentStates,
  getDataControls,
  openConsentCheckpoint,
  type ConsentCheckpoint,
  type ConsentStates,
  type DataControls,
  type GateDecision,
} from "./application/gate.ts";
// US3 (Lane B): routes, services and jobs.
export { consentRoutes, consentPlatformRoutes } from "./api/routes.ts";
export { recordConsent, verifyAndRecordConsent, getStudentConsents } from "./application/consent-service.ts";
export { recordWithdrawal } from "./application/withdrawal.ts";
export {
  closeDataRequest,
  createDataRequest,
  listDataRequests,
  updateDataRequest,
} from "./application/data-requests.ts";
export { getOrgDataControls, setOrgDataControls } from "./application/data-controls.ts";
export {
  CONSENT_REMINDER_ACTOR,
  DSR_DUE_REMINDERS_JOB,
  enqueueDsrDueReminders,
  enqueueDueDsrRemindersForAllOrgs,
  registerConsentJobs,
} from "./jobs.ts";
