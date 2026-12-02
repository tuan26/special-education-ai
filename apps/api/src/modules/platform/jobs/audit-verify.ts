import { sql } from "kysely";
import { z } from "zod";
import { newId } from "../../../shared/ids.ts";
import { registerJob } from "./jobs.ts";

/**
 * Daily verification of every organization's audit hash chain + daily anchor (T083, FR-028a(b), R-29).
 * A break is written to ops_error_events (fingerprint "audit_chain_broken"), which the error-alert job
 * e-mails to the founder. LIMIT: whoever controls the database owner role or the server can rewrite rows
 * AND recompute hashes; anchors and backups narrow this window but do not make the log impossible to alter.
 */
export function registerAuditJobs(deps: { now: () => Date }) {
  registerJob({
    name: "audit.verify_chain",
    tenantScoped: false,
    systemActors: ["scheduler"],
    payload: z.object({}),
    async handler(ctx) {
      const orgs = (
        await sql<{ organization_id: string | null }>`select organization_id from audit_chain_orgs()`.execute(
          ctx.trx,
        )
      ).rows;
      const today = deps.now().toISOString().slice(0, 10);
      for (const { organization_id } of orgs) {
        const broken = (
          await sql<{
            seq: string | null;
          }>`select audit_verify_chain(${organization_id}::uuid) as seq`.execute(ctx.trx)
        ).rows[0]?.seq;
        const anchor = (
          await sql<{
            seq: string | null;
          }>`select audit_anchor_mismatch(${organization_id}::uuid) as seq`.execute(ctx.trx)
        ).rows[0]?.seq;
        if (broken !== null || anchor !== null) {
          await ctx.trx
            .insertInto("ops_error_events")
            .values({
              id: newId(),
              source: "worker",
              fingerprint: "audit_chain_broken",
              message_redacted: `audit chain broken: org=${organization_id ?? "platform"} seq=${broken ?? anchor}`,
            })
            .execute();
          continue;
        }
        await sql`select audit_record_anchor(${organization_id}::uuid, ${today}::date)`.execute(ctx.trx);
      }
    },
  });
}
