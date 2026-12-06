import {
  type CreateProfileItemRequest,
  ProfileItemDetails,
  type ProfileItemKind,
  type ProfileItemView,
} from "@sea/contracts";
import { type Selectable, sql, type Transaction } from "kysely";
import type { DB, StudentProfileItemsTable } from "../../../db/types.ts";
import { NotFoundError, ValidationError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import { can, type TenantContext } from "../../authz/index.ts";
import { assertProcessing } from "../../consent/index.ts";
import type { AccessLevel } from "../access/levels.ts";
import { assertStudentLevel, getStudentLevels } from "../access/assert.ts";
import { recordStudentView } from "../access/view-marks.ts";
import {
  assertCan,
  inStudentTx,
  InvalidTransitionError,
  isoDate,
  todayOf,
  VersionConflictError,
} from "../core/tx.ts";
import { appendTimelineEvent } from "../timeline/timeline.ts";
import { isLeadSpecialist } from "./external-assessments.ts";
import { auditStudent, writeRevision } from "./revisions.ts";
import { type Deps, type Meta, iso } from "./tx.ts";

/**
 * Structured profile items + section states (T105, FR-039 → FR-040b, FR-043, FR-044, FR-047, FR-018c, FR-025a).
 * - Teachers (`profile.add_quick_items`) add only interest / strength / motivator / helpful support / milestone, with
 *   the source "Giáo viên quan sát" (N3); they may correct or end the quick items THEY created (FR-047 "sửa mốc giữ
 *   lịch sử"). Assigned specialists (`profile.edit_items`) manage every kind; family priorities only by the lead
 *   specialist (FR-044). Managers read; they set the "share with teachers" flag and "essential for safety".
 * - Consent: M1 for every write; M2 as well for a safety note with health content (FR-040).
 * - Every save writes a revision (snapshot, item sensitivity S2/S2-GĐ) and a timeline event in the same transaction;
 *   no hard delete ("không còn đúng" = end the item, FR-041).
 * - Visibility: RLS gives the levels (teachers never see S2-GĐ, not even a heading). Items under consent review
 *   (`needs_review`, `closed_hidden`) are shown only to the people who decide the review; an essential safety note
 *   whose basis was confirmed is shown minimally (content only + "Cần rà soát", no details) — FR-018c.
 */
type ItemRow = Selectable<StudentProfileItemsTable> & { creator_name?: string | null };

export const QUICK_KINDS: readonly ProfileItemKind[] = [
  "interest",
  "strength",
  "motivator",
  "helpful_support",
  "milestone",
];
export const SECTION_OF: Partial<Record<ProfileItemKind, string>> = {
  strength: "strengths",
  interest: "interests",
  motivator: "motivators",
  support_need: "support_needs",
  safety_note: "safety_notes",
  helpful_support: "helpful_supports",
  applied_approach: "applied_approaches",
  environment_factor: "environment_factors",
  family_priority: "family_priorities",
};
const SECTIONS = Object.values(SECTION_OF) as string[];
const FAMILY_SECTIONS = ["environment_factors", "family_priorities"];
const CATEGORIES: Partial<Record<ProfileItemKind, readonly string[]>> = {
  interest: ["object", "activity", "character_topic", "sensory", "other"],
  support_need: [
    "communication",
    "sensory",
    "behavior",
    "motor",
    "learning",
    "daily_living",
    "safety_health",
  ],
  motivator: ["preferred_item_activity", "praise_interaction", "choice", "advance_notice_visual", "other"],
  environment_factor: ["family_context", "home_routine", "home_language", "triggers"],
  applied_approach: ["center", "elsewhere", "home"],
};
const FAMILY_CATEGORIES = ["family_context", "home_routine"];

export const itemSensitivity = (kind: string, category: string | null, shared: boolean): "S2" | "S2F" =>
  (kind === "environment_factor" && !!category && FAMILY_CATEGORIES.includes(category)) ||
  (kind === "family_priority" && !shared)
    ? "S2F"
    : "S2";

const isManager = (ctx: TenantContext) => ctx.activeRole === "owner" || ctx.activeRole === "branch_manager";
const hasHealth = (details: unknown) =>
  !!details &&
  typeof details === "object" &&
  (details as { hasHealthContent?: unknown }).hasHealthContent === true;

function parseDetails(
  kind: ProfileItemKind,
  details: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const schema = (
    ProfileItemDetails as Record<string, { safeParse: (v: unknown) => { success: boolean; data?: unknown } }>
  )[kind];
  if (!details || Object.keys(details).length === 0) return {};
  if (!schema)
    throw ValidationError([{ path: "details", message: "Loại mục này không có chi tiết bổ sung" }]);
  const parsed = schema.safeParse(details);
  if (!parsed.success) throw ValidationError([{ path: "details", message: "Chi tiết không hợp lệ" }]);
  return parsed.data as Record<string, unknown>;
}

function checkFields(
  kind: ProfileItemKind,
  f: { content?: string | undefined; category?: string | null | undefined },
) {
  if (kind === "milestone" && f.content && f.content.length > 200)
    throw ValidationError([{ path: "content", message: "Mốc phát triển tối đa 200 ký tự (1 câu)" }]);
  if (f.category != null && !(CATEGORIES[kind] ?? []).includes(f.category))
    throw ValidationError([{ path: "category", message: "Nhóm không hợp lệ" }]);
}

/** Levels for reading the profile: effective S2, or only the FR-018c exception with base S2 (else audited 404). */
async function readLevels(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
): Promise<ReadonlySet<AccessLevel>> {
  if (!can(ctx, "profile.read").allowed) throw NotFoundError();
  const levels = await getStudentLevels(deps.db, ctx, studentId);
  if (levels.has("S2")) return levels;
  const base = await getStudentLevels(deps.db, ctx, studentId, { applyConsent: false });
  if (base.has("S2")) return levels;
  await assertStudentLevel(deps.db, ctx, studentId, "S2");
  return levels;
}

export function toItemView(r: ItemRow, ctx: TenantContext): ProfileItemView | null {
  const review = r.consent_review_status as NonNullable<ProfileItemView["reviewStatus"]>;
  const decider = can(ctx, "consent_review.decide").allowed || r.consent_review_owner_id === ctx.userId;
  if ((review === "needs_review" || review === "closed_hidden") && !decider) return null;
  // FR-018c: once the basis is confirmed, people other than the deciders see the minimum only (the note itself,
  // never the health details), always with "Cần rà soát".
  const minimal = review === "basis_confirmed" && !decider;
  const base = {
    id: r.id,
    kind: r.kind as ProfileItemKind,
    content: r.content,
    sourceCode: r.source_code as ProfileItemView["sourceCode"],
    status: r.status as "active" | "ended",
    recordedOn: isoDate(r.recorded_on)!,
    updatedAt: iso(r.updated_at)!,
    version: r.version,
    ...(r.essential_safety ? { essentialSafety: true } : {}),
    ...(review !== "none" ? { needsReview: review !== "closed_hidden", reviewStatus: review } : {}),
  };
  if (minimal) return base;
  const details = (typeof r.details === "string" ? JSON.parse(r.details) : r.details) as Record<
    string,
    unknown
  >;
  return {
    ...base,
    ...(r.category ? { category: r.category } : {}),
    ...(r.domain_code ? { domainCode: r.domain_code as NonNullable<ProfileItemView["domainCode"]> } : {}),
    ...(details && Object.keys(details).length ? { details } : {}),
    ...(r.occurred_on ? { occurredOn: isoDate(r.occurred_on)! } : {}),
    ...(r.kind === "family_priority" ? { sharedWithTeachers: r.shared_with_teachers } : {}),
    ...(r.sensitivity === "S2F" ? { familySensitive: true } : {}),
    ...(r.creator_name ? { createdByName: r.creator_name } : {}),
  };
}

export async function loadItems(
  trx: Transaction<DB>,
  studentId: string,
  q: { kind?: string | undefined; status?: "active" | "ended" | "all" | undefined } = {},
) {
  let sel = trx
    .selectFrom("student_profile_items as i")
    .leftJoin("users as u", "u.id", "i.created_by")
    .selectAll("i")
    .select("u.display_name as creator_name")
    .where("i.student_id", "=", studentId)
    .orderBy("i.essential_safety", "desc")
    .orderBy("i.recorded_on", "desc")
    .orderBy("i.created_at", "desc");
  if (q.kind) sel = sel.where("i.kind", "=", q.kind);
  if ((q.status ?? "active") !== "all") sel = sel.where("i.status", "=", q.status ?? "active");
  return (await sel.execute()) as ItemRow[];
}

/**
 * FR-018c group 2: after an M2 withdrawal (or conflict) a safety note with health content that is not a confirmed
 * essential-safety note is hidden from everyone except the owner and the follow-up handler (who keep S3M).
 */
export async function healthNotesHidden(
  trx: Transaction<DB>,
  ctx: TenantContext,
  studentId: string,
  levels: ReadonlySet<AccessLevel>,
): Promise<boolean> {
  if (ctx.activeRole === "owner" || levels.has("S3M")) return false;
  const r = await sql<{
    s: string;
  }>`select consent_purpose_state(${studentId}, 'M2_HEALTH_RECORD') as s`.execute(trx);
  return ["withdrawn", "conflict"].includes(r.rows[0]?.s ?? "");
}

/** FR-018c group 2 predicate shared by every reader (profile items, overview, teacher card, data contracts). */
export function hiddenHealthNote(
  r: { kind: string; details: unknown; essential_safety: boolean; consent_review_status: string },
  hideHealth: boolean,
): boolean {
  return (
    hideHealth &&
    r.kind === "safety_note" &&
    hasHealth(r.details) &&
    !(r.essential_safety && r.consent_review_status === "basis_confirmed")
  );
}

/** Items the caller may see, as views (RLS + consent review + FR-018c group 2), newest first. */
export async function visibleItemViews(
  trx: Transaction<DB>,
  ctx: TenantContext,
  studentId: string,
  levels: ReadonlySet<AccessLevel>,
  q: { kind?: string | undefined; status?: "active" | "ended" | "all" | undefined } = {},
): Promise<ProfileItemView[]> {
  const hideHealth = await healthNotesHidden(trx, ctx, studentId, levels);
  return (await loadItems(trx, studentId, q))
    .filter((r) => !hiddenHealthNote(r, hideHealth))
    .map((r) => toItemView(r, ctx))
    .filter((v): v is ProfileItemView => v !== null);
}

async function loadSections(
  trx: Transaction<DB>,
  studentId: string,
  rows: ProfileItemView[],
  levels: ReadonlySet<AccessLevel>,
) {
  const stored = await trx
    .selectFrom("student_profile_section_states")
    .select(["section_code", "state"])
    .where("student_id", "=", studentId)
    .execute();
  const by = new Map(stored.map((s) => [s.section_code, s.state]));
  const active = new Set(rows.filter((r) => r.status === "active").map((r) => SECTION_OF[r.kind]));
  return SECTIONS.filter((s) => s !== "family_priorities" || levels.has("S2F")).map((sectionCode) => {
    const saved = by.get(sectionCode);
    const state = active.has(sectionCode) ? "has_data" : saved && saved !== "has_data" ? saved : "no_data";
    return { sectionCode, state } as { sectionCode: never; state: never };
  });
}

export async function listProfileItems(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
  q: { kind?: ProfileItemKind | undefined; status?: "active" | "ended" | "all" | undefined },
) {
  const levels = await readLevels(deps, ctx, studentId);
  return inStudentTx(deps, ctx, async (trx) => {
    const items = await visibleItemViews(trx, ctx, studentId, levels, q);
    const all = q.kind || q.status ? await visibleItemViews(trx, ctx, studentId, levels) : items;
    await recordStudentView(trx, ctx, { studentId, section: "profile_items", now: deps.clock.now() });
    const lead = ctx.activeRole === "specialist" && (await isLeadSpecialist(trx, ctx, studentId));
    const s2 = levels.has("S2");
    return {
      items,
      sections: s2 ? await loadSections(trx, studentId, all, levels) : [],
      permissions: {
        quickAdd: s2 && can(ctx, "profile.add_quick_items").allowed,
        editItems: s2 && can(ctx, "profile.edit_items").allowed,
        shareFamilyPriority:
          s2 && can(ctx, "profile.share_family_priority").allowed && (isManager(ctx) || lead),
        markEssentialSafety:
          s2 && can(ctx, "profile.mark_essential_safety").allowed && (isManager(ctx) || lead),
        decideConsentReview: s2 && can(ctx, "consent_review.decide").allowed,
      },
    };
  });
}

/** Who may write this kind: specialists every kind (family priority: lead only); teachers the quick kinds. */
async function assertWriter(
  trx: Transaction<DB>,
  ctx: TenantContext,
  studentId: string,
  kind: ProfileItemKind,
) {
  if (ctx.activeRole === "specialist" && can(ctx, "profile.edit_items").allowed) {
    if (kind === "family_priority" && !(await isLeadSpecialist(trx, ctx, studentId))) throw NotFoundError();
    return "specialist" as const;
  }
  if (
    ctx.activeRole === "teacher" &&
    can(ctx, "profile.add_quick_items").allowed &&
    QUICK_KINDS.includes(kind)
  )
    return "teacher" as const;
  throw NotFoundError();
}

async function gate(deps: Deps, ctx: TenantContext, studentId: string, kind: string, details: unknown) {
  await assertProcessing(deps.db, ctx, studentId, "M1_EDUCATION_RECORD");
  if (kind === "safety_note" && hasHealth(details))
    await assertProcessing(deps.db, ctx, studentId, "M2_HEALTH_RECORD");
}

function snapshotOf(r: {
  kind: string;
  content: string;
  category: string | null;
  domain_code: string | null;
  details: unknown;
  source_code: string;
  status: string;
  occurred_on: unknown;
  recorded_on: unknown;
  shared_with_teachers: boolean;
  essential_safety: boolean;
}) {
  return {
    kind: r.kind,
    content: r.content,
    category: r.category,
    domainCode: r.domain_code,
    details: typeof r.details === "string" ? JSON.parse(r.details) : r.details,
    sourceCode: r.source_code,
    status: r.status,
    occurredOn: isoDate(r.occurred_on as string | null) ?? null,
    recordedOn: isoDate(r.recorded_on as string | null) ?? null,
    sharedWithTeachers: r.shared_with_teachers,
    essentialSafety: r.essential_safety,
  };
}

async function afterSave(
  trx: Transaction<DB>,
  ctx: TenantContext,
  meta: Meta,
  r: ItemRow,
  action: string,
  timeline: "created" | "updated" | "ended",
) {
  const sensitivity = itemSensitivity(r.kind, r.category, r.shared_with_teachers);
  await writeRevision(trx, ctx, {
    studentId: r.student_id,
    targetType: "profile_item",
    targetId: r.id,
    revisionNo: r.version,
    sensitivity,
    sourceCode: r.source_code,
    snapshot: snapshotOf(r),
  });
  await auditStudent(trx, ctx, meta, action, r.student_id, {
    itemId: r.id,
    itemKind: r.kind,
    version: r.version,
    ...(r.domain_code ? { domain: r.domain_code } : {}),
  });
  const occurredOn = isoDate(r.kind === "milestone" ? (r.occurred_on ?? r.recorded_on) : r.recorded_on)!;
  const base = {
    studentId: r.student_id,
    occurredOn,
    source: r.source_code,
    refType: "profile_item",
    refId: r.id,
  };
  if (r.kind === "milestone")
    await appendTimelineEvent(trx, ctx, {
      ...base,
      type: timeline === "created" ? "student.milestone.recorded" : "student.milestone.revised",
      ...(r.domain_code ? { domainCode: r.domain_code, params: { domainCode: r.domain_code } } : {}),
    });
  else if (sensitivity === "S2F")
    await appendTimelineEvent(trx, ctx, {
      ...base,
      type: "student.profile.family_updated",
      params: { itemKind: r.kind },
    });
  else
    await appendTimelineEvent(trx, ctx, {
      ...base,
      type: "student.profile.updated",
      ...(r.domain_code ? { domainCode: r.domain_code } : {}),
      params: { itemKind: r.kind, ...(r.domain_code ? { domainCode: r.domain_code } : {}) },
    });
}

async function fetchItem(trx: Transaction<DB>, id: string): Promise<ItemRow> {
  const r = await trx
    .selectFrom("student_profile_items as i")
    .leftJoin("users as u", "u.id", "i.created_by")
    .selectAll("i")
    .select("u.display_name as creator_name")
    .where("i.id", "=", id)
    .executeTakeFirst();
  if (!r) throw NotFoundError();
  return r as ItemRow;
}

export async function createProfileItem(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
  input: CreateProfileItemRequest,
  meta: Meta,
): Promise<ProfileItemView> {
  if (!can(ctx, "profile.add_quick_items").allowed && !can(ctx, "profile.edit_items").allowed)
    throw NotFoundError();
  await assertStudentLevel(deps.db, ctx, studentId, "S2");
  const kind = input.kind;
  const details = parseDetails(kind, input.details);
  checkFields(kind, input);
  const today = todayOf(deps.clock.now());
  for (const [path, d] of [
    ["recordedOn", input.recordedOn],
    ["occurredOn", input.occurredOn],
  ] as const)
    if (d && d > today) throw ValidationError([{ path, message: "Ngày không được sau hôm nay" }]);
  if (input.sharedWithTeachers !== undefined && kind !== "family_priority")
    throw ValidationError([
      { path: "sharedWithTeachers", message: "Chỉ áp dụng cho mong muốn của gia đình" },
    ]);
  await gate(deps, ctx, studentId, kind, details);
  return inStudentTx(deps, ctx, async (trx) => {
    const writer = await assertWriter(trx, ctx, studentId, kind);
    let source = input.sourceCode;
    if (writer === "teacher") {
      if (source && source !== "N3_TEACHER_OBSERVATION")
        throw ValidationError([
          { path: "sourceCode", message: "Giáo viên ghi nhận với nguồn Giáo viên quan sát" },
        ]);
      source = "N3_TEACHER_OBSERVATION";
    }
    if (!source) throw ValidationError([{ path: "sourceCode", message: "Chọn nguồn thông tin" }]);
    if (input.sharedWithTeachers && !(await isLeadSpecialist(trx, ctx, studentId))) throw NotFoundError();
    const id = newId();
    await trx
      .insertInto("student_profile_items")
      .values({
        id,
        organization_id: ctx.organizationId,
        student_id: studentId,
        kind,
        content: input.content,
        category: input.category ?? null,
        domain_code: input.domainCode ?? null,
        details: JSON.stringify(details),
        shared_with_teachers: input.sharedWithTeachers ?? false,
        source_code: source,
        occurred_on: kind === "milestone" ? (input.occurredOn ?? today) : (input.occurredOn ?? null),
        recorded_on: input.recordedOn ?? today,
        created_by: ctx.userId,
        updated_by: ctx.userId,
      })
      .execute();
    const row = await fetchItem(trx, id);
    await afterSave(trx, ctx, meta, row, "student.profile.item_added", "created");
    return toItemView(row, ctx)!;
  });
}

/** Loads the item under RLS and checks the caller may edit it (teacher: own quick items only). */
async function editable(deps: Deps, ctx: TenantContext, id: string) {
  const studentId = await inStudentTx(deps, ctx, async (trx) => (await fetchItem(trx, id)).student_id).catch(
    () => {
      throw NotFoundError();
    },
  );
  if (!can(ctx, "profile.add_quick_items").allowed && !can(ctx, "profile.edit_items").allowed)
    throw NotFoundError();
  await assertStudentLevel(deps.db, ctx, studentId, "S2");
  return studentId;
}

async function saveUpdate(
  trx: Transaction<DB>,
  ctx: TenantContext,
  id: string,
  version: number,
  set: Record<string, unknown>,
): Promise<ItemRow> {
  const res = await trx
    .updateTable("student_profile_items")
    .set({ ...set, updated_by: ctx.userId, version: version + 1 } as never)
    .where("id", "=", id)
    .where("version", "=", version)
    .executeTakeFirst();
  if (Number(res.numUpdatedRows) !== 1) throw VersionConflictError();
  return fetchItem(trx, id);
}

export async function updateProfileItem(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  input: {
    content?: string | undefined;
    category?: string | null | undefined;
    domainCode?: string | null | undefined;
    details?: Record<string, unknown> | undefined;
    sourceCode?: string | undefined;
    occurredOn?: string | undefined;
    version: number;
  },
  meta: Meta,
): Promise<ProfileItemView> {
  const studentId = await editable(deps, ctx, id);
  const cur = await inStudentTx(deps, ctx, (trx) => fetchItem(trx, id));
  const kind = cur.kind as ProfileItemKind;
  const details = input.details !== undefined ? parseDetails(kind, input.details) : undefined;
  checkFields(kind, input);
  if (input.occurredOn && input.occurredOn > todayOf(deps.clock.now()))
    throw ValidationError([{ path: "occurredOn", message: "Ngày không được sau hôm nay" }]);
  await gate(deps, ctx, studentId, kind, details ?? cur.details);
  return inStudentTx(deps, ctx, async (trx) => {
    const row = await fetchItem(trx, id);
    const writer = await assertWriter(trx, ctx, studentId, kind);
    if (writer === "teacher" && row.created_by !== ctx.userId) throw NotFoundError();
    if (row.status !== "active" || row.consent_review_status !== "none") throw InvalidTransitionError();
    if (writer === "teacher" && input.sourceCode && input.sourceCode !== "N3_TEACHER_OBSERVATION")
      throw ValidationError([
        { path: "sourceCode", message: "Giáo viên ghi nhận với nguồn Giáo viên quan sát" },
      ]);
    const set: Record<string, unknown> = {};
    if (input.content !== undefined) set.content = input.content;
    if (input.category !== undefined) set.category = input.category;
    if (input.domainCode !== undefined) set.domain_code = input.domainCode;
    if (details !== undefined) set.details = JSON.stringify(details);
    if (input.sourceCode !== undefined) set.source_code = input.sourceCode;
    if (input.occurredOn !== undefined) set.occurred_on = input.occurredOn;
    const saved = await saveUpdate(trx, ctx, id, input.version, set);
    await afterSave(trx, ctx, meta, saved, "student.profile.item_updated", "updated");
    return toItemView(saved, ctx)!;
  });
}

export async function endProfileItem(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  version: number,
  meta: Meta,
) {
  const studentId = await editable(deps, ctx, id);
  await assertProcessing(deps.db, ctx, studentId, "M1_EDUCATION_RECORD");
  return inStudentTx(deps, ctx, async (trx) => {
    const row = await fetchItem(trx, id);
    const writer = await assertWriter(trx, ctx, studentId, row.kind as ProfileItemKind);
    if (writer === "teacher" && row.created_by !== ctx.userId) throw NotFoundError();
    if (row.status !== "active") throw InvalidTransitionError();
    const saved = await saveUpdate(trx, ctx, id, version, { status: "ended" });
    await afterSave(trx, ctx, meta, saved, "student.profile.item_ended", "ended");
    return toItemView(saved, ctx)!;
  });
}

/** Managers (owner, branch manager) or the lead specialist: share a family priority with teachers (FR-039). */
export async function shareFamilyPriority(
  deps: Deps,
  ctx: TenantContext,
  id: string,
  input: { shared: boolean; version: number },
  meta: Meta,
) {
  assertCan(ctx, "profile.share_family_priority");
  const studentId = await editableByManagerOrLead(deps, ctx, id);
  await assertProcessing(deps.db, ctx, studentId, "M1_EDUCATION_RECORD");
  return inStudentTx(deps, ctx, async (trx) => {
    const row = await fetchItem(trx, id);
    if (!isManager(ctx) && !(await isLeadSpecialist(trx, ctx, studentId))) throw NotFoundError();
    if (row.kind !== "family_priority")
      throw InvalidTransitionError("Chỉ áp dụng cho mong muốn của gia đình");
    if (row.status !== "active") throw InvalidTransitionError();
    const saved = await saveUpdate(trx, ctx, id, input.version, { shared_with_teachers: input.shared });
    await writeRevision(trx, ctx, {
      studentId,
      targetType: "profile_item",
      targetId: id,
      revisionNo: saved.version,
      sensitivity: "S2F",
      sourceCode: saved.source_code,
      snapshot: snapshotOf(saved),
    });
    await auditStudent(trx, ctx, meta, "student.profile.family_priority_shared", studentId, {
      itemId: id,
      itemKind: saved.kind,
      shared: input.shared,
      version: saved.version,
    });
    await appendTimelineEvent(trx, ctx, {
      type: "student.profile.family_updated",
      studentId,
      occurredOn: todayOf(deps.clock.now()),
      source: saved.source_code,
      refType: "profile_item",
      refId: id,
      params: { itemKind: saved.kind },
    });
    return toItemView(saved, ctx)!;
  });
}

export async function editableByManagerOrLead(deps: Deps, ctx: TenantContext, id: string): Promise<string> {
  const studentId = await inStudentTx(deps, ctx, async (trx) => (await fetchItem(trx, id)).student_id).catch(
    () => {
      throw NotFoundError();
    },
  );
  await assertStudentLevel(deps.db, ctx, studentId, "S2");
  return studentId;
}

export async function setSectionState(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
  sectionCode: string,
  state: "has_data" | "unknown" | "not_assessed" | "no_data" | "none_confirmed",
  meta: Meta,
) {
  assertCan(ctx, "profile.edit_items");
  await assertStudentLevel(deps.db, ctx, studentId, "S2");
  if (!SECTIONS.includes(sectionCode)) throw NotFoundError();
  if (state === "has_data")
    throw ValidationError([{ path: "state", message: '"Có dữ liệu" được xác định từ các mục đang áp dụng' }]);
  if (state === "none_confirmed" && sectionCode !== "safety_notes")
    throw ValidationError([{ path: "state", message: '"Không có lưu ý" chỉ dùng cho lưu ý an toàn' }]);
  await assertProcessing(deps.db, ctx, studentId, "M1_EDUCATION_RECORD");
  return inStudentTx(deps, ctx, async (trx) => {
    if (sectionCode === "family_priorities" && !(await isLeadSpecialist(trx, ctx, studentId)))
      throw NotFoundError();
    const kind = (Object.entries(SECTION_OF).find(([, s]) => s === sectionCode)?.[0] ??
      "") as ProfileItemKind;
    const active = await trx
      .selectFrom("student_profile_items")
      .select("id")
      .where("student_id", "=", studentId)
      .where("kind", "=", kind)
      .where("status", "=", "active")
      .executeTakeFirst();
    if (active) throw InvalidTransitionError("Nhóm đang có mục hiệu lực; hãy kết thúc các mục trước");
    await trx
      .insertInto("student_profile_section_states")
      .values({
        student_id: studentId,
        section_code: sectionCode,
        organization_id: ctx.organizationId,
        state,
        confirmed_by: ctx.userId,
      })
      .onConflict((oc) =>
        oc
          .columns(["student_id", "section_code"])
          .doUpdateSet({ state, confirmed_by: ctx.userId, updated_at: deps.clock.now() }),
      )
      .execute();
    await auditStudent(trx, ctx, meta, "student.profile.section_state_set", studentId, {
      section: sectionCode,
      status: state,
    });
    return { sectionCode, state };
  });
}

export const isFamilySection = (s: string) => FAMILY_SECTIONS.includes(s);
