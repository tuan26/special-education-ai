import { sql } from "kysely";
import type { ServiceDeps } from "../../../shared/deps.ts";
import type { TenantContext } from "../../authz/index.ts";
import { inStudentTx } from "../core/tx.ts";

/**
 * "Lịch sử thay đổi" of one guardian relationship (T197, FR-011a). Source: audit_events about the child (target =
 * student) whose before/after carries this `relationshipId` (students/audit.ts, links.ts, links-relationship.ts,
 * verification.ts). Only the change TYPE, the actor's display name and the time are returned — never a value, note,
 * reason or snapshot. The caller is checked first with `assertRelationshipReachable(…, "guardian.manage")`.
 */
type Deps = Pick<ServiceDeps, "db">;

export type RelationshipChange =
  | "created"
  | "updated"
  | "verified"
  | "unverified"
  | "restricted"
  | "ended"
  | "account_link";

const CHANGE_OF: Record<string, RelationshipChange> = {
  "guardian.relationship.created": "created",
  "guardian.relationship.updated": "updated",
  "guardian.relationship.verified": "verified",
  "guardian.relationship.unverified": "unverified",
  "guardian.relationship.restricted": "restricted",
  "guardian.relationship.ended": "ended",
};
const changeOf = (action: string): RelationshipChange | null =>
  CHANGE_OF[action] ?? (action.startsWith("guardian.link.") ? "account_link" : null);

const HISTORY_LIMIT = 100;

export async function getRelationshipHistory(
  deps: Deps,
  ctx: TenantContext,
  rid: string,
): Promise<{
  items: { id: string; occurredAt: string; change: RelationshipChange; actorName: string | null }[];
}> {
  return inStudentTx(deps, ctx, async (trx) => {
    const rel = await trx
      .selectFrom("guardian_relationships")
      .select(["student_id"])
      .where("id", "=", rid)
      .executeTakeFirst();
    if (!rel) return { items: [] };
    const rows = await trx
      .selectFrom("audit_events as e")
      .leftJoin("users as u", "u.id", "e.actor_user_id")
      .select(["e.id", "e.created_at", "e.action", "u.display_name as actor_name"])
      .where("e.organization_id", "=", ctx.organizationId)
      .where("e.target_type", "=", "student")
      .where("e.target_id", "=", rel.student_id)
      .where("e.outcome", "=", "success")
      .where((eb) =>
        eb.or([
          eb("e.action", "like", "guardian.relationship.%"),
          eb("e.action", "like", "guardian.link.%"),
        ]),
      )
      .where(
        sql<boolean>`(e.after ->> 'relationshipId' = ${rid} or e.before ->> 'relationshipId' = ${rid})`,
      )
      .orderBy("e.seq", "desc")
      .limit(HISTORY_LIMIT)
      .execute();
    return {
      items: rows.flatMap((r) => {
        const change = changeOf(r.action);
        return change
          ? [
              {
                id: r.id,
                occurredAt: new Date(r.created_at).toISOString(),
                change,
                actorName: r.actor_name ?? null,
              },
            ]
          : [];
      }),
    };
  });
}
