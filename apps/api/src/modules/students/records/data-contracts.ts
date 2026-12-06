import type { Transaction } from "kysely";
import type { DB } from "../../../db/types.ts";
import { NotFoundError } from "../../../shared/errors.ts";
import { can, type TenantContext } from "../../authz/index.ts";
import { checkProcessing, type ConsentDenyReason } from "../../consent/index.ts";
import { assertStudentLevel, getStudentLevels } from "../access/assert.ts";
import type { AccessLevel } from "../access/levels.ts";
import { inStudentTx, isoDate } from "../core/tx.ts";
import { loadDomains } from "./development-profile.ts";
import { loadPriorAssessments } from "./prior-assessments.ts";
import { healthNotesHidden, loadItems } from "./profile-items.ts";
import type { Deps } from "./tx.ts";

/**
 * Data contracts for later features (T109, contracts/internal-interfaces.md §2, FR-017a, FR-037, FR-086).
 * All run as the caller (tenant context + RLS + level checks); none adds a permission.
 * - getPlanningProfile (004): S2 (+S2-GĐ when allowed), shared recommendations, prior educational assessments; external
 *   records only VERIFIED and only for S3 holders (never an unverified record as official data, FR-037).
 * - getAiMinimalView (006/010): only when the consent gate M5 allows; pseudonym label + age in months + S2 items
 *   (no name, birth date, S1, S2-GĐ or S3). Pseudonymised ≠ anonymous.
 * - getPseudonymLabel, getStudentChip (S0).
 */
const ageMonthsOf = (birthMonth: Date | string, now: Date) => {
  const b = new Date(birthMonth);
  return Math.max(
    0,
    (now.getUTCFullYear() - b.getUTCFullYear()) * 12 + (now.getUTCMonth() - b.getUTCMonth()),
  );
};
const initialsOf = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const pick = parts.length > 1 ? [parts[parts.length - 2]!, parts[parts.length - 1]!] : parts;
  return pick.map((p) => p[0]!.toLocaleUpperCase("vi")).join("");
};

async function activeItems(
  trx: Transaction<DB>,
  ctx: TenantContext,
  studentId: string,
  levels: ReadonlySet<AccessLevel>,
  onlyS2: boolean,
) {
  const hideHealth = await healthNotesHidden(trx, ctx, studentId, levels);
  const rows = await loadItems(trx, studentId, { status: "active" });
  const health = (d: unknown) => (d as { hasHealthContent?: boolean } | null)?.hasHealthContent === true;
  return rows.filter(
    (r) =>
      r.consent_review_status === "none" &&
      (!onlyS2 || r.sensitivity === "S2") &&
      !(hideHealth && r.kind === "safety_note" && health(r.details)),
  );
}

export interface PlanningProfile {
  domains: {
    code: string;
    dataState: string;
    description?: string;
    doesWell?: string;
    difficulties?: string;
    source: string | null;
    recordedOn: string | null;
  }[];
  items: {
    id: string;
    kind: string;
    content: string;
    category?: string;
    domainCode?: string;
    source: string;
    recordedOn: string;
    status: string;
  }[];
  sharedRecommendations: { text: string; facilityName: string; examinedOn: string }[];
  verifiedAssessmentSummaries?: {
    recordType: string;
    facilityName: string;
    examinedOn: string;
    recommendations: string;
  }[];
  priorEducationalAssessments: {
    assessor: string;
    assessedOn: string;
    toolName?: string;
    summary: string;
    source: "N2_EDUCATIONAL_ASSESSMENT";
  }[];
}

