import { type Transaction, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { AppError, NotFoundError, ValidationError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import { recordAudit } from "../../audit/index.ts";
import type { TenantContext } from "../../authz/index.ts";
import { assertProcessing } from "../../consent/index.ts";
import { assertStudentLevel, getStudentLevels } from "../access/assert.ts";
import type { AccessLevel } from "../access/levels.ts";
import { recordStudentView } from "../access/view-marks.ts";
import { insertGuardianRelationship, resolveGuardianForLink } from "../guardians/guardian-service.ts";
import { appendTimelineEvent } from "../timeline/timeline.ts";
import { findDuplicates, PossibleDuplicateError } from "./duplicates.ts";
import {
  birthMonthOf,
  normalizeDisplayName,
  normalizePhoneVN,
  normalizeVietnameseName,
} from "./normalize.ts";
import {
  type AssigneeRef,
  type Completeness,
  type CompletenessGroup,
  type StudentTab,
  completenessExpr,
  completenessOf,
  loadAssignees,
  tabsFor,
} from "./read-model.ts";
import { completenessWarning, type RecordsWarningCode, recordsWarnings } from "./completeness.ts";
import {
  assertCan,
  InvalidTransitionError,
  inStudentTx,
  isManagerRole,
  mayEditWithdrawn,
  todayOf,
  VersionConflictError,
} from "./tx.ts";

/**
 * Children: create, read, update, status (T048, FR-001 → FR-008, FR-014, FR-046, FR-082). Every operation runs the
 * role-level check (matrix 002), then the per-child level (assertStudentLevel → 404 + audit access.denied), then
 * the work in one tenant transaction under RLS (independent second layer).
 */
type Deps = Pick<ServiceDeps, "db" | "clock">;
export type Meta = { ip: string; requestId: string };
type EnrollmentStatus = "intake" | "active" | "paused" | "withdrawn" | "merged";
type Gender = "female" | "male" | "other" | "unspecified";
type RelationType = "mother" | "father" | "grandparent" | "sibling" | "legal_guardian" | "other_caregiver";

export interface StudentListItemView {
  id: string;
  studentCode: string;
  fullName: string;
  preferredName?: string;
  birthMonth: string;
  branchId: string;
  branchName: string;
  status: EnrollmentStatus;
  isSynthetic: boolean;
  assignees: AssigneeRef[];
  completeness?: { done: number; total: 8 };
  flags?: StudentFlag[];
}

export interface StudentDetailView extends StudentListItemView {
  dateOfBirth?: string;
  dobPrecision?: "day" | "month";
  gender?: Gender;
  homeLanguage?: string;
  groupLabel?: string;
  adminNote?: string;
  startsOn?: string;
  mergedIntoCode?: string;
  tabs: StudentTab[];
  completeness: Completeness;
  warnings: { code: "no_consent_authority_guardian" | "restricted_guardian" | RecordsWarningCode }[];
  version: number;
}

export type StudentFlag =
  "no_assignee" | "no_consent" | "s3_unverified" | "incomplete" | "guardian_unverified" | "open_dsr";

export interface CreateStudentInput {
  fullName: string;
  dateOfBirth: string;
  dobPrecision: "day" | "month";
  branchId: string;
  startsOn: string;
  preferredName?: string | undefined;
  gender?: Gender | undefined;
  homeLanguage?: string | undefined;
  groupLabel?: string | undefined;
  adminNote?: string | undefined;
  guardian?:
    | {
        fullName: string;
        phone: string;
        relationType: RelationType;
        guardianId?: string | undefined;
        hasConsentAuthority?: boolean | undefined;
        mayBeContacted?: boolean | undefined;
      }
    | undefined;
  duplicateAcknowledged?: boolean | undefined;
  draftId?: string | undefined;
}

const nameError = () => ValidationError([{ path: "fullName", message: "Họ tên quá dài" }]);

function checkDob(dateOfBirth: string, precision: "day" | "month", now: Date): string {
  const dob = precision === "month" ? birthMonthOf(dateOfBirth) : dateOfBirth;
  if (dob > todayOf(now))
    throw ValidationError([{ path: "dateOfBirth", message: "Ngày sinh không được ở tương lai" }]);
  return dob;
}

function normalizedName(fullName: string) {
  const display = normalizeDisplayName(fullName);
  const search = normalizeVietnameseName(display);
  if (display.length < 1 || display.length > 120 || search.length > 160) throw nameError();
  return { display, search };
}

async function activeBranch(trx: Transaction<DB>, branchId: string): Promise<void> {
  const b = await trx.selectFrom("branches").select("status").where("id", "=", branchId).executeTakeFirst();
  if (!b) throw NotFoundError();
  if (b.status !== "active")
    throw ValidationError([{ path: "branchId", message: "Chi nhánh đã ngừng hoạt động" }]);
}

const studentAudit = (
  ctx: TenantContext,
  meta: Meta,
  e: {
    action: string;
    studentId: string;
    branchId: string;
    before?: object;
    after?: object;
    reason?: string;
  },
) => ({
  organizationId: ctx.organizationId,
  branchId: e.branchId,
  actorType: "user" as const,
  actorUserId: ctx.userId,
  action: e.action,
  targetType: "student",
  targetId: e.studentId,
  outcome: "success" as const,
  before: (e.before as Record<string, unknown>) ?? null,
  after: (e.after as Record<string, unknown>) ?? null,
  reason: e.reason ?? null,
  ipAddress: meta.ip,
  requestId: meta.requestId,
});

// ---------------------------------------------------------------------------------------------------------------
// Create

export async function createStudent(
  deps: Deps,
  ctx: TenantContext,
  input: CreateStudentInput,
  meta: Meta,
): Promise<StudentDetailView> {
  assertCan(ctx, "student.create", { branchId: input.branchId });
  const now = deps.clock.now();
  const dob = checkDob(input.dateOfBirth, input.dobPrecision, now);
  const name = normalizedName(input.fullName);
  let guardianPhone: string | null = null;
  if (input.guardian) {
    guardianPhone = normalizePhoneVN(input.guardian.phone);
    if (!guardianPhone)
      throw ValidationError([{ path: "guardian.phone", message: "Số điện thoại Việt Nam không hợp lệ" }]);
  }
  const id = newId();
  await inStudentTx(deps, ctx, async (trx) => {
    await activeBranch(trx, input.branchId);
    const existingGuardianId = input.guardian?.guardianId
      ? await resolveGuardianForLink(trx, input.guardian.guardianId)
      : null;
    const candidates = await findDuplicates(trx, {
      nameSearch: name.search,
      dateOfBirth: dob,
      dobPrecision: input.dobPrecision,
      phoneE164: guardianPhone,
      code: null,
    });
    if (candidates.length > 0 && input.duplicateAcknowledged !== true)
      throw new PossibleDuplicateError(candidates);

    const code = (await sql<{ code: string }>`select students_allocate_code() as code`.execute(trx)).rows[0]!
      .code;
    await trx
      .insertInto("students")
      .values({
        id,
        organization_id: ctx.organizationId,
        student_code: code,
        full_name: name.display,
        preferred_name: input.preferredName ? normalizeDisplayName(input.preferredName) : null,
        name_search: name.search,
        birth_month: birthMonthOf(dob),
        current_branch_id: input.branchId,
        enrollment_status: "intake",
        // Forced to true by students_real_data_guard in a synthetic organization; a real organization without the
        // platform switch is refused there (P0021 → 409 real_data_locked).
        is_synthetic: false,
        created_by: ctx.userId,
      })
      .execute();
    await trx
      .insertInto("student_details")
      .values({
        student_id: id,
        organization_id: ctx.organizationId,
        date_of_birth: dob,
        dob_precision: input.dobPrecision,
        gender: input.gender ?? null,
        home_language: input.homeLanguage ?? null,
        group_label: input.groupLabel ?? null,
        admin_note: input.adminNote ?? null,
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
    await recordAudit(
      trx,
      studentAudit(ctx, meta, {
        action: "student.created",
        studentId: id,
        branchId: input.branchId,
        after: { status: "intake", branchId: input.branchId, version: 1 },
      }),
    );
    if (input.guardian) {
      await insertGuardianRelationship(
        trx,
        ctx,
        meta,
        { studentId: id, branchId: input.branchId },
        {
          ...(existingGuardianId
            ? { guardianId: existingGuardianId }
            : { guardian: { fullName: input.guardian.fullName, phone: input.guardian.phone } }),
          relationType: input.guardian.relationType,
          hasConsentAuthority: input.guardian.hasConsentAuthority ?? false,
          mayBeContacted: input.guardian.mayBeContacted ?? true,
          isPrimaryContact: true,
        },
      );
    }
    if (input.draftId)
      await trx
        .deleteFrom("student_profile_drafts")
        .where("id", "=", input.draftId)
        .where("created_by", "=", ctx.userId)
        .execute();
    await appendTimelineEvent(trx, ctx, {
      type: "student.profile.created",
      studentId: id,
      occurredOn: todayOf(now),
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
  });
  return getStudentDetail(deps, ctx, id, { recordView: false });
}

// ---------------------------------------------------------------------------------------------------------------
// Read

interface StudentRow {
  id: string;
  student_code: string;
  full_name: string;
  preferred_name: string | null;
  birth_month: string;
  current_branch_id: string;
  branch_name: string;
  enrollment_status: EnrollmentStatus;
  is_synthetic: boolean;
  version: number;
  merged_into_id: string | null;
}

const baseItem = (r: StudentRow, assignees: AssigneeRef[]): StudentListItemView => ({
  id: r.id,
  studentCode: r.student_code,
  fullName: r.full_name,
  ...(r.preferred_name ? { preferredName: r.preferred_name } : {}),
  birthMonth: r.birth_month,
  branchId: r.current_branch_id,
  branchName: r.branch_name,
  status: r.enrollment_status,
  isSynthetic: r.is_synthetic,
  assignees,
});

function studentsQuery(trx: Transaction<DB>) {
  return trx
    .selectFrom("students as s")
    .innerJoin("branches as b", "b.id", "s.current_branch_id")
    .select([
      "s.id",
      "s.student_code",
      "s.full_name",
      "s.preferred_name",
      sql<string>`s.birth_month::text`.as("birth_month"),
      "s.current_branch_id",
      "b.name as branch_name",
      "s.enrollment_status",
      "s.is_synthetic",
      "s.version",
      "s.merged_into_id",
    ]);
}

/** Detail inside an open transaction for a caller whose levels are already known (non-empty). */
async function loadDetail(
  trx: Transaction<DB>,
  ctx: TenantContext,
  id: string,
  levels: ReadonlySet<AccessLevel>,
): Promise<StudentDetailView> {
  const r = (await studentsQuery(trx).where("s.id", "=", id).executeTakeFirst()) as StudentRow | undefined;
  if (!r) throw NotFoundError();
  const assignees = (await loadAssignees(trx, [id])).get(id) ?? [];
  const c = completenessExpr(sql.val(id));
  const values = (await trx
    .selectNoFrom(Object.entries(c).map(([k, e]) => e.as(k)))
    .executeTakeFirst()) as Partial<Record<CompletenessGroup, boolean>>;
  const view: StudentDetailView = {
    ...baseItem(r, assignees),
    tabs: tabsFor(levels),
    completeness: completenessOf(values, levels),
    warnings: [],
    version: r.version,
  };
  if (r.merged_into_id) {
    const m = await trx
      .selectFrom("students")
      .select("student_code")
      .where("id", "=", r.merged_into_id)
      .executeTakeFirst();
    if (m) view.mergedIntoCode = m.student_code;
  }
  if (levels.has("S1")) {
    const d = await trx
      .selectFrom("student_details")
      .select([
        sql<string>`date_of_birth::text`.as("dob"),
        "dob_precision",
        "gender",
        "home_language",
        "group_label",
        "admin_note",
      ])
      .where("student_id", "=", id)
      .executeTakeFirst();
    if (d) {
      view.dateOfBirth = d.dob;
      view.dobPrecision = d.dob_precision as "day" | "month";
      if (d.gender) view.gender = d.gender as Gender;
      if (d.home_language) view.homeLanguage = d.home_language;
      if (d.group_label) view.groupLabel = d.group_label;
      if (d.admin_note) view.adminNote = d.admin_note;
    }
    const e = await trx
      .selectFrom("enrollments")
      .select(sql<string>`starts_on::text`.as("starts_on"))
      .where("student_id", "=", id)
      .where("ends_on", "is", null)
      .executeTakeFirst();
    if (e) view.startsOn = e.starts_on;
    const rel = await trx
      .selectFrom("guardian_relationships")
      .select(["status", "has_consent_authority"])
      .where("student_id", "=", id)
      .where("status", "<>", "ended")
      .execute();
    // FR-014: an active child needs at least one ACTIVE relationship with consent authority.
    if (
      r.enrollment_status === "active" &&
      !rel.some((x) => x.status === "active" && x.has_consent_authority)
    )
      view.warnings.push({ code: "no_consent_authority_guardian" });
    // FR-013: "Không cung cấp thông tin cho người này".
    if (rel.some((x) => x.status === "restricted")) view.warnings.push({ code: "restricted_guardian" });
  }
  // Lane C (T108): FR-043a "thiếu nhóm cần thiết", pending external records, consent review items.
  // Management warning (FR-043a: Tổng quan + danh sách việc QL) — not for teachers (no S1).
  const incomplete = levels.has("S1") ? completenessWarning(r.enrollment_status, view.completeness) : null;
  if (incomplete) view.warnings.push({ code: incomplete });
  for (const code of await recordsWarnings(trx, ctx, id, levels)) view.warnings.push({ code });
  return view;
}

export async function getStudentDetail(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  opts: { recordView?: boolean } = {},
): Promise<StudentDetailView> {
  assertCan(ctx, "student.read_minimal");
  await assertStudentLevel(deps.db, ctx, id, "S0");
  const levels = await getStudentLevels(deps.db, ctx, id);
  if (!levels.has("S0")) throw NotFoundError();
  return inStudentTx(deps, ctx, async (trx) => {
    const view = await loadDetail(trx, ctx, id, levels);
    if (opts.recordView !== false)
      await recordStudentView(trx, ctx, { studentId: id, section: "profile", now: deps.clock.now() });
    return view;
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Search (FR-009, FR-009a)

export interface SearchInput {
  q?: string | undefined;
  branchId?: string | undefined;
  status?: EnrollmentStatus[] | undefined;
  careMembershipId?: string | undefined;
  flags?: StudentFlag[] | undefined;
  cursor?: string | undefined;
  limit: number;
}

const escapeLike = (v: string) => v.replace(/[\\%_]/g, (m) => `\\${m}`);

export async function searchStudents(
  deps: Deps,
  ctx: TenantContext,
  input: SearchInput,
): Promise<{ items: StudentListItemView[]; nextCursor: string | null }> {
  assertCan(ctx, "student.read_minimal");
  const offset = input.cursor ? Number(input.cursor) : 0;
  // Flags are management filters (FR-009 "chỉ người có quyền"); other roles never filter by them.
  const flags = isManagerRole(ctx) ? (input.flags ?? []) : [];
  return inStudentTx(deps, ctx, async (trx) => {
    const c = completenessExpr(sql.ref("s.id"));
    let q = studentsQuery(trx)
      .select([
        sql<string[]>`app_student_levels(s.id)`.as("levels"),
        ...Object.entries(c).map(([k, e]) => e.as(`c_${k}`)),
      ])
      .orderBy("s.name_search")
      .orderBy("s.id");
    // RLS (`students.child_read`) already limits rows to children with S0 (or P0); merged records are hidden unless
    // explicitly asked for.
    q = input.status?.length
      ? q.where("s.enrollment_status", "in", input.status)
      : q.where("s.enrollment_status", "<>", "merged");
    if (input.q) {
      const key = normalizeVietnameseName(input.q);
      q = q.where((eb) =>
        eb.or([
          eb("s.name_search", "like", `%${escapeLike(key)}%`),
          eb(sql`upper(s.student_code)`, "=", input.q!.trim().toUpperCase()),
        ]),
      );
    }
    if (input.branchId) q = q.where("s.current_branch_id", "=", input.branchId);
    if (input.careMembershipId)
      q = q.where(
        sql<boolean>`exists (select 1 from student_assignments a where a.student_id = s.id and a.ends_on is null
          and a.membership_id = ${input.careMembershipId})`,
      );
    for (const f of flags) {
      if (f === "no_assignee")
        q = q.where(
          sql<boolean>`not exists (select 1 from student_assignments a where a.student_id = s.id and a.ends_on is null)`,
        );
      if (f === "no_consent")
        q = q.where(sql<boolean>`consent_purpose_state(s.id, 'M1_EDUCATION_RECORD') <> 'granted'`);
      if (f === "guardian_unverified")
        q = q.where(
          sql<boolean>`exists (select 1 from guardian_relationships r where r.student_id = s.id
            and r.status <> 'ended' and r.verification_status = 'unverified')`,
        );
      if (f === "s3_unverified")
        q = q.where(
          sql<boolean>`exists (select 1 from external_assessments x where x.student_id = s.id
            and x.verification_status = 'unverified')`,
        );
      if (f === "open_dsr")
        q = q.where(
          sql<boolean>`exists (select 1 from data_subject_requests d where d.student_id = s.id
            and d.status not in ('completed', 'rejected'))`,
        );
      if (f === "incomplete") {
        // Groups visible to the caller's role: owner/branch manager all 8; admin staff S0 + S1 groups.
        const groups: CompletenessGroup[] =
          ctx.activeRole === "admin_staff"
            ? ["guardian_with_authority", "consent_m1", "assignees"]
            : (Object.keys(c) as CompletenessGroup[]);
        q = q.where(
          sql<boolean>`not (${sql.join(
            groups.map((g) => c[g]),
            sql` and `,
          )})`,
        );
      }
    }
    const rows = (await q
      .limit(input.limit + 1)
      .offset(offset)
      .execute()) as unknown as (StudentRow & { levels: string[] } & Record<string, unknown>)[];
    const page = rows.slice(0, input.limit);
    const assignees = await loadAssignees(
      trx,
      page.map((r) => r.id),
    );
    const items = page.map((r) => {
      const levels = new Set(r.levels as AccessLevel[]);
      const values = Object.fromEntries(Object.keys(c).map((k) => [k, r[`c_${k}`] === true])) as Record<
        CompletenessGroup,
        boolean
      >;
      const comp = completenessOf(values, levels);
      const item = baseItem(r, assignees.get(r.id) ?? []);
      item.completeness = { done: comp.done, total: 8 };
      if (isManagerRole(ctx)) {
        const f: StudentFlag[] = [];
        if ((assignees.get(r.id) ?? []).length === 0) f.push("no_assignee");
        if (levels.has("S1") && !values.consent_m1) f.push("no_consent");
        if (comp.missing.length > 0) f.push("incomplete");
        item.flags = f;
      }
      return item;
    });
    return { items, nextCursor: rows.length > input.limit ? String(offset + input.limit) : null };
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Update (S0/S1 fields, optimistic lock on students.version)

export interface UpdateStudentInput {
  fullName?: string | undefined;
  preferredName?: string | null | undefined;
  dateOfBirth?: string | undefined;
  dobPrecision?: "day" | "month" | undefined;
  gender?: Gender | null | undefined;
  homeLanguage?: string | null | undefined;
  groupLabel?: string | null | undefined;
  adminNote?: string | null | undefined;
  duplicateAcknowledged?: boolean | undefined;
  version: number;
}

async function lockStudent(trx: Transaction<DB>, id: string) {
  const s = await trx
    .selectFrom("students")
    .select(["id", "enrollment_status", "current_branch_id", "version", "name_search", "student_code"])
    .where("id", "=", id)
    .forUpdate()
    .executeTakeFirst();
  if (!s) throw NotFoundError();
  return s;
}

export async function updateStudent(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  input: UpdateStudentInput,
  meta: Meta,
): Promise<StudentDetailView> {
  assertCan(ctx, "student.update_basic");
  await assertStudentLevel(deps.db, ctx, id, "S1");
  const levels = await getStudentLevels(deps.db, ctx, id);
  return inStudentTx(deps, ctx, async (trx) => {
    const s = await lockStudent(trx, id);
    if (s.enrollment_status === "merged") throw InvalidTransitionError("Hồ sơ đã gộp chỉ đọc");
    if (s.enrollment_status === "withdrawn" && !mayEditWithdrawn(ctx))
      throw InvalidTransitionError("Hồ sơ trẻ đã nghỉ chỉ đọc");
    if (s.version !== input.version) throw VersionConflictError();
    const d = await trx
      .selectFrom("student_details")
      .select([sql<string>`date_of_birth::text`.as("dob"), "dob_precision"])
      .where("student_id", "=", id)
      .executeTakeFirstOrThrow();
    const precision = input.dobPrecision ?? (d.dob_precision as "day" | "month");
    const dob =
      input.dateOfBirth !== undefined || input.dobPrecision !== undefined
        ? checkDob(input.dateOfBirth ?? d.dob, precision, deps.clock.now())
        : undefined;
    const name = input.fullName !== undefined ? normalizedName(input.fullName) : undefined;
    if ((name && name.search !== s.name_search) || (dob && dob !== d.dob)) {
      const candidates = await findDuplicates(trx, {
        nameSearch: name?.search ?? s.name_search,
        dateOfBirth: dob ?? d.dob,
        dobPrecision: precision,
        phoneE164: null,
        code: null,
        excludeStudentId: id,
      });
      if (candidates.length > 0 && input.duplicateAcknowledged !== true)
        throw new PossibleDuplicateError(candidates);
    }
    const studentSet: Record<string, unknown> = {};
    if (name) Object.assign(studentSet, { full_name: name.display, name_search: name.search });
    if (input.preferredName !== undefined)
      studentSet.preferred_name = input.preferredName ? normalizeDisplayName(input.preferredName) : null;
    if (dob) studentSet.birth_month = birthMonthOf(dob);
    const detailSet: Record<string, unknown> = {};
    if (dob) Object.assign(detailSet, { date_of_birth: dob, dob_precision: precision });
    if (input.gender !== undefined) detailSet.gender = input.gender;
    if (input.homeLanguage !== undefined) detailSet.home_language = input.homeLanguage || null;
    if (input.groupLabel !== undefined) detailSet.group_label = input.groupLabel || null;
    if (input.adminNote !== undefined) detailSet.admin_note = input.adminNote || null;
    const updated = await trx
      .updateTable("students")
      .set({ ...studentSet, version: sql`version + 1` })
      .where("id", "=", id)
      .where("version", "=", input.version)
      .executeTakeFirst();
    if (Number(updated.numUpdatedRows) !== 1) throw VersionConflictError();
    if (Object.keys(detailSet).length > 0)
      await trx
        .updateTable("student_details")
        .set({ ...detailSet, version: sql`version + 1`, updated_by: ctx.userId })
        .where("student_id", "=", id)
        .execute();
    await recordAudit(
      trx,
      studentAudit(ctx, meta, {
        action: "student.updated",
        studentId: id,
        branchId: s.current_branch_id,
        before: { version: s.version },
        after: { version: s.version + 1 },
      }),
    );
    return loadDetail(trx, ctx, id, levels);
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Status (FR-003, FR-004, FR-007, FR-008, FR-010)

export interface ChangeStatusInput {
  status: "intake" | "active" | "paused" | "withdrawn";
  effectiveOn: string;
  reasonCode: string;
  reasonNote?: string | undefined;
}

const TRANSITIONS: Record<EnrollmentStatus, readonly EnrollmentStatus[]> = {
  intake: ["active", "withdrawn"],
  active: ["paused", "withdrawn"],
  paused: ["active", "withdrawn"],
  withdrawn: ["intake", "active"],
  merged: [],
};

export async function changeStatus(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  input: ChangeStatusInput,
  meta: Meta,
): Promise<StudentDetailView | StatusChangedWithoutAccess> {
  assertCan(ctx, "student.set_status");
  await assertStudentLevel(deps.db, ctx, id, "S1");
  // Read-only check first, so a refused reopen never reaches the consent gate.
  const current = await inStudentTx(deps, ctx, (trx) => lockStudent(trx, id));
  const from = current.enrollment_status;
  if (!TRANSITIONS[from].includes(input.status)) throw InvalidTransitionError();
  if (from === "withdrawn" && !mayEditWithdrawn(ctx))
    throw InvalidTransitionError("Chỉ chủ trung tâm hoặc quản lý chi nhánh mở lại được hồ sơ trẻ đã nghỉ");
  if (input.status === "active") {
    const hasGuardian = await inStudentTx(deps, ctx, async (trx) =>
      trx
        .selectFrom("guardian_relationships")
        .select("id")
        .where("student_id", "=", id)
        .where("status", "=", "active")
        .executeTakeFirst(),
    );
    if (!hasGuardian)
      throw new AppError(
        422,
        "guardian_required",
        "Cần ít nhất một người giám hộ trước khi chuyển sang Đang học",
      );
    // FR-017: "Đang học" needs consent M1 (409 consent_required + audit consent.gate.denied).
    await assertProcessing(deps.db, ctx, id, "M1_EDUCATION_RECORD");
  }
  const version = await inStudentTx(deps, ctx, async (trx) => {
    const s = await lockStudent(trx, id);
    if (s.enrollment_status !== from) throw VersionConflictError();
    const open = await trx
      .selectFrom("enrollments")
      .select(["id", "branch_id", sql<string>`starts_on::text`.as("starts_on")])
      .where("student_id", "=", id)
      .where("ends_on", "is", null)
      .forUpdate()
      .executeTakeFirst();
    if (open && input.effectiveOn < open.starts_on)
      throw ValidationError([
        { path: "effectiveOn", message: "Ngày hiệu lực trước ngày bắt đầu đoạn theo học hiện tại" },
      ]);
    if (from === "intake" && input.status === "active" && open) {
      // Admission completes inside the same segment.
      await trx.updateTable("enrollments").set({ status: "active" }).where("id", "=", open.id).execute();
    } else {
      if (open) {
        const endReason =
          input.status === "paused" ? "paused" : input.status === "withdrawn" ? "withdrawn" : "reopened";
        await trx
          .updateTable("enrollments")
          .set({
            ends_on: sql`greatest(starts_on, ${input.effectiveOn}::date - 1)`,
            end_reason_code: endReason,
            end_reason_note: input.reasonNote ?? null,
          })
          .where("id", "=", open.id)
          .execute();
      }
      await trx
        .insertInto("enrollments")
        .values({
          id: newId(),
          organization_id: ctx.organizationId,
          student_id: id,
          branch_id: s.current_branch_id,
          status: input.status,
          starts_on: input.effectiveOn,
          created_by: ctx.userId,
        })
        .execute();
    }
    await recordAudit(
      trx,
      studentAudit(ctx, meta, {
        action: "student.status_changed",
        studentId: id,
        branchId: s.current_branch_id,
        before: { status: from, version: s.version },
        after: { status: input.status, version: s.version + 1 },
        reason: input.reasonCode,
      }),
    );
    await appendTimelineEvent(trx, ctx, {
      type: "student.enrollment.status_changed",
      studentId: id,
      occurredOn: input.effectiveOn,
      source: "SYSTEM",
      refType: "student",
      refId: id,
      params: { fromStatus: from, toStatus: input.status },
    });
    // Last write of the transaction: once withdrawn, administrative staff no longer hold S1 for the child (FR-007a,
    // migration 0034), so the audit/timeline writes above must come first.
    // FR-007: withdrawing ends assignments and revokes parent links in the database (trigger, migration 0021).
    await trx
      .updateTable("students")
      .set({ enrollment_status: input.status, version: sql`version + 1` })
      .where("id", "=", id)
      .execute();
    return s.version + 1;
  });
  // FR-007a: withdrawing can end the caller's own access (administrative staff) — the change is committed, so answer
  // 200 with the new status only, never the record.
  if (input.status === "withdrawn" && !(await getStudentLevels(deps.db, ctx, id)).has("S0"))
    return { id, enrollmentStatus: "withdrawn", version, accessEnded: true };
  return readAfterWrite(deps, ctx, id);
}

/** Answer of POST /students/{id}/status when the change itself removed the caller's access (FR-007a, T194). */
export interface StatusChangedWithoutAccess {
  id: string;
  enrollmentStatus: "withdrawn";
  version: number;
  accessEnded: true;
}

/** Response after a committed change, with the caller's CURRENT levels (a status change can remove some). */
async function readAfterWrite(deps: Deps, ctx: TenantContext, id: string): Promise<StudentDetailView> {
  const levels = await getStudentLevels(deps.db, ctx, id);
  if (!levels.has("S0")) throw NotFoundError();
  return inStudentTx(deps, ctx, (trx) => loadDetail(trx, ctx, id, levels));
}

export async function listEnrollments(deps: Deps, ctx: TenantContext, id: string) {
  assertCan(ctx, "student.read_admin");
  await assertStudentLevel(deps.db, ctx, id, "S1");
  return inStudentTx(deps, ctx, async (trx) => {
    const rows = await trx
      .selectFrom("enrollments as e")
      .innerJoin("branches as b", "b.id", "e.branch_id")
      .select([
        "e.id",
        "e.branch_id",
        "b.name as branch_name",
        "e.status",
        sql<string>`e.starts_on::text`.as("starts_on"),
        sql<string | null>`e.ends_on::text`.as("ends_on"),
        "e.end_reason_code",
      ])
      .where("e.student_id", "=", id)
      .orderBy("e.starts_on")
      .orderBy("e.created_at")
      .execute();
    return {
      items: rows.map((r) => ({
        id: r.id,
        branchId: r.branch_id,
        branchName: r.branch_name,
        status: r.status,
        startsOn: r.starts_on,
        ...(r.ends_on ? { endsOn: r.ends_on } : {}),
        ...(r.end_reason_code ? { endReasonCode: r.end_reason_code } : {}),
      })),
    };
  });
}
