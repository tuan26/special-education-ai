import type { Kysely } from "kysely";
import type { DB } from "../../../db/types.ts";
import type { TenantContext } from "../../authz/index.ts";
import type { PurposeCode } from "./purposes.ts";

/** V1 relationship verification input (FR-027): evidence TYPES only, never numbers or copies. */
export interface RelationshipVerificationInput {
  method: "V1_IN_PERSON_ORIGINALS" | "V2_PRIOR_ENROLLMENT_RECORDS";
  evidenceTypes: readonly string[];
  note?: string | undefined;
}

/** S1 timeline event of a consent decision or withdrawal (FR-046), one per purpose. */
export interface ConsentTimelineEvent {
  studentId: string;
  kind: "recorded" | "withdrawn";
  purpose: PurposeCode;
  recordId: string;
  occurredOn: string;
}

/**
 * What the withdrawal follow-up did (FR-018c): "applied" = shared recommendations revoked / essential-safety notes
 * set to needs_review (or nothing to do for this purpose); "deferred" = the caller's levels do not let it change those
 * rows (e.g. admin staff, who has no S2/S3M): the open "withdrawal_followup" item stays the place where an owner or
 * branch manager applies it (consent re-runs this hook when they process the item). Data is hidden by RLS either way.
 */
export type WithdrawalFollowupResult = "applied" | "deferred";

/**
 * Reverse port (R2-01): `consent` must not import `students`; `students` implements this and registers it at
 * startup (lane B: students/guardians/consent-directory.ts). Without a registration the gate denies everything.
 * `db` is a transaction already carrying the caller's DB context (RLS applies).
 * US3 (Lane B) added verifyRelationship (FR-016a: verification and consent in one transaction, without consent
 * importing students) and appendTimelineEvent (FR-046 consent events live in the students timeline).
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
  ): Promise<WithdrawalFollowupResult>;
  /**
   * V1 verification of one relationship of `studentId` (role, scope, V2/bulk locks, audit
   * `guardian.relationship.verified` are the implementation's job). Throws 404 / 422 method_locked.
   */
  verifyRelationship(
    db: Kysely<DB>,
    ctx: TenantContext,
    meta: { ip: string; requestId: string },
    relationshipId: string,
    studentId: string | null,
    input: RelationshipVerificationInput,
  ): Promise<{ studentId: string; branchId: string; verifiedAt: Date }>;
  appendTimelineEvent(db: Kysely<DB>, ctx: TenantContext, e: ConsentTimelineEvent): Promise<void>;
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
