import type { z } from "zod";
import { ConsentDenyReason, ConsentRequiredProblem, ConsentState, PurposeCode } from "./common.ts";
import * as us3 from "./us3.ts";

export * from "./common.ts";
export * from "./us3.ts";

/**
 * API v1 contract for the `consent` area of Feature 002 (specs/002-student-profile/contracts/api-v1.md).
 * Common schemas: T036; each user story adds its own. Every schema that should appear in openapi.json is listed in
 * `consentComponents`; `scripts/generate-openapi.ts` merges it into the document.
 */
const us3Components: Record<string, z.ZodType> = Object.fromEntries(
  Object.entries(us3).filter(([, v]) => typeof v === "object" && v !== null && "safeParse" in v),
) as Record<string, z.ZodType>;

export const consentComponents: Record<string, z.ZodType> = {
  PurposeCode,
  ConsentState,
  ConsentDenyReason,
  ConsentRequiredProblem,
  ...us3Components,
};
