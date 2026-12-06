import { type Transaction, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import { recordAudit } from "../../audit/index.ts";
import type { TenantContext } from "../../authz/index.ts";

/**
 * FR-018c / FR-033c follow-up of a consent withdrawal (founder D-35, 2026-12-06). Runs in the withdrawal transaction
 * (and again, idempotently, when the follow-up item is processed) through the narrow SECURITY DEFINER function
 * `students_withdrawal_followup` (migration 0024), so it also applies when admin staff — who has no S2/S3M under RLS —
 * records the withdrawal. The function re-checks the caller (manager role covering the child's branch, base S1, an
 * open withdrawal follow-up of that purpose) and returns allowed = false otherwise: the result is then "deferred"
 * (never silently "applied"). Audit: IDs/codes and counts only.
 */
export type FollowupPurpose = "M1_EDUCATION_RECORD" | "M2_HEALTH_RECORD";

export async function applyWithdrawalFollowup(
  trx: Transaction<DB>,
  ctx: Pick<TenantContext, "organizationId" | "userId" | "requestId">,
  studentId: string,
  purpose: FollowupPurpose,
): Promise<"applied" | "deferred"> {
  const r = (
    await sql<{
      allowed: boolean;
      revoked: number;
      flagged: number;
    }>`select * from students_withdrawal_followup(${studentId}::uuid, ${purpose})`.execute(trx)
  ).rows[0];
  if (!r?.allowed) return "deferred";
  const branch = (
    await sql<{
      branch_id: string | null;
    }>`select current_branch_id as branch_id from students where id = ${studentId}::uuid`.execute(trx)
  ).rows[0];
  const audit = (
    action: "student.recommendation.revoked" | "student.profile.consent_review_opened",
    n: number,
  ) =>
    recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: branch?.branch_id ?? null,
      actorType: "user",
      actorUserId: ctx.userId,
      action,
      targetType: "student",
      targetId: studentId,
      outcome: "success",
      after: { purpose, reason: "consent_withdrawn", count: n },
      requestId: ctx.requestId,
    });
  if (r.revoked > 0) await audit("student.recommendation.revoked", r.revoked);
  if (r.flagged > 0) await audit("student.profile.consent_review_opened", r.flagged);
  return "applied";
}
