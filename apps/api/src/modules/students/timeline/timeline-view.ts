import type { TenantContext } from "../../authz/index.ts";
import { inStudentTx } from "../core/tx.ts";
import type { Deps } from "../records/tx.ts";
import { queryTimeline, type TimelineFilter } from "./timeline.ts";

/**
 * `GET /students/{id}/timeline` view (T140, FR-045 → FR-049): `queryTimeline` (levels in the service + RLS; hidden
 * events are neither shown nor counted) + actor names + the milestone sentence (S2 free text typed by a teacher or
 * specialist, read under RLS from the profile item — the only text a timeline item may show; never S3).
 */
export async function getTimelinePage(deps: Deps, ctx: TenantContext, studentId: string, f: TimelineFilter) {
  const page = await queryTimeline(deps, ctx, studentId, f);
  if (page.items.length === 0) return { items: [], nextCursor: page.nextCursor };
  return inStudentTx(deps, ctx, async (trx) => {
    const actors = await trx
      .selectFrom("timeline_events as e")
      .innerJoin("users as u", "u.id", "e.actor_user_id")
      .select(["e.id", "u.display_name"])
      .where(
        "e.id",
        "in",
        page.items.map((i) => i.id),
      )
      .execute();
    const actorOf = new Map(actors.map((a) => [a.id, a.display_name]));
    const milestoneIds = page.items
      .filter((i) => i.type.startsWith("student.milestone.") && i.refType === "profile_item" && i.refId)
      .map((i) => i.refId!);
    const texts = milestoneIds.length
      ? await trx
          .selectFrom("student_profile_items")
          .select(["id", "content"])
          .where("id", "in", milestoneIds)
          .where("kind", "=", "milestone")
          .where("consent_review_status", "=", "none")
          .execute()
      : [];
    const textOf = new Map(texts.map((t) => [t.id, t.content]));
    return {
      items: page.items.map((i) => {
        const actorName = actorOf.get(i.id);
        const milestoneText = i.refId ? textOf.get(i.refId) : undefined;
        return {
          ...i,
          recordedAt: new Date(i.recordedAt).toISOString(),
          ...(actorName ? { actorName } : {}),
          ...(milestoneText ? { milestoneText } : {}),
        };
      }),
      nextCursor: page.nextCursor,
    };
  });
}
