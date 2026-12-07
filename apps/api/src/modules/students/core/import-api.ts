import { type Transaction, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit } from "../../audit/index.ts";
import type { TenantContext } from "../../authz/index.ts";
import { appendTimelineEvent } from "../timeline/timeline.ts";
import { type DuplicateCandidate, findDuplicates as findDuplicatesTx } from "./duplicates.ts";
import { birthMonthOf, normalizeDisplayName, normalizeVietnameseName } from "./normalize.ts";
import { assertCan } from "./tx.ts";

/**
 * Port used ONLY by the `imports` module (T133, contracts/internal-interfaces.md §2 `importApi`; FR-056, FR-059,
 * FR-060, FR-062, FR-063). Every function runs inside the caller's tenant transaction (the import job's, with the
 * importer's signed active role), so RLS applies to every row exactly as for a request.
 *
 * - Idempotent: a child, guardian or relationship created from an import row carries `import_row_id` (UNIQUE);
 *   a retry finds the existing child instead of creating a second one (FR-060).
 * - Never merges and never overwrites: fill-empty writes only fields that are empty now (FR-059).
 * - Imported relationships are always `unverified`, never with consent authority (FR-056).
 * - S2 items (strength / interest / support need) are passed ONLY after the caller's M1 checkpoint; an item equal
 *   to an active item of the same kind (normalized content) is skipped, so re-imports never duplicate (FQ-3).
 */
type RelationType = "mother" | "father" | "grandparent" | "sibling" | "legal_guardian" | "other_caregiver";
type Gender = "female" | "male" | "other";
type Meta = { ip: string; requestId: string };

export interface ImportRef {
  batchId: string;
  rowId: string;
  /** Service-clock date of the run (`yyyy-mm-dd`), used for the timeline event. */
  today: string;
}

export interface ImportProfileItem {
  kind: "strength" | "interest" | "support_need";
  content: string;
  sourceCode: string;
}

export interface ImportStudentInput {
  fullName: string;
  dateOfBirth: string;
  branchId: string;
  startsOn: string;
  gender?: Gender | undefined;
  preferredName?: string | undefined;
  homeLanguage?: string | undefined;
  guardian?:
    { fullName: string; phone: string; email?: string | undefined; relationType: RelationType } | undefined;
}

export interface ImportResultRefs {
  studentId: string;
  guardianIds: string[];
  relationshipIds: string[];
  profileItemIds: string[];
}

/** Values written by fill-empty (the previous value was empty), kept in `import_rows.filled_fields` for undo. */
export interface FilledFields {
  details?: { gender?: string; homeLanguage?: string };
  preferredName?: string;
}

export interface UndoTarget {
  rowId: string;
  result: "created" | "filled";
  refs: ImportResultRefs;
  filled?: FilledFields | null;
}

export interface UndoOutcome {
  /** Fill-empty rows whose fields were emptied again and whose imported items were ended. */
  reverted: string[];
  /** Created children (rows) removed by the undo (no data added after the import). */
  removed: string[];
  /** Created children (rows) that cannot be removed automatically: listed for manual handling (FR-063). */
  manual: { rowId: string; studentId: string; reasons: string[] }[];
}

const nameKey = (v: string) => normalizeVietnameseName(v);
const contentKey = (v: string) => normalizeVietnameseName(v).replace(/[.!?;,]+$/g, "");

async function findDuplicates(
  trx: Transaction<DB>,
  c: { fullName: string; dateOfBirth: string; guardianPhone?: string | undefined },
): Promise<DuplicateCandidate[]> {
  return findDuplicatesTx(trx, {
    nameSearch: nameKey(c.fullName),
    dateOfBirth: c.dateOfBirth,
    dobPrecision: "day",
    phoneE164: c.guardianPhone ?? null,
    code: null,
  });
}

/** Whether a guardian with this phone exists in the organization but outside the caller's visibility (FR-059c). */
async function guardianExistsOutOfScope(trx: Transaction<DB>, phoneE164: string): Promise<boolean> {
  const visible = await trx
    .selectFrom("guardians")
    .select("id")
    .where("phone_e164", "=", phoneE164)
    .executeTakeFirst();
  if (visible) return false;
  const r = await sql<{ e: boolean }>`select guardians_exist_in_org(${phoneE164}, ${null}) as e`.execute(trx);
  return r.rows[0]?.e === true;
}

