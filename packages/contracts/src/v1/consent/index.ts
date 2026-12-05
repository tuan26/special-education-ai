import type { z } from "zod";
import { ConsentDenyReason, ConsentRequiredProblem, ConsentState, PurposeCode } from "./common.ts";

export * from "./common.ts";

/**
 * API v1 contract for the `consent` area of Feature 002 (specs/002-student-profile/contracts/api-v1.md).
 * Common schemas: T036; each user story adds its own. Every schema that should appear in openapi.json is listed in
 * `consentComponents`; `scripts/generate-openapi.ts` merges it into the document.
 */
export const consentComponents: Record<string, z.ZodType> = {
  PurposeCode,
  ConsentState,
  ConsentDenyReason,
  ConsentRequiredProblem,
};
