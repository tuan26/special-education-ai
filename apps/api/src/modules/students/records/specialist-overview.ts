import type { ProfileItemView, SpecialistOverview } from "@sea/contracts";
import { sql } from "kysely";
import { NotFoundError } from "../../../shared/errors.ts";
import { can, type TenantContext } from "../../authz/index.ts";
import { assertStudentLevel, getStudentLevels } from "../access/assert.ts";
import { recordStudentView } from "../access/view-marks.ts";
import { type CompletenessGroup, completenessExpr, completenessOf } from "../core/read-model.ts";
import { inStudentTx, isoDate } from "../core/tx.ts";
import { loadDomains } from "./development-profile.ts";
import { listVerifiedForPlanning } from "./external-assessments.ts";
import { loadPriorAssessments } from "./prior-assessments.ts";
import { visibleItemViews } from "./profile-items.ts";
import { listSharedRecommendations } from "./shared-recommendations.ts";
import { type Deps, iso } from "./tx.ts";

/**
 * Specialist overview on one screen (T181, FR-083b): the planning profile (same data as `getPlanningProfile`) +
 * S3 METADATA of verified records only (never content) + family priorities + applied approaches + completeness +
 * recent updates. No new permission: `profile.read` for the assigned specialist, the branch manager and the owner;
 * teachers, admin staff and parents get 404. `recentUpdates[].summary` is a fixed sentence from the event type, never
 * record content.
 */
const SUMMARY: Record<string, string> = {
  "student.profile.updated": "Cập nhật hồ sơ phát triển",
  "student.profile.family_updated": "Cập nhật thông tin gia đình",
  "student.milestone.recorded": "Ghi mốc phát triển",
  "student.milestone.revised": "Sửa mốc phát triển",
  "student.assessment.added": "Thêm hồ sơ khám",
  "student.assessment.verified": "Xác minh hồ sơ khám",
  "student.assessment.corrected": "Đính chính hồ sơ khám",
  "student.assessment.superseded": "Thay thế hồ sơ khám",
  "student.document.added": "Thêm tài liệu",
  "student.work.added": "Thêm sản phẩm của trẻ",
  "student.health_document.added": "Thêm tài liệu y tế",
};
const TARGETS = [
  "development_domain",
  "profile_item",
  "prior_assessment",
  "external_assessment",
  "student_document",
];

export async function getSpecialistOverview(
  deps: Deps,
  ctx: TenantContext,
  studentId: string,
): Promise<SpecialistOverview> {
  const roleOk =
    ctx.activeRole === "owner" || ctx.activeRole === "branch_manager" || ctx.activeRole === "specialist";
  if (!roleOk || !can(ctx, "profile.read").allowed) throw NotFoundError();
  await assertStudentLevel(deps.db, ctx, studentId, "S2");
  const levels = await getStudentLevels(deps.db, ctx, studentId);
  const shared = (await listSharedRecommendations(deps, ctx, studentId)).items;
  return inStudentTx(deps, ctx, async (trx) => {
    const s = await trx
      .selectFrom("students as s")
      .innerJoin("branches as b", "b.id", "s.current_branch_id")
      .select([
        "s.id",
        "s.full_name",
        "s.preferred_name",
        "s.birth_month",
        "s.enrollment_status",
        "s.is_synthetic",
        "b.name",
      ])
      .where("s.id", "=", studentId)
      .executeTakeFirst();
    if (!s) throw NotFoundError();
    const items = await visibleItemViews(trx, ctx, studentId, levels);
    const of = (kind: ProfileItemView["kind"]) => items.filter((i) => i.kind === kind);
    const c = completenessExpr(sql.val(studentId));
    const values = (await trx
      .selectNoFrom(Object.entries(c).map(([k, e]) => e.as(k)))
      .executeTakeFirst()) as Partial<Record<CompletenessGroup, boolean>>;
    const events = await trx
      .selectFrom("timeline_events as e")
      .leftJoin("users as u", "u.id", "e.actor_user_id")
      .select(["e.id", "e.event_type", "e.recorded_at", "e.ref_type", "e.source_code", "u.display_name"])
      .where("e.student_id", "=", studentId)
      .where(
        "e.sensitivity",
        "in",
        [...levels].filter((l) => ["S0", "S1", "S2", "S2F", "S3M"].includes(l)),
      )
      .where("e.event_type", "in", Object.keys(SUMMARY))
      .orderBy("e.recorded_at", "desc")
      .limit(10)
      .execute();
    const overview: SpecialistOverview = {
      student: {
        id: s.id,
        fullName: s.full_name,
        ...(s.preferred_name ? { preferredName: s.preferred_name } : {}),
        birthMonth: isoDate(s.birth_month)!,
        status: s.enrollment_status,
        branchName: s.name,
        isSynthetic: s.is_synthetic,
      },
      safetyNotes: of("safety_note"),
      strengths: of("strength"),
      interests: of("interest"),
      motivators: of("motivator"),
      supportNeeds: of("support_need"),
      helpfulSupports: of("helpful_support"),
      appliedApproaches: of("applied_approach"),
      environmentFactors: of("environment_factor"),
      ...(levels.has("S2F") ? { familyPriorities: of("family_priority") } : {}),
      domains: await loadDomains(trx, studentId),
      sharedRecommendations: shared,
      priorAssessments: await loadPriorAssessments(trx, studentId),
      completeness: completenessOf(values, levels),
      recentUpdates: events.map((e) => ({
        id: e.id,
        at: iso(e.recorded_at)!,
        ...(e.display_name ? { actorName: e.display_name } : {}),
        // Code of the object kind (the screen renders its label); never record content.
        target: TARGETS.includes(e.ref_type ?? "") ? e.ref_type! : "profile_item",
        summary: SUMMARY[e.event_type] ?? "Cập nhật hồ sơ",
        sourceCode: e.source_code as NonNullable<SpecialistOverview["recentUpdates"][number]["sourceCode"]>,
      })),
    };
    if (levels.has("S3M")) {
      overview.externalSummary = await listVerifiedForPlanning(trx, studentId);
      const pending = await trx
        .selectFrom("external_assessments")
        .select((eb) => eb.fn.countAll<string>().as("n"))
        .where("student_id", "=", studentId)
        .where("verification_status", "=", "unverified")
        .where("superseded_by_id", "is", null)
        .executeTakeFirstOrThrow();
      overview.unverifiedExternalCount = Number(pending.n);
    }
    await recordStudentView(trx, ctx, { studentId, section: "specialist_overview", now: deps.clock.now() });
    return overview;
  });
}
