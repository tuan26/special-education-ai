import type { Kysely } from "kysely";
import type { DB } from "../../../db/types.ts";
import { recordAuditDetached } from "../../audit/index.ts";
import type { TenantContext } from "../../authz/index.ts";
import { openConsentCheckpoint, type PurposeCode } from "../../consent/index.ts";
import { getStudentLevels } from "./assert.ts";
import type { AccessLevel } from "./levels.ts";

/**
 * Re-check of permission AND legal basis at every step of a processing chain on one child (founder 2026-12-04,
 * FR-017b, SC-004): before creating a job, before executing, before sending data out, before saving a result, before
 * publishing it. Composes the two existing checks — per-child level (students rules, getStudentLevels) and the consent
 * checkpoint (consent gate) — without re-implementing either; nothing is cached. A failed check throws and the caller
 * must not perform the next step. Data already handed to an outside provider cannot be recalled by this check.
 */
export type ProcessingStage =
  "before_enqueue" | "before_execute" | "before_external_send" | "before_save_result" | "before_publish";

export class StudentAccessLostError extends Error {
  readonly code = "access_lost" as const;
  constructor(
    readonly stage: ProcessingStage,
    readonly level: AccessLevel,
  ) {
    super(`student access lost at ${stage} (${level})`);
    this.name = "StudentAccessLostError";
  }
}

export interface StudentProcessingCheckpoint {
  /** Throws StudentAccessLostError or ConsentWithdrawnDuringJobError; the next step must not run. */
  assertStillAllowed(stage: ProcessingStage): Promise<void>;
}

export async function openStudentProcessingCheckpoint(
  db: Kysely<DB>,
  ctx: TenantContext,
  studentId: string,
  req: { level: AccessLevel; purposes: readonly PurposeCode[]; stage: ProcessingStage },
): Promise<StudentProcessingCheckpoint> {
  const checkLevel = async (stage: ProcessingStage) => {
    let ok: boolean;
    try {
      ok = (await getStudentLevels(db, ctx, studentId)).has(req.level);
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
      targetId: studentId,
      outcome: "denied",
      reason: `student_level:${req.level}:${stage}`,
      requestId: ctx.requestId,
    }).catch(() => undefined);
    throw new StudentAccessLostError(stage, req.level);
  };
  await checkLevel(req.stage);
  const consent = await openConsentCheckpoint(db, ctx, studentId, req.purposes);
  return {
    async assertStillAllowed(stage) {
      await checkLevel(stage);
      await consent.assertStillAllowed();
    },
  };
}
