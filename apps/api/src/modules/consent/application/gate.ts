import { type Kysely, sql } from "kysely";
import { withDbContext } from "../../../db/context.ts";
import type { DB } from "../../../db/types.ts";
import { NotFoundError } from "../../../shared/errors.ts";
import { recordAuditDetached } from "../../audit/index.ts";
import { type TenantContext, can } from "../../authz/index.ts";
import { consentSubjectDirectory } from "../domain/directory.ts";
import {
  ConsentRequiredError,
  ConsentWithdrawnDuringJobError,
  type ConsentDenyReason,
} from "../domain/errors.ts";
import { PURPOSE_CODES, type PurposeCode, isPurposeCode } from "../domain/purposes.ts";
import {
  type ConsentDecisionFact,
  type ConsentState,
  type ConsentStateResult,
  computeConsentState,
} from "../domain/state.ts";

/**
 * Shared consent gate (T029, FR-017, FR-017a, FR-017b, R2-05). Every feature calls it before processing a child's
 * data for a purpose. Fail closed: any error, missing directory, unknown purpose, child out of scope, or TS/SQL
 * disagreement on the state → { allowed: false, reason: "unknown" }. Never cached: each call reads the database.
 * 002 calls no AI service; M5 is additionally blocked while real data is locked and the child is not synthetic.
 */
export type GateDecision =
  { allowed: true; formVersionId: string } | { allowed: false; reason: ConsentDenyReason };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATES: readonly ConsentState[] = ["granted", "refused", "withdrawn", "conflict", "none"];
const dbContextOf = (ctx: TenantContext) => ({
  organizationId: ctx.organizationId,
  userId: ctx.userId,
  activeRole: ctx.activeRole,
});

interface FactRow {
  record_id: string;
  relationship_id: string;
  recorded_at: Date;
  decision: ConsentDecisionFact["decision"];
  form_version_id: string;
  relationship_status: ConsentDecisionFact["relationshipStatus"];
  has_consent_authority: boolean;
  relationship_verified: boolean;
}

/** TS state cross-checked with the SQL state; null when they disagree (caller denies). */
async function readPurposeState(
  trx: Kysely<DB>,
  studentId: string,
  purpose: PurposeCode,
): Promise<ConsentStateResult | null> {
  const rows = (
    await sql<FactRow>`select * from consent_decision_facts(${studentId}::uuid, ${purpose})`.execute(trx)
  ).rows;
  const sqlState = (
    await sql<{ s: string }>`select consent_purpose_state(${studentId}::uuid, ${purpose}) as s`.execute(trx)
  ).rows[0]?.s;
  const ts = computeConsentState(
    rows.map((r) => ({
      recordId: r.record_id,
      relationshipId: r.relationship_id,
      recordedAt: new Date(r.recorded_at),
      decision: r.decision,
      formVersionId: r.form_version_id,
      relationshipStatus: r.relationship_status,
      hasConsentAuthority: r.has_consent_authority,
      relationshipVerified: r.relationship_verified,
    })),
  );
  if (!STATES.includes(sqlState as ConsentState) || ts.state !== sqlState) return null;
  return ts;
}

export interface DataControls {
  realDataEnabled: boolean;
  guardianV2Enabled: boolean;
  bulkVerificationEnabled: boolean;
}

async function readDataControls(trx: Kysely<DB>, organizationId: string): Promise<DataControls> {
  const row = await trx
    .selectFrom("org_data_controls")
    .select(["real_data_enabled", "guardian_v2_enabled", "bulk_verification_enabled"])
    .where("organization_id", "=", organizationId)
    .executeTakeFirst();
  // No row = every lock closed (fail closed, R2-17).
  return {
    realDataEnabled: row?.real_data_enabled === true,
    guardianV2Enabled: row?.guardian_v2_enabled === true,
    bulkVerificationEnabled: row?.bulk_verification_enabled === true,
  };
}

/** Platform data controls of the caller's organization (missing row → all false). */
export async function getDataControls(db: Kysely<DB>, ctx: TenantContext): Promise<DataControls> {
  return withDbContext(db, dbContextOf(ctx), (trx) => readDataControls(trx, ctx.organizationId));
}

const DENY: Record<Exclude<ConsentState, "granted">, ConsentDenyReason> = {
  none: "consent_missing",
  refused: "consent_refused",
  withdrawn: "consent_withdrawn",
  conflict: "consent_conflict",
};

