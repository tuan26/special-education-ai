import { type Kysely, type Transaction, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import { NotFoundError, ValidationError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit } from "../../audit/index.ts";
import { type TenantContext, can } from "../../authz/index.ts";
import { isPurposeCode, type PurposeCode } from "../domain/purposes.ts";
import {
  addDays,
  assertChildAccess,
  assertRole,
  auditDenied,
  type Deps,
  directoryOrDeny,
  inConsentTx,
  InvalidTransitionError,
  isoDate,
  type Meta,
  todayOf,
  VersionConflictError,
} from "./tx.ts";

/**
 * Data subject request register (T078, FR-018a; data-model data_subject_requests).
 * - Record: owner, branch manager, admin staff (`dsr.record`) for a child they see at S1 (RLS: S1 AND manager role).
 *   Types access / rectification / export / erasure; the requester is one of the child's guardian relationships.
 *   Requester not verified → status `verifying_requester` (no data is provided until verified).
 * - Process (assign, change status, runbook step) and close: owner / branch manager only (`dsr.process`).
 *   `in_progress` and `completed` need a verified requester; `rejected` needs a reason. Closed items are final.
 * - `withdrawal_followup` items are created by the system when consent is withdrawn (withdrawal.ts), one per purpose,
 *   due `received_on + dsr_due_days`, runbook R4. Their assignee keeps access to the hidden data (FR-018).
 * - Worklist: items due within `dsr_warning_days` (default 7) or overdue. Every change is audited (`dsr.*`), with IDs
 *   and statuses only — never the requester's details or record content.
 */
export type DsrType = "access" | "rectification" | "export" | "erasure" | "withdrawal_followup";
export type DsrStatus = "new" | "verifying_requester" | "in_progress" | "completed" | "rejected";
const CLOSED: DsrStatus[] = ["completed", "rejected"];

export interface DataRequestView {
  id: string;
  studentId: string;
  studentName: string;
  isSynthetic: boolean;
  requestType: DsrType;
  requesterRelationshipId: string | null;
  requesterName: string | null;
  requesterVerified: boolean;
  channel: string;
  receivedOn: string;
  dueOn: string;
  dueState: "overdue" | "due_soon" | "ok" | "closed";
  assigneeUserId: string | null;
  assigneeName: string | null;
  status: DsrStatus;
  relatedPurposeCode: PurposeCode | null;
  resolutionNote: string | null;
  runbookStep: string | null;
  closedAt: string | null;
  version: number;
  createdAt: string;
}

async function settingsOf(trx: Kysely<DB>, orgId: string) {
  const s = await trx
    .selectFrom("consent_org_settings")
    .select(["dsr_due_days", "dsr_warning_days"])
    .where("organization_id", "=", orgId)
    .executeTakeFirst();
  return { dueDays: s?.dsr_due_days ?? 30, warningDays: s?.dsr_warning_days ?? 7 };
}

const dueStateOf = (status: string, dueOn: string, today: string, warningDays: number) =>
  CLOSED.includes(status as DsrStatus)
    ? "closed"
    : dueOn < today
      ? "overdue"
      : dueOn <= addDays(today, warningDays)
        ? "due_soon"
        : "ok";

function baseQuery(trx: Kysely<DB>) {
  return trx
    .selectFrom("data_subject_requests as d")
    .innerJoin("students as s", "s.id", "d.student_id")
    .leftJoin("guardian_relationships as gr", "gr.id", "d.requester_relationship_id")
    .leftJoin("guardians as g", "g.id", "gr.guardian_id")
    .leftJoin("users as u", "u.id", "d.assignee_user_id")
    .select([
      "d.id",
      "d.student_id",
      "s.full_name as student_name",
      "s.is_synthetic",
      "s.current_branch_id",
      "d.request_type",
      "d.requester_relationship_id",
      "g.full_name as requester_name",
      "d.requester_verified",
      "d.channel",
      "d.received_on",
      "d.due_on",
      "d.assignee_user_id",
      "u.display_name as assignee_name",
      "d.status",
      "d.related_purpose_code",
      "d.resolution_note",
      "d.runbook_step",
      "d.closed_at",
      "d.version",
      "d.created_at",
    ]);
}
type Row = Awaited<ReturnType<ReturnType<typeof baseQuery>["executeTakeFirstOrThrow"]>>;

function toView(r: Row, today: string, warningDays: number): DataRequestView {
  const dueOn = isoDate(r.due_on)!;
  return {
    id: r.id,
    studentId: r.student_id,
    studentName: r.student_name,
    isSynthetic: r.is_synthetic,
    requestType: r.request_type as DsrType,
    requesterRelationshipId: r.requester_relationship_id,
    requesterName: r.requester_name ?? null,
    requesterVerified: r.requester_verified,
    channel: r.channel,
    receivedOn: isoDate(r.received_on)!,
    dueOn,
    dueState: dueStateOf(r.status, dueOn, today, warningDays),
    assigneeUserId: r.assignee_user_id,
    assigneeName: r.assignee_name ?? null,
    status: r.status as DsrStatus,
    relatedPurposeCode: isPurposeCode(r.related_purpose_code) ? r.related_purpose_code : null,
    resolutionNote: r.resolution_note,
    runbookStep: r.runbook_step,
    closedAt: r.closed_at ? new Date(r.closed_at).toISOString() : null,
    version: r.version,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

export interface DataRequestQuery {
  status?: "open" | "closed" | DsrStatus | undefined;
  dueWithinDays?: number | undefined;
  assignee?: string | undefined;
  studentId?: string | undefined;
}

/** GET /data-requests — worklist (RLS limits rows to children seen at S1 by a manager role). */
export async function listDataRequests(deps: Deps, ctx: TenantContext, q: DataRequestQuery) {
  await assertRole(deps.db, ctx, "dsr.record");
  const today = todayOf(deps.clock.now());
  return inConsentTx(deps.db, ctx, async (trx) => {
    const { warningDays } = await settingsOf(trx, ctx.organizationId);
    let query = baseQuery(trx);
    if (q.status === "open") query = query.where("d.status", "not in", CLOSED);
    else if (q.status === "closed") query = query.where("d.status", "in", CLOSED);
    else if (q.status) query = query.where("d.status", "=", q.status);
    if (q.dueWithinDays !== undefined)
      query = query
        .where("d.status", "not in", CLOSED)
        .where("d.due_on", "<=", addDays(today, q.dueWithinDays));
    if (q.assignee)
      query = query.where("d.assignee_user_id", "=", q.assignee === "me" ? ctx.userId : q.assignee);
    if (q.studentId) query = query.where("d.student_id", "=", q.studentId);
    const rows = await query.orderBy("d.due_on").orderBy("d.created_at").limit(500).execute();
    return {
      items: rows.map((r) => toView(r, today, warningDays)),
      warningDays,
      canProcess: can(ctx, "dsr.process").allowed,
    };
  });
}

async function loadForUpdate(trx: Transaction<DB>, id: string) {
  return baseQuery(trx).where("d.id", "=", id).forUpdate("d").executeTakeFirst();
}

async function loadOne(deps: Deps, ctx: TenantContext, trx: Transaction<DB>, id: string) {
  const r = await loadForUpdate(trx, id);
  if (!r || !can(ctx, "dsr.process", { branchId: r.current_branch_id }).allowed) {
    await auditDenied(deps.db, ctx, r?.student_id ?? null, "dsr.process");
    throw NotFoundError();
  }
  return r;
}

/** Owner or branch manager covering the child's branch, active member of the organization. */
async function assertAssignable(trx: Kysely<DB>, orgId: string, branchId: string, userId: string) {
  const ok = await trx
    .selectFrom("role_assignments as ra")
    .innerJoin("memberships as m", "m.id", "ra.membership_id")
    .select("ra.id")
    .where("ra.organization_id", "=", orgId)
    .where("m.user_id", "=", userId)
    .where("m.status", "=", "active")
    .where("ra.revoked_at", "is", null)
    .where((eb) =>
      eb.or([
        eb("ra.role", "=", "owner"),
        eb.and([
          eb("ra.role", "=", "branch_manager"),
          eb.or([eb("ra.branch_id", "is", null), eb("ra.branch_id", "=", branchId)]),
        ]),
      ]),
    )
    .executeTakeFirst();
  if (!ok)
    throw ValidationError([
      { path: "assigneeUserId", message: "Người xử lý phải là Chủ trung tâm hoặc Quản lý chi nhánh của trẻ" },
    ]);
}

/** People who may be assigned (owner / branch manager of the child's branch). */
export async function listAssignees(deps: Deps, ctx: TenantContext, id: string) {
  await assertRole(deps.db, ctx, "dsr.process");
  return inConsentTx(deps.db, ctx, async (trx) => {
    const r = await loadOne(deps, ctx, trx, id);
    const rows = await trx
      .selectFrom("role_assignments as ra")
      .innerJoin("memberships as m", "m.id", "ra.membership_id")
      .innerJoin("users as u", "u.id", "m.user_id")
      .select(["u.id", "u.display_name", "ra.role"])
      .where("ra.organization_id", "=", ctx.organizationId)
      .where("m.status", "=", "active")
      .where("ra.revoked_at", "is", null)
      .where((eb) =>
        eb.or([
          eb("ra.role", "=", "owner"),
          eb.and([
            eb("ra.role", "=", "branch_manager"),
            eb.or([eb("ra.branch_id", "is", null), eb("ra.branch_id", "=", r.current_branch_id)]),
          ]),
        ]),
      )
      .orderBy("u.display_name")
      .execute();
    const seen = new Set<string>();
    return {
      items: rows
        .filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)))
        .map((x) => ({ userId: x.id, displayName: x.display_name, role: x.role })),
    };
  });
}

