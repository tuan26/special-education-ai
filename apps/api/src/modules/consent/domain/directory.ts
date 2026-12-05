import type { Kysely } from "kysely";
import type { DB } from "../../../db/types.ts";
import type { TenantContext } from "../../authz/index.ts";
import type { PurposeCode } from "./purposes.ts";

/**
 * Reverse port (R2-01): `consent` must not import `students`; `students` implements this and registers it at
 * startup (lane B: students/guardians/consent-directory.ts). Without a registration the gate denies everything.
 * `db` is a transaction already carrying the caller's DB context (RLS applies).
 */
export interface ConsentSubjectDirectory {
  studentExistsInScope(
    db: Kysely<DB>,
    ctx: TenantContext,
    studentId: string,
  ): Promise<{ branchId: string; isSynthetic: boolean } | null>;
  relationshipCanConsent(
    db: Kysely<DB>,
    ctx: TenantContext,
    relationshipId: string,
    studentId: string,
  ): Promise<boolean>;
  onPurposeWithdrawn(
    db: Kysely<DB>,
    ctx: TenantContext,
    studentId: string,
    purpose: PurposeCode,
  ): Promise<void>;
}

let directory: ConsentSubjectDirectory | null = null;

export function registerConsentSubjectDirectory(d: ConsentSubjectDirectory): void {
  if (directory) throw new Error("ConsentSubjectDirectory already registered");
  directory = d;
}
export function consentSubjectDirectory(): ConsentSubjectDirectory | null {
  return directory;
}
/** Test helper only. */
export function resetConsentSubjectDirectory(): void {
  directory = null;
}