export async function checkProcessing(
  db: Kysely<DB>,
  ctx: TenantContext,
  studentId: string,
  purpose: PurposeCode,
): Promise<GateDecision> {
  const unknown: GateDecision = { allowed: false, reason: "unknown" };
  try {
    if (!isPurposeCode(purpose) || !UUID.test(studentId)) return unknown;
    const directory = consentSubjectDirectory();
    if (!directory) return unknown;
    return await withDbContext(db, dbContextOf(ctx), async (trx): Promise<GateDecision> => {
      const subject = await directory.studentExistsInScope(trx, ctx, studentId);
      if (!subject) return unknown;
      const r = await readPurposeState(trx, studentId, purpose);
      if (!r) return unknown;
      if (purpose === "M5_AI_PROCESSING") {
        const controls = await readDataControls(trx, ctx.organizationId);
        if (!controls.realDataEnabled && subject.isSynthetic !== true)
          return { allowed: false, reason: "real_data_locked" };
      }
      if (r.state !== "granted") return { allowed: false, reason: DENY[r.state] };
      return r.formVersionId ? { allowed: true, formVersionId: r.formVersionId } : unknown;
    });
  } catch {
    return unknown;
  }
}

async function auditDenied(
  db: Kysely<DB>,
  ctx: TenantContext,
  studentId: string,
  purpose: string,
  reason: string,
  inJob: boolean,
) {
  await recordAuditDetached(db, {
    organizationId: ctx.organizationId,
    actorType: "user",
    actorUserId: ctx.userId,
    action: "consent.gate.denied",
    targetType: "student",
    targetId: UUID.test(studentId) ? studentId : null,
    outcome: "denied",
    reason: `${purpose}:${reason}${inJob ? ":job" : ""}`,
    requestId: ctx.requestId,
  }).catch(() => undefined);
}

/** Throws ConsentRequiredError (409) + audit `consent.gate.denied` when the gate denies. */
export async function assertProcessing(
  db: Kysely<DB>,
  ctx: TenantContext,
  studentId: string,
  purpose: PurposeCode,
): Promise<{ formVersionId: string }> {
  const d = await checkProcessing(db, ctx, studentId, purpose);
  if (d.allowed) return { formVersionId: d.formVersionId };
  await auditDenied(db, ctx, studentId, purpose, d.reason, false);
  throw new ConsentRequiredError(purpose, d.reason);
}

export type ConsentStates = Record<PurposeCode, { state: ConsentState; formVersionId?: string }>;

/**
 * Effective states of every purpose (display). Role-level `consent.read_state` is checked here; the per-child
 * grant (PC / LK / B) is checked by the caller with assertStudentLevel before calling (consent cannot import
 * students). A TS/SQL disagreement shows "none" (never reports a consent that is not certain).
 */
export async function getConsentStates(
  db: Kysely<DB>,
  ctx: TenantContext,
  studentId: string,
): Promise<ConsentStates> {
  if (!can(ctx, "consent.read_state").allowed || !UUID.test(studentId)) throw NotFoundError();
  const directory = consentSubjectDirectory();
  if (!directory) throw NotFoundError();
  return withDbContext(db, dbContextOf(ctx), async (trx) => {
    if (!(await directory.studentExistsInScope(trx, ctx, studentId))) throw NotFoundError();
    const out = {} as ConsentStates;
    for (const p of PURPOSE_CODES) {
      const r = await readPurposeState(trx, studentId, p);
      out[p] = r ?? { state: "none" };
    }
    return out;
  });
}

export interface ConsentCheckpoint {
  /** Re-reads the current state of every purpose; throws ConsentWithdrawnDuringJobError on the first denial. */
  assertStillAllowed(): Promise<void>;
}

/**
 * Re-check inside background jobs (FR-017b): call at job start (throws immediately when already denied, so a queued
 * job never runs), before each write block, and before the final write.
 */
export async function openConsentCheckpoint(
  db: Kysely<DB>,
  ctx: TenantContext,
  studentId: string,
  purposes: readonly PurposeCode[],
): Promise<ConsentCheckpoint> {
  const check = async () => {
    if (purposes.length === 0) throw new ConsentWithdrawnDuringJobError("M1_EDUCATION_RECORD", "unknown");
    for (const p of purposes) {
      const d = await checkProcessing(db, ctx, studentId, p);
      if (!d.allowed) {
        await auditDenied(db, ctx, studentId, p, d.reason, true);
        throw new ConsentWithdrawnDuringJobError(p, d.reason);
      }
    }
  };
  await check();
  return { assertStillAllowed: check };
}