export async function getPlanningProfile(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
): Promise<PlanningProfile> {
  if (!can(ctx, "profile.read").allowed) throw NotFoundError();
  await assertStudentLevel(deps.db, ctx, studentId, "S2");
  const levels = await getStudentLevels(deps.db, ctx, studentId);
  return inStudentTx(deps, ctx, async (trx) => {
    const domains = (await loadDomains(trx, studentId))
      .filter((d) => d.version > 0)
      .map((d) => ({
        code: d.domainCode,
        dataState: d.dataState,
        ...(d.currentDescription ? { description: d.currentDescription } : {}),
        ...(d.doesWell ? { doesWell: d.doesWell } : {}),
        ...(d.difficulties ? { difficulties: d.difficulties } : {}),
        source: d.sourceCode ?? null,
        recordedOn: d.recordedOn ?? null,
      }));
    const items = (await activeItems(trx, ctx, studentId, levels, false)).map((r) => ({
      id: r.id,
      kind: r.kind,
      content: r.content,
      ...(r.category ? { category: r.category } : {}),
      ...(r.domain_code ? { domainCode: r.domain_code } : {}),
      source: r.source_code,
      recordedOn: isoDate(r.recorded_on)!,
      status: r.status,
    }));
    const shared = await trx
      .selectFrom("shared_recommendations")
      .select(["text", "facility_name", "examined_on"])
      .where("student_id", "=", studentId)
      .where("revoked_at", "is", null)
      .orderBy("examined_on", "desc")
      .execute();
    const prior = (await loadPriorAssessments(trx, studentId))
      .filter((p) => !p.correctedById)
      .map((p) => ({
        assessor: p.assessor,
        assessedOn: p.assessedOn,
        ...(p.toolName ? { toolName: p.toolName } : {}),
        summary: p.summary,
        source: p.sourceCode,
      }));
    const out: PlanningProfile = {
      domains,
      items,
      sharedRecommendations: shared.map((s) => ({
        text: s.text,
        facilityName: s.facility_name,
        examinedOn: isoDate(s.examined_on)!,
      })),
      priorEducationalAssessments: prior,
    };
    if (!levels.has("S3")) return out;
    const verified = await trx
      .selectFrom("external_assessments as a")
      .innerJoin("external_assessment_contents as c", "c.assessment_id", "a.id")
      .select(["a.record_type", "a.facility_name", "a.examined_on", "c.recommendations_original"])
      .where("a.student_id", "=", studentId)
      .where("a.verification_status", "=", "verified")
      .where("a.superseded_by_id", "is", null)
      .where(({ not, exists, selectFrom }) =>
        not(
          exists(
            selectFrom("external_assessments as x")
              .select("x.id")
              .whereRef("x.corrects_id", "=", "a.id")
              .where("x.verification_status", "=", "verified"),
          ),
        ),
      )
      .orderBy("a.examined_on", "desc")
      .execute();
    return {
      ...out,
      verifiedAssessmentSummaries: verified.map((v) => ({
        recordType: v.record_type,
        facilityName: v.facility_name,
        examinedOn: isoDate(v.examined_on)!,
        recommendations: v.recommendations_original ?? "",
      })),
    };
  });
}

export async function getPseudonymLabel(deps: Deps, ctx: TenantContext, studentId: string): Promise<string> {
  await assertStudentLevel(deps.db, ctx, studentId, "S0");
  return inStudentTx(deps, ctx, async (trx) => {
    const s = await trx
      .selectFrom("students")
      .select("pseudonym_label")
      .where("id", "=", studentId)
      .executeTakeFirst();
    if (!s) throw NotFoundError();
    return s.pseudonym_label;
  });
}

export async function getAiMinimalView(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
): Promise<
  | { allowed: false; reason: ConsentDenyReason }
  | {
      allowed: true;
      pseudonymLabel: string;
      ageMonths: number;
      items: { kind: string; content: string; domainCode?: string; source: string; recordedOn: string }[];
    }
> {
  await assertStudentLevel(deps.db, ctx, studentId, "S2");
  const levels = await getStudentLevels(deps.db, ctx, studentId);
  const gate = await checkProcessing(deps.db, ctx, studentId, "M5_AI_PROCESSING");
  if (!gate.allowed) return { allowed: false, reason: gate.reason };
  return inStudentTx(deps, ctx, async (trx) => {
    const s = await trx
      .selectFrom("students")
      .select(["pseudonym_label", "birth_month"])
      .where("id", "=", studentId)
      .executeTakeFirst();
    if (!s) throw NotFoundError();
    const items = (await activeItems(trx, ctx, studentId, levels, true)).map((r) => ({
      kind: r.kind,
      content: r.content,
      ...(r.domain_code ? { domainCode: r.domain_code } : {}),
      source: r.source_code,
      recordedOn: isoDate(r.recorded_on)!,
    }));
    return {
      allowed: true as const,
      pseudonymLabel: s.pseudonym_label,
      ageMonths: ageMonthsOf(s.birth_month, deps.clock.now()),
      items,
    };
  });
}

export async function getStudentChip(deps: Deps, ctx: TenantContext, studentId: string) {
  await assertStudentLevel(deps.db, ctx, studentId, "S0");
  return inStudentTx(deps, ctx, async (trx) => {
    const s = await trx
      .selectFrom("students")
      .select(["id", "full_name", "preferred_name", "birth_month", "is_synthetic"])
      .where("id", "=", studentId)
      .executeTakeFirst();
    if (!s) throw NotFoundError();
    const displayName = s.preferred_name || s.full_name;
    return {
      studentId: s.id,
      displayName,
      initials: initialsOf(s.full_name),
      ageMonths: ageMonthsOf(s.birth_month, deps.clock.now()),
      isSynthetic: s.is_synthetic,
    };
  });
}
