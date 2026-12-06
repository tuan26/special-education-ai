import type { Transaction } from "kysely";
import type { DB } from "../../../db/types.ts";
import type { TenantContext } from "../../authz/index.ts";
import type { AccessLevel } from "../access/levels.ts";
import type { Completeness } from "./read-model.ts";

/**
 * FR-043a / FR-018c warnings of the detail page (T108, Lane C). Completeness itself is computed by the read model
 * (`completenessExpr` + `completenessOf`, counted only over the groups the viewer may see); this file adds:
 * - `incomplete_required_groups`: an ACTIVE child misses at least one required group the viewer can see — an
 *   indicator of completeness, never a judgement about the child (FR-043a);
 * - `s3_unverified`: an external record is waiting for verification (S3M viewers only — metadata only);
 * - `needs_consent_review`: an item is "Cần rà soát" after a consent withdrawal (owner / branch manager only).
 */
export type RecordsWarningCode = "incomplete_required_groups" | "s3_unverified" | "needs_consent_review";

export function completenessWarning(
  enrollmentStatus: string,
  completeness: Pick<Completeness, "missing">,
): RecordsWarningCode | null {
  return enrollmentStatus === "active" && completeness.missing.length > 0
    ? "incomplete_required_groups"
    : null;
}

export async function recordsWarnings(
  trx: Transaction<DB>,
  ctx: Pick<TenantContext, "activeRole">,
  studentId: string,
  levels: ReadonlySet<AccessLevel>,
): Promise<RecordsWarningCode[]> {
  const out: RecordsWarningCode[] = [];
  if (levels.has("S3M")) {
    const pending = await trx
      .selectFrom("external_assessments")
      .select("id")
      .where("student_id", "=", studentId)
      .where("verification_status", "=", "unverified")
      .where("superseded_by_id", "is", null)
      .executeTakeFirst();
    if (pending) out.push("s3_unverified");
  }
  if (ctx.activeRole === "owner" || ctx.activeRole === "branch_manager") {
    const review = await trx
      .selectFrom("student_profile_items")
      .select("id")
      .where("student_id", "=", studentId)
      .where("consent_review_status", "=", "needs_review")
      .executeTakeFirst();
    if (review) out.push("needs_consent_review");
  }
  return out;
}
