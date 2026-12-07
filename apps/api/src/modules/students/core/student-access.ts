import { sql } from "kysely";
import type { TenantContext } from "../../authz/index.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { inStudentTx } from "./tx.ts";

type Deps = Pick<ServiceDeps, "db" | "clock">;

/**
 * GET /me/student-access?since= (T056, FR-073, R2-16): IDs only. `accessibleStudentIds` = children the caller reaches
 * now with the active role (per-child RLS: S0 for staff, P0 for parents); `revokedSince` = children of the caller's own
 * ended assignments / revoked parent links since `since` that are no longer reachable (migration 0029). The device
 * erases offline drafts of any child outside the first list or inside the second. Not audited (no child data).
 */
export async function getMyStudentAccess(
  deps: Deps,
  ctx: TenantContext,
  since?: string,
): Promise<{ accessibleStudentIds: string[]; revokedSince: string[] }> {
  return inStudentTx(deps, ctx, async (trx) => {
    const visible = await trx.selectFrom("students").select("id").orderBy("id").execute();
    const revoked = since
      ? (
          await sql<{
            student_id: string;
          }>`select student_id from students_my_access_revoked_since(${since}::timestamptz)`.execute(trx)
        ).rows.map((r) => r.student_id)
      : [];
    return { accessibleStudentIds: visible.map((s) => s.id), revokedSince: revoked.sort() };
  });
}
