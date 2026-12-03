import type { z } from "zod";

/**
 * API v1 contract skeleton for the `students` area of Feature 002 (specs/002-student-profile/contracts/api-v1.md).
 * Schemas are added by later tasks (T036 common schemas, then each user story). Every schema that should appear in
 * openapi.json is listed in `studentsComponents`; `scripts/generate-openapi.ts` merges it into the document.
 */
export const studentsComponents: Record<string, z.ZodType> = {};
