import { type Kysely, type Transaction, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import { AppError, NotFoundError, ValidationError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit } from "../../audit/index.ts";
import type { TenantContext } from "../../authz/index.ts";
import type { RelationshipVerificationInput } from "../domain/directory.ts";
import { PURPOSE_CODES, type PurposeCode, isPurposeCode } from "../domain/purposes.ts";
import { type ConsentStates, getConsentStates } from "./gate.ts";
import {
  assertChildAccess,
  assertRole,
  type Deps,
  directoryOrDeny,
  inConsentTx,
  InvalidTransitionError,
  isoDate,
  type Meta,
  RelationshipNotVerifiedError,
  todayOf,
} from "./tx.ts";

/**
 * Recording consent (T076, FR-016, FR-016a, FR-019, FR-046; data-model consent_records / consent_record_items).
 * - Only from a relationship that is `active`, holds consent authority and is `verified` (service check through the
 *   ConsentSubjectDirectory, and the `consent_records_guard` trigger for every writer) → 422 relationship_not_verified.
 * - One line per purpose (granted / refused); no "agree to everything". Purposes must belong to the chosen form version;
 *   `purpose_version` comes from the form version.
 * - Records are immutable (trigger); a change is a new record. Audit `consent.recorded` + S1 timeline events.
 */
export type ConsentMethod = "paper_signed" | "in_person_minutes" | "other_recorded";

export interface ConsentDecisionInput {
  formVersionId: string;
  method: ConsentMethod;
  signedOn: string;
  items: { purpose: PurposeCode; decision: "granted" | "refused" }[];
  scanDocumentId?: string | undefined;
  note?: string | undefined;
}

export interface ConsentRecordView {
  id: string;
  kind: "decision" | "withdrawal";
  relationshipId: string;
  guardianName?: string;
  formVersionId: string | null;
  formVersionLabel: string | null;
  formIsSample: boolean | null;
  method: ConsentMethod;
  signedOn: string;
  recordedByName: string | null;
  createdAt: string;
  note?: string;
  items: { purpose: PurposeCode; purposeVersion: number; decision: "granted" | "refused" | "withdrawn" }[];
}

interface PurposeVersionRef {
  code: string;
  version: number;
}

const parsePurposeVersions = (v: unknown): PurposeVersionRef[] => {
  const arr = typeof v === "string" ? (JSON.parse(v) as unknown) : v;
  return Array.isArray(arr)
    ? arr.filter(
        (x): x is PurposeVersionRef =>
          !!x && typeof x === "object" && isPurposeCode((x as PurposeVersionRef).code),
      )
    : [];
};

export async function loadStudentForWrite(trx: Kysely<DB>, studentId: string) {
  const s = await trx
    .selectFrom("students")
    .select(["current_branch_id", "enrollment_status"])
    .where("id", "=", studentId)
    .executeTakeFirst();
  if (!s) throw NotFoundError();
  if (s.enrollment_status === "merged") throw InvalidTransitionError("Hồ sơ đã gộp chỉ đọc");
  return { branchId: s.current_branch_id };
}

function assertSignedOn(signedOn: string, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(signedOn) || signedOn > today)
    throw ValidationError([{ path: "signedOn", message: "Ngày ký không được sau hôm nay" }]);
}

