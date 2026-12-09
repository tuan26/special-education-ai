import { z } from "zod";

/** Consent purposes (FR-015, research R2-05). */
export const PurposeCode = z.enum([
  "M1_EDUCATION_RECORD",
  "M2_HEALTH_RECORD",
  "M3_CHILD_PHOTO",
  "M4_GUARDIAN_ONLINE_SHARING",
  "M5_AI_PROCESSING",
]);
export type PurposeCode = z.infer<typeof PurposeCode>;

/** Effective consent state of one purpose for one child (computed on read, plan "Ghi chú triển khai"). */
export const ConsentState = z.enum(["granted", "refused", "withdrawn", "conflict", "none"]);
export type ConsentState = z.infer<typeof ConsentState>;

/** Why the consent gate refused (contracts/internal-interfaces.md §3). */
export const ConsentDenyReason = z.enum([
  "consent_missing",
  "consent_refused",
  "consent_withdrawn",
  "consent_conflict",
  "real_data_locked",
  "unknown",
]);
export type ConsentDenyReason = z.infer<typeof ConsentDenyReason>;

/**
 * 409 body for `consent_required` / `real_data_locked` (contracts/api-v1.md "Quy ước"): only the purpose and the
 * reason code, never child data — `errors: [{ path: "purpose", message: <PurposeCode> }, { path: "reason", ... }]`.
 */
export const ConsentRequiredProblem = z.object({
  type: z.string(),
  title: z.string(),
  status: z.literal(409),
  code: z.enum(["consent_required", "real_data_locked"]),
  errors: z.tuple([
    z.object({ path: z.literal("purpose"), message: PurposeCode }),
    z.object({ path: z.literal("reason"), message: ConsentDenyReason }),
  ]),
});
export type ConsentRequiredProblem = z.infer<typeof ConsentRequiredProblem>;
