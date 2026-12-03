import { type Kysely, type Transaction, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import { newId } from "../../../shared/ids.ts";
import { withDbContext } from "../../../db/context.ts";
import { redactSnapshot } from "../domain/redaction.ts";

export interface AuditEventInput {
  organizationId: string | null;
  branchId?: string | null;
  actorType: "user" | "system" | "platform_admin";
  actorUserId?: string | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  outcome: "success" | "denied" | "failure";
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  reason?: string | null;
  ipAddress?: string | null;
  userAgentSummary?: string | null;
  requestId?: string | null;
}

async function append(executor: Transaction<DB> | Kysely<DB>, e: AuditEventInput): Promise<void> {
  const before = redactSnapshot(e.targetType ?? null, e.before);
  const after = redactSnapshot(e.targetType ?? null, e.after);
  await sql`select audit_append(${newId()}::uuid, ${e.organizationId}::uuid, ${e.branchId ?? null}::uuid, ${e.actorType},
    ${e.actorUserId ?? null}::uuid, ${e.action}, ${e.targetType ?? null}, ${e.targetId ?? null}::uuid, ${e.outcome},
    ${before ? JSON.stringify(before) : null}::jsonb, ${after ? JSON.stringify(after) : null}::jsonb, ${e.reason ?? null},
    ${e.ipAddress ?? null}::inet, ${e.userAgentSummary ?? null}, ${e.requestId ?? null})`.execute(executor);
}

/** Records an event inside the caller's transaction (commits or rolls back with the action). */
export async function recordAudit(trx: Transaction<DB>, e: AuditEventInput): Promise<void> {
  await append(trx, e);
}

/** Records an event in its own transaction: used for denied/failed actions whose main transaction rolls back. */
export async function recordAuditDetached(db: Kysely<DB>, e: AuditEventInput): Promise<void> {
  await withDbContext(db, { organizationId: e.organizationId, userId: e.actorUserId ?? null }, (trx) =>
    append(trx, e),
  );
}
