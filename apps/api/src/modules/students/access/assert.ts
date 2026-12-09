import { type Kysely, type Transaction, sql } from "kysely";
import { withDbContext } from "../../../db/context.ts";
import type { DB } from "../../../db/types.ts";
import { NotFoundError } from "../../../shared/errors.ts";
import { recordAuditDetached } from "../../audit/index.ts";
import {
  type SubjectAccessProvider,
  type TenantContext,
  registerSubjectAccessProvider,
} from "../../authz/index.ts";
import {
  ACCESS_LEVELS,
  type AccessLevel,
  type CareRole,
  type ConsentPurposeState,
  type EnrollmentStatus,
  type StudentAccessFacts,
  computeStudentLevels,
} from "./levels.ts";

/**
 * Per-child access at the APPLICATION layer (T028, FR-022, FR-025): facts loader + assertStudentLevel +
 * SubjectAccessProvider "student". Runs BEFORE any query; RLS (`app_student_levels`) is the independent second layer.
 * No caching: every call reads the current facts, so a lost assignment/role takes effect on the next request (SC-004).
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONSENT_STATES: readonly ConsentPurposeState[] = [
  "granted",
  "refused",
  "withdrawn",
  "conflict",
  "none",
];
const asConsent = (v: unknown): ConsentPurposeState =>
  CONSENT_STATES.includes(v as ConsentPurposeState) ? (v as ConsentPurposeState) : "conflict"; // unknown → hide

interface FactsRow {
  found: boolean;
  enrollment_status: string | null;
  membership_active: boolean;
  role_covers_branch: boolean;
  care_roles: string[] | null;
  session_valid: boolean;
  parent_link_verified: boolean;
  m1_state: string;
  m2_state: string;
  m1_handler: boolean;
  m2_handler: boolean;
}

/** Loads the facts for (caller in the transaction's DB context, child). Must run inside withDbContext. */
export async function loadStudentAccessFacts(
  trx: Transaction<DB>,
  ctx: Pick<TenantContext, "activeRole">,
  studentId: string,
): Promise<StudentAccessFacts> {
  const r = (await sql<FactsRow>`select * from app_student_access_facts(${studentId}::uuid)`.execute(trx))
    .rows[0];
  const found = !!r?.found && r.enrollment_status !== null;
  return {
    activeRole: ctx.activeRole ?? null,
    student: found ? { enrollmentStatus: r!.enrollment_status as EnrollmentStatus } : null,
    membershipActive: !!r?.membership_active,
    activeRoleCoversBranch: !!r?.role_covers_branch,
    careRoles: (r?.care_roles ?? []) as CareRole[],
    reasonSessionValid: !!r?.session_valid,
    parentLinkVerified: !!r?.parent_link_verified,
    consent: { M1_EDUCATION_RECORD: asConsent(r?.m1_state), M2_HEALTH_RECORD: asConsent(r?.m2_state) },
    withdrawalHandlerFor: { M1_EDUCATION_RECORD: !!r?.m1_handler, M2_HEALTH_RECORD: !!r?.m2_handler },
  };
}

const dbContextOf = (ctx: TenantContext) => ({
  organizationId: ctx.organizationId,
  userId: ctx.userId,
  activeRole: ctx.activeRole,
});

/** Levels of the caller for one child; empty = not found or out of scope. Errors propagate (callers deny). */
export async function getStudentLevels(
  db: Kysely<DB>,
  ctx: TenantContext,
  studentId: string,
  opts: { applyConsent?: boolean } = {},
): Promise<ReadonlySet<AccessLevel>> {
  if (!UUID.test(studentId)) return new Set();
  const facts = await withDbContext(db, dbContextOf(ctx), (trx) =>
    loadStudentAccessFacts(trx, ctx, studentId),
  );
  return computeStudentLevels(facts, opts);
}

/** Thrown error is a plain 404 (indistinguishable from a missing child, FR-023) flagged as already audited. */
export type AuditedNotFound = ReturnType<typeof NotFoundError> & { audited: true };

/**
 * Throws 404 + audit `access.denied` (target = the child) when the caller lacks `level` for the child, including
 * any error while loading the facts (fail closed). Route-level onError hooks can skip errors with `audited`.
 */
export async function assertStudentLevel(
  db: Kysely<DB>,
  ctx: TenantContext,
  studentId: string,
  level: AccessLevel,
): Promise<void> {
  let ok: boolean;
  try {
    ok = ACCESS_LEVELS.includes(level) && (await getStudentLevels(db, ctx, studentId)).has(level);
  } catch {
    ok = false;
  }
  if (ok) return;
  await recordAuditDetached(db, {
    organizationId: ctx.organizationId,
    actorType: "user",
    actorUserId: ctx.userId,
    action: "access.denied",
    targetType: "student",
    targetId: UUID.test(studentId) ? studentId : null,
    outcome: "denied",
    reason: `student_level:${level}`,
    requestId: ctx.requestId,
  }).catch(() => undefined);
  const err = NotFoundError() as AuditedNotFound;
  err.audited = true;
  throw err;
}

/**
 * SubjectAccessProvider "student" (contracts/internal-interfaces.md §1): action "student:<level>".
 * Unknown action forms are denied.
 */
export function studentSubjectAccessProvider(db: Kysely<DB>): SubjectAccessProvider {
  return {
    subjectType: "student",
    async canAccess(ctx, subjectId, action) {
      const m = /^student:(S0|S1|S2|S2F|S3M|S3|P0)$/.exec(String(action));
      if (!m) return false;
      try {
        return (await getStudentLevels(db, ctx, subjectId)).has(m[1] as AccessLevel);
      } catch {
        return false;
      }
    },
  };
}

/** Called once at startup by the composition root (wiring belongs to the students index / app). */
export function registerStudentAccessProvider(db: Kysely<DB>): void {
  registerSubjectAccessProvider(studentSubjectAccessProvider(db));
}
