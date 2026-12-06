import { type Transaction, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { NotFoundError, ValidationError } from "../../../shared/errors.ts";
import { recordAudit, recordAuditDetached } from "../../audit/index.ts";
import { can, type TenantContext } from "../../authz/index.ts";
import {
  assertCan,
  ConflictError,
  inStudentTx,
  InvalidTransitionError,
  mayEditWithdrawn,
  VersionConflictError,
} from "../core/tx.ts";
import { auditLink, notifyLinkHolder } from "./links.ts";

/**
 * Relationship lifecycle (T117, FR-012, FR-013, FR-028; data-model guardian_relationships.status,
 * .restriction_reason_code). "Hạn chế" and "Đã kết thúc" revoke every open account link at once (trigger
 * `guardian_relationship_cascade_links`); changing the relation type or the consent authority of a verified
 * relationship puts it back to "Chưa xác minh" and its verified links back to "Chờ xác minh" (trigger
 * `guardian_relationship_reverify` + cascade). This service writes the audit events of the relationship AND of each
 * link the triggers changed, and notifies the affected parent accounts (fixed text, no child data — FR-030).
 * A restricted person is also excluded from listInfoRecipients (FR-013a) and staff see the warning
 * "Không cung cấp thông tin cho người này" (student detail warning `restricted_guardian`, guardians tab).
 */
type Deps = Pick<ServiceDeps, "db" | "clock">;
type Meta = { ip: string; requestId: string };

export interface RelationshipState {
  relationshipId: string;
  status: "active" | "restricted" | "ended";
  verificationStatus: "unverified" | "verified";
  version: number;
  affectedLinks: number;
}

async function loadForChange(trx: Transaction<DB>, ctx: TenantContext, rid: string) {
  return trx
    .selectFrom("guardian_relationships as r")
    .innerJoin("students as s", "s.id", "r.student_id")
    .select([
      "r.id",
      "r.student_id",
      "r.status",
      "r.verification_status",
      "r.relation_type",
      "r.has_consent_authority",
      "r.may_be_contacted",
      "r.is_primary_contact",
      "r.starts_on",
      "r.version",
      "s.current_branch_id",
      "s.enrollment_status",
    ])
    .where("r.id", "=", rid)
    .where("r.organization_id", "=", ctx.organizationId)
    .executeTakeFirst();
}

/** Open links of the relationship with their account holder (read before the trigger changes them). */
async function openLinks(trx: Transaction<DB>, rid: string, statuses: readonly string[]) {
  return trx
    .selectFrom("guardian_account_links as l")
    .innerJoin("memberships as m", "m.id", "l.membership_id")
    .select(["l.id", "l.status", "m.user_id"])
    .where("l.relationship_id", "=", rid)
    .where("l.status", "in", [...statuses])
    .execute();
}

async function state(trx: Transaction<DB>, rid: string, affected: number): Promise<RelationshipState> {
  const r = await trx
    .selectFrom("guardian_relationships")
    .select(["id", "status", "verification_status", "version"])
    .where("id", "=", rid)
    .executeTakeFirstOrThrow();
  return {
    relationshipId: r.id,
    status: r.status as RelationshipState["status"],
    verificationStatus: r.verification_status as RelationshipState["verificationStatus"],
    version: r.version,
    affectedLinks: affected,
  };
}

async function denied(deps: Deps, ctx: TenantContext, studentId: string | null): Promise<never> {
  await recordAuditDetached(deps.db, {
    organizationId: ctx.organizationId,
    actorType: "user",
    actorUserId: ctx.userId,
    action: "access.denied",
    targetType: "student",
    targetId: studentId,
    outcome: "denied",
    reason: "guardian.manage",
  }).catch(() => undefined);
  throw NotFoundError();
}

type Loaded = NonNullable<Awaited<ReturnType<typeof loadForChange>>>;

/** Runs `fn` on a relationship the caller may manage (RLS S1 + branch scope); 404 + audit otherwise. */
async function onManagedRelationship<T>(
  deps: Deps,
  ctx: TenantContext,
  rid: string,
  fn: (trx: Transaction<DB>, r: Loaded) => Promise<T>,
): Promise<T> {
  assertCan(ctx, "guardian.manage");
  let deniedStudent: string | null = null;
  let out: { value: T } | null = null;
  out = await inStudentTx(deps, ctx, async (trx) => {
    const r = await loadForChange(trx, ctx, rid);
    if (!r) return null;
    if (!can(ctx, "guardian.manage", { branchId: r.current_branch_id }).allowed) {
      deniedStudent = r.student_id;
      return null;
    }
    if (r.enrollment_status === "merged" || (r.enrollment_status === "withdrawn" && !mayEditWithdrawn(ctx)))
      throw InvalidTransitionError("Hồ sơ chỉ đọc");
    return { value: await fn(trx, r) };
  });
  if (!out) return denied(deps, ctx, deniedStudent);
  return out.value;
}

async function auditRevokedLinks(
  trx: Transaction<DB>,
  ctx: TenantContext,
  meta: Meta,
  r: Loaded,
  links: { id: string; status: string; user_id: string }[],
  reason: string,
) {
  for (const l of links) {
    await auditLink(trx, ctx, meta, {
      action: "guardian.link.revoked",
      studentId: r.student_id,
      branchId: r.current_branch_id,
      linkId: l.id,
      relationshipId: r.id,
      before: l.status,
      after: "revoked",
      reason,
    });
    await notifyLinkHolder(trx, ctx, l.user_id, l.id);
  }
}

/** POST /guardian-relationships/{rid}/restrict (FR-013): active → restricted, open links revoked at once. */
export async function restrictRelationship(
  deps: Deps,
  ctx: TenantContext,
  rid: string,
  input: { reasonCode: string; note?: string | undefined },
  meta: Meta,
): Promise<RelationshipState> {
  return onManagedRelationship(deps, ctx, rid, async (trx, r) => {
    if (r.status !== "active") throw InvalidTransitionError("Quan hệ giám hộ không ở trạng thái Hiệu lực");
    const note = input.note?.trim() || null;
    if (note && note.length > 200)
      throw ValidationError([{ path: "note", message: "Ghi chú tối đa 200 ký tự" }]);
    const links = await openLinks(trx, rid, ["pending", "verified"]);
    await trx
      .updateTable("guardian_relationships")
      .set({
        status: "restricted",
        restriction_reason_code: input.reasonCode,
        restriction_note: note,
        // A restricted person is never the primary contact (FR-013: removed from every information list).
        is_primary_contact: false,
        version: sql`version + 1`,
      })
      .where("id", "=", rid)
      .execute();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: r.current_branch_id,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "guardian.relationship.restricted",
      targetType: "student",
      targetId: r.student_id,
      outcome: "success",
      before: { relationshipId: rid, status: "active" },
      after: { relationshipId: rid, status: "restricted" },
      reason: input.reasonCode,
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
    await auditRevokedLinks(trx, ctx, meta, r, links, "relationship_restricted");
    return state(trx, rid, links.length);
  });
}

/** POST /guardian-relationships/{rid}/end (FR-012, FR-028): active | restricted → ended, open links revoked. */
export async function endRelationship(
  deps: Deps,
  ctx: TenantContext,
  rid: string,
  input: { endsOn: string; reasonCode: string },
  meta: Meta,
): Promise<RelationshipState> {
  return onManagedRelationship(deps, ctx, rid, async (trx, r) => {
    if (r.status === "ended") throw InvalidTransitionError("Quan hệ giám hộ đã kết thúc");
    const startsOn = typeof r.starts_on === "string" ? r.starts_on : localDate(r.starts_on);
    if (input.endsOn < startsOn)
      throw ValidationError([{ path: "endsOn", message: "Ngày kết thúc phải sau ngày bắt đầu" }]);
    const links = await openLinks(trx, rid, ["pending", "verified"]);
    await trx
      .updateTable("guardian_relationships")
      .set({ status: "ended", ends_on: input.endsOn, is_primary_contact: false, version: sql`version + 1` })
      .where("id", "=", rid)
      .execute();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: r.current_branch_id,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "guardian.relationship.ended",
      targetType: "student",
      targetId: r.student_id,
      outcome: "success",
      before: { relationshipId: rid, status: r.status },
      after: { relationshipId: rid, status: "ended" },
      reason: input.reasonCode,
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
    await auditRevokedLinks(trx, ctx, meta, r, links, "relationship_ended");
    return state(trx, rid, links.length);
  });
}

/**
 * PATCH /guardian-relationships/{rid} (FR-012, FR-028): flags and relation type with optimistic lock. Changing the
 * relation type or the consent authority of a verified relationship → "Chưa xác minh" + verified links → pending.
 */
export async function updateRelationship(
  deps: Deps,
  ctx: TenantContext,
  rid: string,
  input: {
    relationType?: string | undefined;
    hasConsentAuthority?: boolean | undefined;
    mayBeContacted?: boolean | undefined;
    isPrimaryContact?: boolean | undefined;
    version: number;
  },
  meta: Meta,
): Promise<RelationshipState> {
  return onManagedRelationship(deps, ctx, rid, async (trx, r) => {
    if (r.version !== input.version) throw VersionConflictError();
    if (r.status === "ended") throw InvalidTransitionError("Quan hệ giám hộ đã kết thúc");
    const set: Record<string, unknown> = {};
    if (input.relationType !== undefined && input.relationType !== r.relation_type)
      set.relation_type = input.relationType;
    if (input.hasConsentAuthority !== undefined && input.hasConsentAuthority !== r.has_consent_authority)
      set.has_consent_authority = input.hasConsentAuthority;
    if (input.mayBeContacted !== undefined && input.mayBeContacted !== r.may_be_contacted)
      set.may_be_contacted = input.mayBeContacted;
    if (input.isPrimaryContact !== undefined && input.isPrimaryContact !== r.is_primary_contact) {
      if (input.isPrimaryContact && r.status !== "active")
        throw InvalidTransitionError("Chỉ quan hệ Hiệu lực mới là liên hệ chính");
      set.is_primary_contact = input.isPrimaryContact;
    }
    if (Object.keys(set).length === 0) return state(trx, rid, 0);
    const reverify =
      r.verification_status === "verified" && ("relation_type" in set || "has_consent_authority" in set);
    const links = reverify ? await openLinks(trx, rid, ["verified"]) : [];
    if (set.is_primary_contact === true)
      await trx
        .updateTable("guardian_relationships")
        .set({ is_primary_contact: false, version: sql`version + 1` })
        .where("student_id", "=", r.student_id)
        .where("is_primary_contact", "=", true)
        .where("id", "<>", rid)
        .execute();
    const res = await trx
      .updateTable("guardian_relationships")
      .set({ ...set, version: sql`version + 1` })
      .where("id", "=", rid)
      .where("version", "=", input.version)
      .executeTakeFirst();
    if (Number(res.numUpdatedRows) !== 1) throw VersionConflictError();
    const after = await state(trx, rid, links.length);
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: r.current_branch_id,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "guardian.relationship.updated",
      targetType: "student",
      targetId: r.student_id,
      outcome: "success",
      before: {
        relationshipId: rid,
        relationType: r.relation_type,
        verificationStatus: r.verification_status,
      },
      after: {
        relationshipId: rid,
        relationType: (set.relation_type as string | undefined) ?? r.relation_type,
        verificationStatus: after.verificationStatus,
      },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
    if (reverify) {
      if (after.verificationStatus !== "unverified") throw ConflictError("Quan hệ giám hộ vừa được thay đổi");
      await recordAudit(trx, {
        organizationId: ctx.organizationId,
        branchId: r.current_branch_id,
        actorType: "user",
        actorUserId: ctx.userId,
        action: "guardian.relationship.unverified",
        targetType: "student",
        targetId: r.student_id,
        outcome: "success",
        before: { relationshipId: rid, verificationStatus: "verified" },
        after: { relationshipId: rid, verificationStatus: "unverified", count: links.length },
        reason: "relationship_changed",
        ipAddress: meta.ip,
        requestId: meta.requestId,
      });
      // Links sent back to "Chờ xác minh" (count in the event above) are notified like any link status change.
      for (const l of links) {
        await notifyLinkHolder(trx, ctx, l.user_id, l.id);
      }
    }
    return after;
  });
}

function localDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
