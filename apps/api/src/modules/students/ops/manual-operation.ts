import { createHash } from "node:crypto";
import { type Kysely, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import { newId } from "../../../shared/ids.ts";

/**
 * Manual operations of runbooks R3 (permanent erasure, FR-064) and R6 (split of a wrongly merged profile, FR-006),
 * T198 / FR-074. Runs, in ONE transaction on an owner-role connection (app_migrator + SET ROLE app_owner):
 *   ops_manual_begin (maintenance window, child locked) → the reviewed SQL script → ops_manual_record (audit) → COMMIT.
 * The audit event `ops.manual_erasure` / `ops.manual_split` holds identifiers only: scope (table → ids), reason code,
 * approval ticket, approver user id, operator, SHA-256 of the script — never names or content. A failing script, an
 * invalid audit input or `dryRun` rolls everything back (no change, no audit).
 */
export type ManualOperationKind = "erasure" | "split";

export const MANUAL_OPERATION_REASONS: Record<ManualOperationKind, readonly string[]> = {
  erasure: ["guardian_request", "retention_expired", "created_by_mistake", "legal_obligation"],
  split: ["mistaken_merge"],
};

export interface ManualOperationInput {
  kind: ManualOperationKind;
  organizationId: string;
  /** Erasure: the child whose data is erased. Split: the merged (source) profile being restored. */
  studentId: string;
  /** Split only: the kept profile the records are moved back from. */
  keptStudentId?: string | null;
  /** Affected records: allow-listed table → ids (checked again in the database). */
  scope: Record<string, string[]>;
  reason: string;
  approvalRef: string;
  approverUserId: string;
  operator: string;
  /** Reviewed SQL script (no transaction control: the tool owns the transaction). */
  script: string;
  dryRun?: boolean;
}

export interface ManualOperationResult {
  auditId: string | null;
  scriptSha256: string;
  dryRun: boolean;
}

export class ManualOperationError extends Error {}

/** A statement (start of script or after ";") that controls the transaction. */
const TX_CONTROL =
  /(^|;)\s*(commit|rollback|abort|begin|end|savepoint|release|start\s+transaction|prepare\s+transaction)\b/i;

/** Rejects scripts that would end the tool's transaction (the audit must commit with the change, never apart). */
export function assertScriptAllowed(script: string): void {
  // Line comments and $$ … $$ bodies (DO blocks have their own BEGIN … END) are ignored.
  const code = script.replace(/--[^\n]*/g, "");
  if (!code.trim()) throw new ManualOperationError("script is empty");
  const outsideBodies = code.replace(/\$\$[\s\S]*?\$\$/g, "$$$$");
  if (TX_CONTROL.test(outsideBodies))
    throw new ManualOperationError("script must not contain transaction control (COMMIT, ROLLBACK, BEGIN…)");
}

class DryRun extends Error {}

export async function runManualOperation(
  ownerDb: Kysely<DB>,
  input: ManualOperationInput,
): Promise<ManualOperationResult> {
  assertScriptAllowed(input.script);
  if (!MANUAL_OPERATION_REASONS[input.kind]?.includes(input.reason))
    throw new ManualOperationError(
      `reason must be one of: ${MANUAL_OPERATION_REASONS[input.kind]?.join(", ") ?? ""}`,
    );
  const scriptSha256 = createHash("sha256").update(input.script, "utf8").digest("hex");
  let auditId: string | null = null;
  try {
    await ownerDb.transaction().execute(async (trx) => {
      const begin = await sql<{ branch: string | null }>`
        select ops_manual_begin(${input.kind}, ${input.organizationId}::uuid, ${input.studentId}::uuid) as branch`.execute(
        trx,
      );
      await sql.raw(input.script).execute(trx);
      const rec = await sql<{ id: string }>`
        select ops_manual_record(${input.kind}, ${input.organizationId}::uuid, ${input.studentId}::uuid,
          ${begin.rows[0]?.branch ?? null}::uuid, ${JSON.stringify(input.scope)}::jsonb, ${input.reason},
          ${input.approvalRef}, ${input.approverUserId}::uuid, ${input.operator}, ${scriptSha256},
          ${input.keptStudentId ?? null}::uuid, ${newId()}::uuid) as id`.execute(trx);
      auditId = rec.rows[0]!.id;
      if (input.dryRun) throw new DryRun();
    });
  } catch (e) {
    if (!(e instanceof DryRun)) throw e;
    return { auditId: null, scriptSha256, dryRun: true };
  }
  return { auditId, scriptSha256, dryRun: false };
}
