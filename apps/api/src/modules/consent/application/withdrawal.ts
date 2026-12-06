import type { TenantContext } from "../../authz/index.ts";
import { recordAudit } from "../../audit/index.ts";
import { ValidationError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import type { WithdrawalFollowupResult } from "../domain/directory.ts";
import type { PurposeCode } from "../domain/purposes.ts";
import {
  decisionFacts,
  loadStudentForWrite,
  NotGrantedError,
  type ConsentMethod,
} from "./consent-service.ts";
import { createWithdrawalFollowup, defaultHandler } from "./data-requests.ts";
import { type ConsentStates, getConsentStates } from "./gate.ts";
import {
  assertChildAccess,
  type Deps,
  directoryOrDeny,
  inConsentTx,
  type Meta,
  RelationshipNotVerifiedError,
  todayOf,
} from "./tx.ts";

/**
 * Withdrawing consent (T077, FR-018, FR-018a, FR-018c, FR-046; founder FQ-4/6).
 * One withdrawal record (kind `withdrawal`, one `withdrawn` item per purpose) from a relationship whose latest
 * decision for each purpose is `granted`. In the SAME transaction:
 *  1. a `withdrawal_followup` item per purpose (system channel, due `today + dsr_due_days`, runbook R4, default handler
 *     = a branch manager of the child's branch), so the handler keeps access to the hidden data;
 *  2. the students follow-up hook (ConsentSubjectDirectory.onPurposeWithdrawn) BEFORE the record is written, while the
 *     recorder still sees the rows: shared recommendations revoked (M2), essential-safety notes → needs_review;
 *  3. the immutable record, audit `consent.withdrawn` + `dsr.created`, S1 timeline events.
 * From the next query on, the gate denies the purpose and RLS hides its data (except owner + handler, and confirmed
 * essential-safety notes). Nothing is deleted. Data already handed to another party cannot be recalled by this
 * system — the runbook R4 says so; this service never claims it.
 */
export async function recordWithdrawal(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
  input: {
    relationshipId: string;
    purposes: PurposeCode[];
    method: ConsentMethod;
    signedOn: string;
    note?: string | undefined;
  },
  meta: Meta,
): Promise<{
  recordId: string;
  followupRequestId: string;
  followupRequestIds: string[];
  followup: Record<string, WithdrawalFollowupResult>;
  states: ConsentStates;
}> {
  await assertChildAccess(deps.db, ctx, studentId, "consent.record");
  const now = deps.clock.now();
  const today = todayOf(now);
  if (input.signedOn > today)
    throw ValidationError([{ path: "signedOn", message: "Ngày không được sau hôm nay" }]);
  if (input.purposes.length === 0 || new Set(input.purposes).size !== input.purposes.length)
    throw ValidationError([{ path: "purposes", message: "Chọn ít nhất một mục đích, không trùng" }]);
  const directory = directoryOrDeny();

  const out = await inConsentTx(deps.db, ctx, async (trx) => {
    const { branchId } = await loadStudentForWrite(trx, studentId);
    if (!(await directory.relationshipCanConsent(trx, ctx, input.relationshipId, studentId)))
      throw RelationshipNotVerifiedError();
    // Each purpose must currently be granted BY THIS relationship (its latest decision).
    const versions = new Map<PurposeCode, number>();
    for (const p of input.purposes) {
      const latest = (await decisionFacts(trx, studentId, p)).find(
        (f) => f.relationship_id === input.relationshipId,
      );
      if (!latest || latest.decision !== "granted") throw NotGrantedError();
      const item = await trx
        .selectFrom("consent_record_items")
        .select("purpose_version")
        .where("record_id", "=", latest.record_id)
        .where("purpose_code", "=", p)
        .executeTakeFirstOrThrow();
      versions.set(p, item.purpose_version);
    }

    const handler = await defaultHandler(trx, ctx, branchId);
    const followupIds: string[] = [];
    for (const p of input.purposes)
      followupIds.push(
        await createWithdrawalFollowup(trx, ctx, meta, now, { studentId, branchId }, p, handler),
      );
    const followup: Record<string, WithdrawalFollowupResult> = {};
    for (const p of input.purposes) followup[p] = await directory.onPurposeWithdrawn(trx, ctx, studentId, p);

    const recordId = newId();
    await trx
      .insertInto("consent_records")
      .values({
        id: recordId,
        organization_id: ctx.organizationId,
        student_id: studentId,
        guardian_relationship_id: input.relationshipId,
        kind: "withdrawal",
        form_version_id: null,
        method: input.method,
        signed_on: input.signedOn,
        recorded_by: ctx.userId,
        note: input.note?.trim() || null,
      })
      .execute();
    await trx
      .insertInto("consent_record_items")
      .values(
        input.purposes.map((p) => ({
          record_id: recordId,
          organization_id: ctx.organizationId,
          purpose_code: p,
          purpose_version: versions.get(p)!,
          decision: "withdrawn",
        })),
      )
      .execute();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "consent.withdrawn",
      targetType: "student",
      targetId: studentId,
      outcome: "success",
      after: {
        relationshipId: input.relationshipId,
        purpose: input.purposes.join(","),
        dataRequestId: followupIds.join(","),
      },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
    for (const p of input.purposes)
      await directory.appendTimelineEvent(trx, ctx, {
        studentId,
        kind: "withdrawn",
        purpose: p,
        recordId,
        occurredOn: input.signedOn,
      });
    return { recordId, followupIds, followup };
  });
  return {
    recordId: out.recordId,
    followupRequestId: out.followupIds[0]!,
    followupRequestIds: out.followupIds,
    followup: out.followup,
    states: await getConsentStates(deps.db, ctx, studentId),
  };
}