/** Visible guardian with this phone (reused instead of creating a second record, FR-011/FR-059c). */
async function visibleGuardianByPhone(trx: Transaction<DB>, phoneE164: string): Promise<string | null> {
  const g = await trx
    .selectFrom("guardians")
    .select("id")
    .where("phone_e164", "=", phoneE164)
    .orderBy("created_at")
    .executeTakeFirst();
  return g?.id ?? null;
}

async function addGuardian(
  trx: Transaction<DB>,
  ctx: TenantContext,
  meta: Meta,
  child: { studentId: string; branchId: string },
  g: NonNullable<ImportStudentInput["guardian"]>,
  ref: ImportRef,
  primary: boolean,
): Promise<{ guardianId: string; relationshipId: string } | null> {
  let guardianId = await visibleGuardianByPhone(trx, g.phone);
  if (!guardianId) {
    guardianId = newId();
    const fullName = normalizeDisplayName(g.fullName);
    // No RETURNING: the new guardian is visible only once related to a child (RLS app_guardian_visible).
    await trx
      .insertInto("guardians")
      .values({
        id: guardianId,
        organization_id: ctx.organizationId,
        full_name: fullName,
        name_search: nameKey(fullName),
        phone_e164: g.phone,
        email: g.email ?? null,
        created_by: ctx.userId,
        import_batch_id: ref.batchId,
        import_row_id: ref.rowId,
      })
      .execute();
  } else {
    const existing = await trx
      .selectFrom("guardian_relationships")
      .select("id")
      .where("student_id", "=", child.studentId)
      .where("guardian_id", "=", guardianId)
      .where("status", "<>", "ended")
      .executeTakeFirst();
    if (existing) return null;
  }
  const relationshipId = newId();
  await trx
    .insertInto("guardian_relationships")
    .values({
      id: relationshipId,
      organization_id: ctx.organizationId,
      student_id: child.studentId,
      guardian_id: guardianId,
      relation_type: g.relationType,
      has_consent_authority: false,
      may_be_contacted: true,
      is_primary_contact: primary,
      verification_status: "unverified",
      recorded_by: ctx.userId,
      import_batch_id: ref.batchId,
      import_row_id: ref.rowId,
    })
    .execute();
  await recordAudit(trx, {
    organizationId: ctx.organizationId,
    branchId: child.branchId,
    actorType: "user",
    actorUserId: ctx.userId,
    action: "guardian.relationship.created",
    targetType: "student",
    targetId: child.studentId,
    outcome: "success",
    after: { relationshipId, guardianId, relationType: g.relationType, verificationStatus: "unverified" },
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
  return { guardianId, relationshipId };
}

/**
 * Adds S2 items, skipping any equal (kind + normalized content) to an active item of the child. The caller MUST
 * have passed `openConsentCheckpoint(ctx, studentId, ["M1_EDUCATION_RECORD"])` right before (FR-017b, FQ-3);
 * RLS (`WITH CHECK` on the S2 level) is the independent second layer.
 */
async function addProfileItems(
  trx: Transaction<DB>,
  ctx: TenantContext,
  meta: Meta,
  child: { studentId: string; branchId: string },
  items: readonly ImportProfileItem[],
): Promise<string[]> {
  if (items.length === 0) return [];
  const existing = await trx
    .selectFrom("student_profile_items")
    .select(["kind", "content"])
    .where("student_id", "=", child.studentId)
    .where("status", "=", "active")
    .where(
      "kind",
      "in",
      items.map((i) => i.kind),
    )
    .execute();
  const seen = new Set(existing.map((e) => `${e.kind}\u0000${contentKey(e.content)}`));
  const ids: string[] = [];
  for (const item of items) {
    const key = `${item.kind}\u0000${contentKey(item.content)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const id = newId();
    await trx
      .insertInto("student_profile_items")
      .values({
        id,
        organization_id: ctx.organizationId,
        student_id: child.studentId,
        kind: item.kind,
        content: normalizeDisplayName(item.content),
        details: JSON.stringify({}),
        source_code: item.sourceCode,
        created_by: ctx.userId,
        updated_by: ctx.userId,
      })
      .execute();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: child.branchId,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "student.profile.item_added",
      targetType: "student",
      targetId: child.studentId,
      outcome: "success",
      after: { itemId: id, itemKind: item.kind, source: item.sourceCode },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
    ids.push(id);
  }
  return ids;
}

/** The child already created from this import row, if any (retry after an interruption, FR-060). */
async function createdFromRow(trx: Transaction<DB>, rowId: string): Promise<string | null> {
  const s = await trx
    .selectFrom("students")
    .select("id")
    .where("import_row_id", "=", rowId)
    .executeTakeFirst();
  return s?.id ?? null;
}

async function createFromImport(
  trx: Transaction<DB>,
  ctx: TenantContext,
  input: ImportStudentInput,
  ref: ImportRef,
  meta: Meta,
): Promise<ImportResultRefs> {
  assertCan(ctx, "student.create", { branchId: input.branchId });
  const again = await createdFromRow(trx, ref.rowId);
  if (again) return { studentId: again, guardianIds: [], relationshipIds: [], profileItemIds: [] };
  const id = newId();
  const fullName = normalizeDisplayName(input.fullName);
  const code = (await sql<{ code: string }>`select students_allocate_code() as code`.execute(trx)).rows[0]!
    .code;
  await trx
    .insertInto("students")
    .values({
      id,
      organization_id: ctx.organizationId,
      student_code: code,
      full_name: fullName,
      preferred_name: input.preferredName ? normalizeDisplayName(input.preferredName) : null,
      name_search: nameKey(fullName),
      birth_month: birthMonthOf(input.dateOfBirth),
      current_branch_id: input.branchId,
      enrollment_status: "intake",
      is_synthetic: false, // forced by students_real_data_guard (synthetic org) / refused when real data is locked
      created_by: ctx.userId,
      import_batch_id: ref.batchId,
      import_row_id: ref.rowId,
    })
    .execute();
  await trx
    .insertInto("student_details")
    .values({
      student_id: id,
      organization_id: ctx.organizationId,
      date_of_birth: input.dateOfBirth,
      dob_precision: "day",
      gender: input.gender ?? null,
      home_language: input.homeLanguage ?? null,
      updated_by: ctx.userId,
    })
    .execute();
  await trx
    .insertInto("enrollments")
    .values({
      id: newId(),
      organization_id: ctx.organizationId,
      student_id: id,
      branch_id: input.branchId,
      status: "intake",
      starts_on: input.startsOn,
      created_by: ctx.userId,
    })
    .execute();
  await recordAudit(trx, {
    organizationId: ctx.organizationId,
    branchId: input.branchId,
    actorType: "user",
    actorUserId: ctx.userId,
    action: "student.created",
    targetType: "student",
    targetId: id,
    outcome: "success",
    after: { status: "intake", branchId: input.branchId, source: "import", version: 1 },
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
  const refs: ImportResultRefs = { studentId: id, guardianIds: [], relationshipIds: [], profileItemIds: [] };
  if (input.guardian) {
    const g = await addGuardian(
      trx,
      ctx,
      meta,
      { studentId: id, branchId: input.branchId },
      input.guardian,
      ref,
      true,
    );
    if (g) {
      refs.guardianIds.push(g.guardianId);
      refs.relationshipIds.push(g.relationshipId);
    }
  }
  await appendTimelineEvent(trx, ctx, {
    type: "student.profile.created",
    studentId: id,
    occurredOn: ref.today,
    source: "SYSTEM",
    refType: "student",
    refId: id,
  });
  await appendTimelineEvent(trx, ctx, {
    type: "student.enrollment.started",
    studentId: id,
    occurredOn: input.startsOn,
    source: "SYSTEM",
    refType: "student",
    refId: id,
    params: { status: "intake" },
  });
  return refs;
}

/**
 * Fill-empty (FR-059 "Bổ sung vào hồ sơ đã có — chỉ điền trường đang trống"): writes gender / home language /
 * preferred name only where empty now, adds the guardian when no relationship with that phone exists, and adds S2
 * items (caller passed the M1 checkpoint). The child must be visible at S1 (RLS) and in the importer's branch scope.
 */
async function fillEmptyFromImport(
  trx: Transaction<DB>,
  ctx: TenantContext,
  studentId: string,
  input: Omit<ImportStudentInput, "fullName" | "dateOfBirth" | "startsOn" | "branchId">,
  items: readonly ImportProfileItem[],
  ref: ImportRef,
  meta: Meta,
): Promise<{ refs: ImportResultRefs; filled: FilledFields }> {
  const s = await trx
    .selectFrom("students as s")
    .innerJoin("student_details as d", "d.student_id", "s.id")
    .select(["s.current_branch_id", "s.preferred_name", "s.enrollment_status", "d.gender", "d.home_language"])
    .where("s.id", "=", studentId)
    .executeTakeFirst();
  if (!s || s.enrollment_status === "merged") throw new Error("fill_target_not_visible");
  assertCan(ctx, "student.update_basic", { branchId: s.current_branch_id });
  const child = { studentId, branchId: s.current_branch_id };
  const filled: FilledFields = {};
  const details: { gender?: string; home_language?: string } = {};
  if (input.gender && !s.gender) details.gender = input.gender;
  if (input.homeLanguage && !s.home_language) details.home_language = input.homeLanguage;
  if (Object.keys(details).length) {
    await trx
      .updateTable("student_details")
      .set({ ...details, updated_by: ctx.userId, version: sql`version + 1` })
      .where("student_id", "=", studentId)
      .execute();
    filled.details = {
      ...(details.gender ? { gender: details.gender } : {}),
      ...(details.home_language ? { homeLanguage: details.home_language } : {}),
    };
  }
  if (input.preferredName && !s.preferred_name) {
    await trx
      .updateTable("students")
      .set({ preferred_name: normalizeDisplayName(input.preferredName), version: sql`version + 1` })
      .where("id", "=", studentId)
      .execute();
    filled.preferredName = input.preferredName;
  }
  const refs: ImportResultRefs = { studentId, guardianIds: [], relationshipIds: [], profileItemIds: [] };
  if (input.guardian) {
    const g = await addGuardian(trx, ctx, meta, child, input.guardian, ref, false);
    if (g) {
      refs.guardianIds.push(g.guardianId);
      refs.relationshipIds.push(g.relationshipId);
    }
  }
  refs.profileItemIds = await addProfileItems(trx, ctx, meta, child, items);
  if (filled.details || filled.preferredName)
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: child.branchId,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "student.updated",
      targetType: "student",
      targetId: studentId,
      outcome: "success",
      after: { source: "import", section: "basic" },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
  return { refs, filled };
}

/**
 * Data recorded after the import that blocks automatic undo (FR-063): consents, medical/educational records,
 * documents, assignments, profile items not added by this import, transfers, parent links, later edits.
 * Reads under the caller's RLS; a child the caller cannot see is reported as "not_visible" (fail closed).
 */
async function listDependentsOf(
  trx: Transaction<DB>,
  children: readonly { studentId: string; ownItemIds: readonly string[] }[],
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  for (const c of children) {
    const reasons: string[] = [];
    const id = c.studentId;
    const s = await trx
      .selectFrom("students")
      .select(["version", "enrollment_status"])
      .where("id", "=", id)
      .executeTakeFirst();
    if (!s) {
      out.set(id, ["not_visible"]);
      continue;
    }
    if (s.version > 1 || s.enrollment_status !== "intake") reasons.push("edited");
    const count = async (
      table:
        | "consent_records"
        | "external_assessments"
        | "student_assignments"
        | "student_documents"
        | "prior_educational_assessments"
        | "branch_transfers",
    ) =>
      Number(
        (
          await trx
            .selectFrom(table)
            .select((eb) => eb.fn.countAll<string>().as("n"))
            .where("student_id", "=", id)
            .executeTakeFirst()
        )?.n ?? 0,
      );
    if (await count("consent_records")) reasons.push("consent");
    if (await count("external_assessments")) reasons.push("assessment");
    if (await count("prior_educational_assessments")) reasons.push("assessment");
    if (await count("student_assignments")) reasons.push("assignment");
    if (await count("student_documents")) reasons.push("document");
    if (await count("branch_transfers")) reasons.push("transfer");
    let items = trx
      .selectFrom("student_profile_items")
      .select((eb) => eb.fn.countAll<string>().as("n"))
      .where("student_id", "=", id);
    if (c.ownItemIds.length) items = items.where("id", "not in", [...c.ownItemIds]);
    if (Number((await items.executeTakeFirst())?.n ?? 0)) reasons.push("profile_item");
    const links = await trx
      .selectFrom("guardian_account_links as l")
      .innerJoin("guardian_relationships as r", "r.id", "l.relationship_id")
      .select("l.id")
      .where("r.student_id", "=", id)
      .executeTakeFirst();
    if (links) reasons.push("parent_link");
    const enr = await trx
      .selectFrom("enrollments")
      .select((eb) => eb.fn.countAll<string>().as("n"))
      .where("student_id", "=", id)
      .executeTakeFirst();
    if (Number(enr?.n ?? 0) > 1) reasons.push("enrollment");
    out.set(id, [...new Set(reasons)]);
  }
  return out;
}

/**
 * Undo (FR-063): fill-empty rows → filled fields emptied again (only if still equal to what the import wrote),
 * imported S2 items ended, imported relationships ended. Created children without data added after the import are
 * removed through `imports_undo_created_student` (migration 0026, founder D-35: app_job + the importer's signed role,
 * this batch only, blockers re-checked in the database); the others are listed in `manual` with their reasons.
 */
async function undoImported(
  trx: Transaction<DB>,
  ctx: TenantContext,
  targets: readonly UndoTarget[],
  meta: Meta,
  batchId?: string,
): Promise<UndoOutcome> {
  const outcome: UndoOutcome = { reverted: [], removed: [], manual: [] };
  const created = targets.filter((t) => t.result === "created");
  const deps = await listDependentsOf(
    trx,
    created.map((t) => ({ studentId: t.refs.studentId, ownItemIds: t.refs.profileItemIds })),
  );
  for (const t of created) {
    const reasons = deps.get(t.refs.studentId) ?? [];
    if (reasons.length === 0 && batchId) {
      const branch = await trx
        .selectFrom("students")
        .select("current_branch_id")
        .where("id", "=", t.refs.studentId)
        .executeTakeFirst();
      const { rows } = await sql<{ ok: boolean }>`
        select imports_undo_created_student(${t.refs.studentId}::uuid, ${batchId}::uuid) as ok`.execute(trx);
      if (rows[0]?.ok) {
        await recordAudit(trx, {
          organizationId: ctx.organizationId,
          branchId: branch?.current_branch_id ?? null,
          actorType: "user",
          actorUserId: ctx.userId,
          action: "student.deleted",
          targetType: "student",
          targetId: t.refs.studentId,
          outcome: "success",
          reason: "import_undo",
          ipAddress: meta.ip,
          requestId: meta.requestId,
        });
        outcome.removed.push(t.rowId);
        continue;
      }
    }
    outcome.manual.push({
      rowId: t.rowId,
      studentId: t.refs.studentId,
      reasons: reasons.length ? reasons : ["removal_unavailable"],
    });
  }
  for (const t of targets.filter((x) => x.result === "filled")) {
    const id = t.refs.studentId;
    const s = await trx
      .selectFrom("students as s")
      .innerJoin("student_details as d", "d.student_id", "s.id")
      .select(["s.current_branch_id", "s.preferred_name", "d.gender", "d.home_language"])
      .where("s.id", "=", id)
      .executeTakeFirst();
    if (!s) {
      outcome.manual.push({ rowId: t.rowId, studentId: id, reasons: ["not_visible"] });
      continue;
    }
    const f = t.filled ?? {};
    const reset: { gender?: null; home_language?: null } = {};
    if (f.details?.gender && s.gender === f.details.gender) reset.gender = null;
    if (f.details?.homeLanguage && s.home_language === f.details.homeLanguage) reset.home_language = null;
    if (Object.keys(reset).length)
      await trx
        .updateTable("student_details")
        .set({ ...reset, updated_by: ctx.userId, version: sql`version + 1` })
        .where("student_id", "=", id)
        .execute();
    if (f.preferredName && s.preferred_name === normalizeDisplayName(f.preferredName))
      await trx
        .updateTable("students")
        .set({ preferred_name: null, version: sql`version + 1` })
        .where("id", "=", id)
        .execute();
    if (t.refs.profileItemIds.length)
      await trx
        .updateTable("student_profile_items")
        .set({ status: "ended", updated_by: ctx.userId, version: sql`version + 1` })
        .where("id", "in", t.refs.profileItemIds)
        .where("status", "=", "active")
        .execute();
    if (t.refs.relationshipIds.length)
      await trx
        .updateTable("guardian_relationships")
        .set({ status: "ended", ends_on: sql`current_date`, version: sql`version + 1` })
        .where("id", "in", t.refs.relationshipIds)
        .where("status", "<>", "ended")
        .execute();
    await recordAudit(trx, {
      organizationId: ctx.organizationId,
      branchId: s.current_branch_id,
      actorType: "user",
      actorUserId: ctx.userId,
      action: "student.updated",
      targetType: "student",
      targetId: id,
      outcome: "success",
      after: { source: "import_undo", section: "basic" },
      ipAddress: meta.ip,
      requestId: meta.requestId,
    });
    outcome.reverted.push(t.rowId);
  }
  return outcome;
}

export const importApi = {
  findDuplicates,
  guardianExistsOutOfScope,
  createFromImport,
  fillEmptyFromImport,
  listDependentsOf,
  undoImported,
  contentKey,
};
export type ImportApi = typeof importApi;
