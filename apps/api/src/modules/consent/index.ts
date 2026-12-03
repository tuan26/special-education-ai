/**
 * Public interface of the `consent` module (Feature 002, contracts/internal-interfaces.md, research R2-01, R2-05):
 * consent purposes, form versions, consent records/withdrawals, the shared consent gate (checkProcessing /
 * assertProcessing / openConsentCheckpoint), the data subject request register and platform data controls.
 *
 * Boundaries: `consent` must NOT import `students` (rule `consent-not-on-students`); it declares the
 * `ConsentSubjectDirectory` port, which `students` implements and registers at startup.
 *
 * Skeleton only (T004): the gate core is added by T029, the rest by lane B (US3).
 */
export const CONSENT_MODULE = "consent" as const;
