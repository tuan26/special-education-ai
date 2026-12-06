import { sql, type Transaction } from "kysely";
import type { DB } from "../../../db/types.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { NotFoundError } from "../../../shared/errors.ts";
import { can, type TenantContext } from "../../authz/index.ts";
import { assertStudentLevel, getStudentLevels } from "../access/assert.ts";
import { recordStudentView } from "../access/view-marks.ts";
import { loadAssignees, type AssigneeRef } from "./read-model.ts";
import { healthNotesHidden, hiddenHealthNote } from "../records/profile-items.ts";
import { assertCan, inStudentTx, isoDate } from "./tx.ts";

/**
 * Teacher card (T063, FR-083, FQ-1). One screen of what a teacher needs to teach the child: safety notes, top 3
 * interests / strengths / motivators / helpful supports / applied approaches, support needs in effect, the domains of
 * the development profile that have information, the people in charge and the recommendations the lead specialist
 * shared (FR-033c). Never: S1 (except the teacher's primary-contact name through `students_teacher_contact`), S2F
 * (environment factors, family priorities — not even queried), S3M/S3 (results, codes, attachments).
 *
 * Access: S0 for the child (else 404 + audit, like any out-of-scope child). Profile content needs S2 AND the role-level
 * `profile.read`; every query runs under RLS in the caller's transaction, so the database enforces the same rule.
 * Items waiting for a consent review (FR-018c `needs_review`) or closed hidden are never shown on the card.
 */
type Deps = Pick<ServiceDeps, "db" | "clock">;

type CardKind =
  | "safety_note"
  | "interest"
  | "strength"
  | "motivator"
  | "support_need"
  | "helpful_support"
  | "applied_approach";
const CARD_KINDS: readonly CardKind[] = [
  "safety_note",
  "interest",
  "strength",
  "motivator",
  "support_need",
  "helpful_support",
  "applied_approach",
];
/** FR-083: "3 sở thích và 3 điểm mạnh nổi bật", "tối đa 3" helpful supports; same cap for motivators/approaches. */
export const CARD_TOP_N = 3;
/** Upper bound for unbounded sections (support needs, safety notes) so the card stays one bounded query. */
const CARD_MAX_ITEMS = 20;

export interface CardItem {
  id: string;
  kind: CardKind;
  content: string;
  category?: string;
  domainCode?: string;
  details?: Record<string, unknown>;
  sourceCode: string;
  status: "active" | "ended";
  recordedOn?: string;
  essentialSafety?: boolean;
}

export interface TeacherCardView {
  student: {
    id: string;
    studentCode: string;
    fullName: string;
    preferredName?: string;
    birthMonth: string;
    isSynthetic: boolean;
    branchName: string;
    status: string;
  };
  profileVisible: boolean;
  safetyState: "has_data" | "none_confirmed" | "no_data";
  safetyNotes: CardItem[];
  interests: CardItem[];
  strengths: CardItem[];
  motivators: CardItem[];
  helpfulSupports: CardItem[];
  appliedApproaches: CardItem[];
  supportNeeds: CardItem[];
  developmentDomains: {
    domainCode: string;
    dataState: "has_data" | "unknown" | "not_assessed";
    doesWell?: string;
    difficulties?: string;
    sourceCode?: string;
    recordedOn?: string;
  }[];
  counts: {
    interests: number;
    strengths: number;
    motivators: number;
    helpfulSupports: number;
    appliedApproaches: number;
  };
  assignees: AssigneeRef[];
  sharedRecommendations: { id: string; text: string; facilityName: string; examinedOn: string }[];
  primaryContactName?: string;
  hasRestrictedGuardian?: boolean;
}