/** Default handler of a follow-up: a branch manager of the child's branch, else the recorder if owner/manager. */
export async function defaultHandler(
  trx: Kysely<DB>,
  ctx: TenantContext,
  branchId: string,
): Promise<string | null> {
  const bm = await trx
    .selectFrom("role_assignments as ra")
    .innerJoin("memberships as m", "m.id", "ra.membership_id")
    .select("m.user_id")
    .where("ra.organization_id", "=", ctx.organizationId)
    .where("ra.role", "=", "branch_manager")
    .where("ra.branch_id", "=", branchId)
    .where("ra.revoked_at", "is", null)
    .where("m.status", "=", "active")
    .orderBy("ra.granted_at")
    .executeTakeFirst();
  if (bm) return bm.user_id;
  return ctx.activeRole === "owner" || ctx.activeRole === "branch_manager" ? ctx.userId : null;
}

/** Creates a `withdrawal_followup` item (system channel, runbook R4) inside the withdrawal transaction. */
export async function createWithdrawalFollowup(
  trx: Transaction<DB>,
  ctx: TenantContext,
  meta: Meta,
  now: Date,
  child: { studentId: string; branchId: string },
  purpose: PurposeCode,
  assignee: string | null,
): Promise<string> {
  const { dueDays } = await settingsOf(trx, ctx.organizationId);
  const today = todayOf(now);
  const id = newId();
  await trx
    .insertInto("data_subject_requests")
    .values({
      id,
      organization_id: ctx.organizationId,
      student_id: child.studentId,
      request_type: "withdrawal_followup",
      requester_relationship_id: null,
      requester_verified: true,
      channel: "system",
      received_on: today,
      due_on: addDays(today, dueDays),
      assignee_user_id: assignee,
      status: "new",
      related_purpose_code: purpose,
      runbook_step: "R4",
      created_by: ctx.userId,
    })
    .execute();
  await recordAudit(trx, {
    organizationId: ctx.organizationId,
    branchId: child.branchId,
    actorType: "user",
    actorUserId: ctx.userId,
    action: "dsr.created",
    targetType: "data_request",
    targetId: id,
    outcome: "success",
    after: {
      requestType: "withdrawal_followup",
      status: "new",
      studentId: child.studentId,
      assigneeUserId: assignee,
      dueOn: addDays(today, dueDays),
      reason: purpose,
    },
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
  return id;
}

/** POST /data-requests. */
export async function createDataRequest(
  deps: Deps,
  ctx: TenantContext,
  input: {
    studentId: string;
    type: Exclude<DsrType, "withdrawal_followup">;
    requesterRelationshipId: string;
    channel: "in_person" | "paper" | "phone" | "email";
    receivedOn: string;
    requesterVerified: boolean;
  },
  meta: Meta,
): Promise<DataRequestView> {
  const child = await assertChildAccess(deps.db, ctx, input.studentId, "dsr.record");
  const today = todayOf(deps.clock.now());
  if (input.receivedOn > today)
    throw ValidationError([{ path: "receivedOn", message: "Ngày nhận không được sau hôm nay" }]);
  return inConsentTx(deps.db, ctx, async (trx) => {
    const rel = await trx
      .selectFrom("guardian_relationships")
      .select(["student_id", "status"])
      .where("id", "=", input.requesterRelationshipId)
      .executeTakeFirst();
    if (!rel || rel.student_id !== input.studentId)
      throw ValidationError([
        { path: "requesterRelationshipId", message: "Người yêu cầu không thuộc trẻ này" },
      ]);
    const { dueDays, warningDays } = await settingsOf(trx, ctx.organizationId);
    const id = newId();
    const status: DsrStatus = input.requesterVerified ? "new" : "verifying_requester";
    const dueOn = addDays(input.receivedOn, dueDays);
    await trx
      .insertInto("data_subject_requests")
      .values({
        id,
        organization_id: ctx.organizationId,
        student_id: input.studentId,
        request_type: input.type,
        requester_relationship_id: input.requesterRelationshipId,
        requester_verified: input.requesterVerified,
        channel: input.channel,
        received_on: input.receivedOn,
        due_on: dueOn,
        status,
        created_by: ctx.userId,
      })
      .execute();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: child.branchId,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "dsr.created",
      targetType: "data_request",
      targetId: id,
      outcome: "success",
      after: {
        requestType: input.type,
        status,
        studentId: input.studentId,
        relationshipId: input.requesterRelationshipId,
        dueOn,
      },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
    const row = await baseQuery(trx).where("d.id", "=", id).executeTakeFirstOrThrow();
    return toView(row, today, warningDays);
  });
}

/** PATCH /data-requests/{id} — assign, change status, mark requester verified, runbook step. */
export async function updateDataRequest(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  input: {
    assigneeUserId?: string | null | undefined;
    status?: "new" | "verifying_requester" | "in_progress" | undefined;
    requesterVerified?: boolean | undefined;
    runbookStep?: string | null | undefined;
    version: number;
  },
  meta: Meta,
): Promise<DataRequestView> {
  await assertRole(deps.db, ctx, "dsr.process");
  const today = todayOf(deps.clock.now());
  return inConsentTx(deps.db, ctx, async (trx) => {
    const r = await loadOne(deps, ctx, trx, id);
    if (r.version !== input.version) throw VersionConflictError();
    if (CLOSED.includes(r.status as DsrStatus)) throw InvalidTransitionError("Yêu cầu đã đóng");
    const followup = r.request_type === "withdrawal_followup";
    if (input.requesterVerified !== undefined && followup && !input.requesterVerified)
      throw ValidationError([
        { path: "requesterVerified", message: "Không áp dụng cho mục do hệ thống tạo" },
      ]);
    const verified = input.requesterVerified ?? r.requester_verified;
    let status = (input.status ?? r.status) as DsrStatus;
    if (!verified && status === "in_progress")
      throw InvalidTransitionError("Cần xác minh người yêu cầu trước khi xử lý");
    if (!verified && status === "new") status = "verifying_requester";
    if (input.assigneeUserId)
      await assertAssignable(trx, ctx.organizationId, r.current_branch_id, input.assigneeUserId);
    const next = {
      assignee_user_id: input.assigneeUserId === undefined ? r.assignee_user_id : input.assigneeUserId,
      status,
      requester_verified: verified,
      runbook_step: input.runbookStep === undefined ? r.runbook_step : input.runbookStep,
    };
    await trx
      .updateTable("data_subject_requests")
      .set({ ...next, version: r.version + 1 })
      .where("id", "=", id)
      .execute();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: r.current_branch_id,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "dsr.updated",
      targetType: "data_request",
      targetId: id,
      outcome: "success",
      before: { status: r.status, assigneeUserId: r.assignee_user_id, studentId: r.student_id },
      after: { status: next.status, assigneeUserId: next.assignee_user_id, studentId: r.student_id },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
    // A follow-up deferred at withdrawal time (recorded by admin staff) is applied by the owner / manager who
    // processes it; idempotent otherwise (FR-018c).
    if (followup && isPurposeCode(r.related_purpose_code))
      await directoryOrDeny().onPurposeWithdrawn(trx, ctx, r.student_id, r.related_purpose_code);
    const { warningDays } = await settingsOf(trx, ctx.organizationId);
    return toView(await baseQuery(trx).where("d.id", "=", id).executeTakeFirstOrThrow(), today, warningDays);
  });
}

/** POST /data-requests/{id}/close — owner / branch manager only. */
export async function closeDataRequest(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  input: { outcome: "completed" | "rejected"; resolutionNote: string; version?: number | undefined },
  meta: Meta,
): Promise<DataRequestView> {
  await assertRole(deps.db, ctx, "dsr.process");
  const today = todayOf(deps.clock.now());
  const note = input.resolutionNote.trim();
  if (note.length < 3 || note.length > 1000)
    throw ValidationError([{ path: "resolutionNote", message: "Kết quả/lý do 3–1000 ký tự" }]);
  return inConsentTx(deps.db, ctx, async (trx) => {
    const r = await loadOne(deps, ctx, trx, id);
    if (input.version !== undefined && r.version !== input.version) throw VersionConflictError();
    if (CLOSED.includes(r.status as DsrStatus)) throw InvalidTransitionError("Yêu cầu đã đóng");
    if (input.outcome === "completed" && !r.requester_verified)
      throw InvalidTransitionError("Chưa xác minh người yêu cầu: chỉ có thể từ chối có lý do");
    await trx
      .updateTable("data_subject_requests")
      .set({
        status: input.outcome,
        resolution_note: note,
        closed_by: ctx.userId,
        closed_at: sql<Date>`now()`,
        version: r.version + 1,
      })
      .where("id", "=", id)
      .execute();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: r.current_branch_id,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "dsr.closed",
      targetType: "data_request",
      targetId: id,
      outcome: "success",
      before: { status: r.status },
      after: { status: input.outcome, studentId: r.student_id, requestType: r.request_type },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
    const { warningDays } = await settingsOf(trx, ctx.organizationId);
    return toView(await baseQuery(trx).where("d.id", "=", id).executeTakeFirstOrThrow(), today, warningDays);
  });
}