/** Records one consent decision inside `trx` (caller's DB context). Used by POST /consents and the intake flow. */
export async function recordConsentInTx(
  trx: Transaction<DB>,
  ctx: TenantContext,
  meta: Meta,
  now: Date,
  studentId: string,
  relationshipId: string,
  input: ConsentDecisionInput,
): Promise<string> {
  const directory = directoryOrDeny();
  const { branchId } = await loadStudentForWrite(trx, studentId);
  assertSignedOn(input.signedOn, todayOf(now));
  if (input.items.length === 0 || new Set(input.items.map((i) => i.purpose)).size !== input.items.length)
    throw ValidationError([{ path: "items", message: "Mỗi mục đích một dòng, không trùng" }]);
  if (input.note && input.note.length > 300)
    throw ValidationError([{ path: "note", message: "Ghi chú tối đa 300 ký tự" }]);

  const form = await trx
    .selectFrom("consent_form_versions")
    .select(["id", "purpose_versions"])
    .where("id", "=", input.formVersionId)
    .where("organization_id", "=", ctx.organizationId)
    .executeTakeFirst();
  if (!form) throw ValidationError([{ path: "formVersionId", message: "Không tìm thấy phiên bản văn bản" }]);
  const versions = new Map(parsePurposeVersions(form.purpose_versions).map((p) => [p.code, p.version]));
  for (const it of input.items)
    if (!versions.has(it.purpose))
      throw ValidationError([
        { path: "items", message: `Mục đích ${it.purpose} không có trong phiên bản văn bản đã chọn` },
      ]);

  if (input.scanDocumentId) {
    const doc = await trx
      .selectFrom("student_documents")
      .select("id")
      .where("id", "=", input.scanDocumentId)
      .where("student_id", "=", studentId)
      .where("doc_type", "=", "consent_form")
      .executeTakeFirst();
    if (!doc) throw ValidationError([{ path: "scanDocumentId", message: "Bản chụp không hợp lệ" }]);
  }

  if (!(await directory.relationshipCanConsent(trx, ctx, relationshipId, studentId)))
    throw RelationshipNotVerifiedError();

  const recordId = newId();
  await trx
    .insertInto("consent_records")
    .values({
      id: recordId,
      organization_id: ctx.organizationId,
      student_id: studentId,
      guardian_relationship_id: relationshipId,
      kind: "decision",
      form_version_id: input.formVersionId,
      method: input.method,
      signed_on: input.signedOn,
      recorded_by: ctx.userId,
      scan_document_id: input.scanDocumentId ?? null,
      note: input.note?.trim() || null,
    })
    .execute();
  await trx
    .insertInto("consent_record_items")
    .values(
      input.items.map((it) => ({
        record_id: recordId,
        organization_id: ctx.organizationId,
        purpose_code: it.purpose,
        purpose_version: versions.get(it.purpose)!,
        decision: it.decision,
      })),
    )
    .execute();
  await recordAudit(trx, {
    organizationId: ctx.organizationId,
    branchId,
    actorType: "user",
    actorUserId: ctx.userId,
    action: "consent.recorded",
    targetType: "student",
    targetId: studentId,
    outcome: "success",
    after: {
      relationshipId,
      purpose: input.items.map((i) => `${i.purpose}=${i.decision}`).join(","),
    },
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
  for (const it of input.items)
    await directory.appendTimelineEvent(trx, ctx, {
      studentId,
      kind: "recorded",
      purpose: it.purpose,
      recordId,
      occurredOn: input.signedOn,
    });
  return recordId;
}

/** POST /students/{id}/consents. */
export async function recordConsent(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
  input: ConsentDecisionInput & { relationshipId: string },
  meta: Meta,
): Promise<{ recordId: string; states: ConsentStates }> {
  await assertChildAccess(deps.db, ctx, studentId, "consent.record");
  const recordId = await inConsentTx(deps.db, ctx, (trx) =>
    recordConsentInTx(trx, ctx, meta, deps.clock.now(), studentId, input.relationshipId, input),
  );
  return { recordId, states: await getConsentStates(deps.db, ctx, studentId) };
}

/**
 * POST /students/{id}/intake/verify-and-consent (FR-016a): V1 verification of the relationship, then the consent
 * decision, in ONE transaction — if the consent part fails, the verification is rolled back too.
 * Needs both `guardian.verify_relationship` (owner / branch manager, MFA) and `consent.record`.
 */
export async function verifyAndRecordConsent(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
  input: {
    relationshipId: string;
    verification: RelationshipVerificationInput;
    consent: ConsentDecisionInput;
  },
  meta: Meta,
): Promise<{ relationshipId: string; recordId: string; states: ConsentStates }> {
  await assertRole(deps.db, ctx, "guardian.verify_relationship");
  await assertChildAccess(deps.db, ctx, studentId, "consent.record");
  const directory = directoryOrDeny();
  const recordId = await inConsentTx(deps.db, ctx, async (trx) => {
    await directory.verifyRelationship(trx, ctx, meta, input.relationshipId, studentId, input.verification);
    return recordConsentInTx(
      trx,
      ctx,
      meta,
      deps.clock.now(),
      studentId,
      input.relationshipId,
      input.consent,
    );
  });
  return {
    relationshipId: input.relationshipId,
    recordId,
    states: await getConsentStates(deps.db, ctx, studentId),
  };
}

/** Consent history of a child (immutable records, newest first) — S1 only (guardian names are S1). */
export async function loadConsentHistory(trx: Kysely<DB>, studentId: string): Promise<ConsentRecordView[]> {
  const records = await trx
    .selectFrom("consent_records as r")
    .leftJoin("guardian_relationships as gr", "gr.id", "r.guardian_relationship_id")
    .leftJoin("guardians as g", "g.id", "gr.guardian_id")
    .leftJoin("consent_form_versions as f", "f.id", "r.form_version_id")
    .leftJoin("users as u", "u.id", "r.recorded_by")
    .select([
      "r.id",
      "r.kind",
      "r.guardian_relationship_id",
      "r.form_version_id",
      "r.method",
      "r.signed_on",
      "r.note",
      "r.created_at",
      "g.full_name",
      "f.version_label",
      "f.is_sample",
      "u.display_name",
    ])
    .where("r.student_id", "=", studentId)
    .orderBy("r.created_at", "desc")
    .orderBy("r.id", "desc")
    .limit(200)
    .execute();
  const items = records.length
    ? await trx
        .selectFrom("consent_record_items")
        .select(["record_id", "purpose_code", "purpose_version", "decision"])
        .where(
          "record_id",
          "in",
          records.map((r) => r.id),
        )
        .execute()
    : [];
  const order = (p: string) => PURPOSE_CODES.indexOf(p as PurposeCode);
  return records.map((r) => ({
    id: r.id,
    kind: r.kind as ConsentRecordView["kind"],
    relationshipId: r.guardian_relationship_id,
    ...(r.full_name ? { guardianName: r.full_name } : {}),
    formVersionId: r.form_version_id,
    formVersionLabel: r.version_label ?? null,
    formIsSample: r.is_sample ?? null,
    method: r.method as ConsentMethod,
    signedOn: isoDate(r.signed_on)!,
    recordedByName: r.display_name ?? null,
    createdAt: new Date(r.created_at).toISOString(),
    ...(r.note ? { note: r.note } : {}),
    items: items
      .filter((i) => i.record_id === r.id)
      .sort((a, b) => order(a.purpose_code) - order(b.purpose_code))
      .map((i) => ({
        purpose: i.purpose_code as PurposeCode,
        purposeVersion: i.purpose_version,
        decision: i.decision as ConsentRecordView["items"][number]["decision"],
      })),
  }));
}

/**
 * GET /students/{id}/consents: states of every purpose + history. Parents (LK, own child) get the states only
 * (P0 has no S1 history: guardian names, recorders).
 */
export async function getStudentConsents(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
): Promise<{ states: ConsentStates; history: ConsentRecordView[] }> {
  const parent = ctx.activeRole === "parent";
  await assertChildAccess(deps.db, ctx, studentId, "consent.read_state", parent ? "P0" : "S1");
  const states = await getConsentStates(deps.db, ctx, studentId);
  if (parent) return { states, history: [] };
  const history = await inConsentTx(deps.db, ctx, (trx) => loadConsentHistory(trx, studentId));
  return { states, history };
}

/** Raw decision facts of one purpose for one child (caller-checked SQL function), newest first. */
export async function decisionFacts(trx: Kysely<DB>, studentId: string, purpose: PurposeCode) {
  return (
    await sql<{
      record_id: string;
      relationship_id: string;
      recorded_at: Date;
      decision: "granted" | "refused" | "withdrawn";
      form_version_id: string | null;
    }>`select record_id, relationship_id, recorded_at, decision, form_version_id
        from consent_decision_facts(${studentId}::uuid, ${purpose})
        order by recorded_at desc, record_id desc`.execute(trx)
  ).rows;
}

export const NotGrantedError = () =>
  new AppError(409, "invalid_transition", "Người giám hộ này chưa có đồng ý hiệu lực cho mục đích đã chọn");
