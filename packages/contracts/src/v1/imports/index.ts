import type { z } from "zod";
import * as us7 from "./us7.ts";

export * from "./us7.ts";

/**
 * API v1 contract for the `imports` area of Feature 002 (specs/002-student-profile/contracts/api-v1.md §8).
 * Every schema that should appear in openapi.json is listed in `importsComponents`; `scripts/generate-openapi.ts`
 * merges it into the document.
 */
export const importsComponents: Record<string, z.ZodType> = Object.fromEntries(
  Object.entries(us7).filter(([, v]) => typeof v === "object" && v !== null && "safeParse" in v),
) as Record<string, z.ZodType>;