export async function getTeacherCard(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
): Promise<TeacherCardView> {
  assertCan(ctx, "student.read_minimal");
  await assertStudentLevel(deps.db, ctx, studentId, "S0");
  const levels = await getStudentLevels(deps.db, ctx, studentId);
  const profileVisible = levels.has("S2") && can(ctx, "profile.read").allowed;
  const recommendationsVisible = levels.has("S2") && can(ctx, "shared_recommendation.read").allowed;

  return inStudentTx(deps, ctx, async (trx) => {
    const s = await trx
      .selectFrom("students as s")
      .innerJoin("branches as b", "b.id", "s.current_branch_id")
      .select([
        "s.id",
        "s.student_code",
        "s.full_name",
        "s.preferred_name",
        sql<string>`s.birth_month::text`.as("birth_month"),
        "s.is_synthetic",
        "s.enrollment_status",
        "b.name as branch_name",
      ])
      .where("s.id", "=", studentId)
      .executeTakeFirst();
    if (!s) throw NotFoundError();

    const card: TeacherCardView = {
      student: {
        id: s.id,
        studentCode: s.student_code,
        fullName: s.full_name,
        ...(s.preferred_name ? { preferredName: s.preferred_name } : {}),
        birthMonth: s.birth_month,
        isSynthetic: s.is_synthetic,
        branchName: s.branch_name,
        status: s.enrollment_status,
      },
      profileVisible,
      safetyState: "no_data",
      safetyNotes: [],
      interests: [],
      strengths: [],
      motivators: [],
      helpfulSupports: [],
      appliedApproaches: [],
      supportNeeds: [],
      developmentDomains: [],
      counts: { interests: 0, strengths: 0, motivators: 0, helpfulSupports: 0, appliedApproaches: 0 },
      assignees: (await loadAssignees(trx, [studentId])).get(studentId) ?? [],
      sharedRecommendations: [],
    };

    if (profileVisible) {
      // FR-018c group 2 (Lane C helper): health safety notes hidden after an M2 withdrawal, same rule as everywhere.
      await loadProfile(trx, studentId, card, await healthNotesHidden(trx, ctx, studentId, levels));
      await recordStudentView(trx, ctx, { studentId, section: "teacher_card", now: deps.clock.now() });
    }
    if (recommendationsVisible) {
      const recs = await trx
        .selectFrom("shared_recommendations")
        .select(["id", "text", "facility_name", "examined_on"])
        .where("student_id", "=", studentId)
        .where("revoked_at", "is", null)
        .orderBy("examined_on", "desc")
        .orderBy("id", "desc")
        .limit(CARD_TOP_N)
        .execute();
      card.sharedRecommendations = recs.map((r) => ({
        id: r.id,
        text: r.text,
        facilityName: r.facility_name,
        examinedOn: isoDate(r.examined_on)!,
      }));
    }

    if (ctx.activeRole === "teacher" && levels.has("S2")) {
      const c = (
        await sql<{ primary_contact_name: string | null; has_restricted_guardian: boolean }>`
          select * from students_teacher_contact(${studentId}::uuid)`.execute(trx)
      ).rows[0];
      if (c?.primary_contact_name) card.primaryContactName = c.primary_contact_name;
      if (c) card.hasRestrictedGuardian = c.has_restricted_guardian;
    } else if (levels.has("S1")) {
      const rels = await trx
        .selectFrom("guardian_relationships as r")
        .innerJoin("guardians as g", "g.id", "r.guardian_id")
        .select(["g.full_name", "r.status", "r.is_primary_contact"])
        .where("r.student_id", "=", studentId)
        .where("r.status", "in", ["active", "restricted"])
        .execute();
      const primary = rels.find((r) => r.is_primary_contact && r.status === "active");
      if (primary) card.primaryContactName = primary.full_name;
      card.hasRestrictedGuardian = rels.some((r) => r.status === "restricted");
    }
    return card;
  });
}

async function loadProfile(
  trx: Transaction<DB>,
  studentId: string,
  card: TeacherCardView,
  hideHealth: boolean,
): Promise<void> {
  const rows = await trx
    .selectFrom("student_profile_items")
    .select([
      "id",
      "kind",
      "content",
      "category",
      "domain_code",
      "details",
      "source_code",
      "status",
      "recorded_on",
      "essential_safety",
      "consent_review_status",
    ])
    .where("student_id", "=", studentId)
    .where("kind", "in", CARD_KINDS)
    .where("status", "=", "active")
    // Never S2F on the card, even for people who may read it elsewhere (FR-025a): card kinds are S2 by construction,
    // and the sensitivity column is checked again here.
    .where("sensitivity", "=", "S2")
    .where("consent_review_status", "not in", ["needs_review", "closed_hidden"])
    .orderBy("essential_safety", "desc")
    .orderBy(sql`(details->>'level' = 'very_much')`, sql`desc nulls last`)
    .orderBy("recorded_on", "desc")
    .orderBy("id", "desc")
    .execute();

  const by = new Map<CardKind, CardItem[]>();
  for (const r of rows) {
    if (hiddenHealthNote(r, hideHealth)) continue;
    const details = (r.details ?? {}) as Record<string, unknown>;
    const item: CardItem = {
      id: r.id,
      kind: r.kind as CardKind,
      content: r.content,
      ...(r.category ? { category: r.category } : {}),
      ...(r.domain_code ? { domainCode: r.domain_code } : {}),
      ...(Object.keys(details).length ? { details } : {}),
      sourceCode: r.source_code,
      status: r.status as CardItem["status"],
      ...(r.recorded_on ? { recordedOn: isoDate(r.recorded_on)! } : {}),
      ...(r.essential_safety ? { essentialSafety: true } : {}),
    };
    const list = by.get(item.kind) ?? [];
    list.push(item);
    by.set(item.kind, list);
  }
  const all = (k: CardKind) => by.get(k) ?? [];
  const top = (k: CardKind) => all(k).slice(0, CARD_TOP_N);
  card.safetyNotes = all("safety_note").slice(0, CARD_MAX_ITEMS);
  card.supportNeeds = all("support_need").slice(0, CARD_MAX_ITEMS);
  card.interests = top("interest");
  card.strengths = top("strength");
  card.motivators = top("motivator");
  card.helpfulSupports = top("helpful_support");
  card.appliedApproaches = top("applied_approach");
  card.counts = {
    interests: all("interest").length,
    strengths: all("strength").length,
    motivators: all("motivator").length,
    helpfulSupports: all("helpful_support").length,
    appliedApproaches: all("applied_approach").length,
  };

  if (card.safetyNotes.length) card.safetyState = "has_data";
  else {
    const st = await trx
      .selectFrom("student_profile_section_states")
      .select("state")
      .where("student_id", "=", studentId)
      .where("section_code", "=", "safety_notes")
      .executeTakeFirst();
    card.safetyState = st?.state === "none_confirmed" ? "none_confirmed" : "no_data";
  }

  const domains = await trx
    .selectFrom("development_profile_domains as d")
    .innerJoin("development_domains as dd", "dd.code", "d.domain_code")
    .select([
      "d.domain_code",
      "d.data_state",
      "d.does_well",
      "d.difficulties",
      "d.source_code",
      "d.recorded_on",
    ])
    .where("d.student_id", "=", studentId)
    .where("d.data_state", "<>", "no_data")
    .orderBy("dd.sort_order")
    .execute();
  card.developmentDomains = domains.map((d) => ({
    domainCode: d.domain_code,
    dataState: d.data_state as "has_data" | "unknown" | "not_assessed",
    ...(d.does_well ? { doesWell: d.does_well } : {}),
    ...(d.difficulties ? { difficulties: d.difficulties } : {}),
    ...(d.source_code ? { sourceCode: d.source_code } : {}),
    ...(d.recorded_on ? { recordedOn: isoDate(d.recorded_on)! } : {}),
  }));
}
