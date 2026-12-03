import type { OrgRole } from "@sea/contracts";
import { type Kysely, type Transaction, sql } from "kysely";
import type { DB } from "./types.ts";

export interface DbContext {
  organizationId: string | null;
  userId: string | null;
  /**
   * Role the user is acting in (002 R2-03). Optional and additive: 001 callers omit it, which leaves
   * `app.active_role` empty → `app_current_role()` is NULL → per-child RLS (`app_student_levels`) grants nothing.
   */
  activeRole?: OrgRole | null;
}

/**
 * Runs `fn` in a transaction whose RLS context is set with transaction-local settings (T026, R-08).
 * Values are bound parameters (no string interpolation). The context disappears at commit/rollback,
 * so pooled connections never leak a previous tenant's context.
 */
export async function withDbContext<T>(
  db: Kysely<DB>,
  context: DbContext,
  fn: (trx: Transaction<DB>) => Promise<T>,
  opts: { serializable?: boolean } = {},
): Promise<T> {
  const tx = opts.serializable ? db.transaction().setIsolationLevel("serializable") : db.transaction();
  return tx.execute(async (trx) => {
    await sql`select set_config('app.org_id', ${context.organizationId ?? ""}, true),
                     set_config('app.user_id', ${context.userId ?? ""}, true),
                     set_config('app.active_role', ${context.activeRole ?? ""}, true)`.execute(trx);
    return fn(trx);
  });
}

/** Narrows a job/definer transaction to one user (identity jobs run without a request user). */
export async function setUserContext(trx: Transaction<DB>, userId: string): Promise<void> {
  await sql`select set_config('app.user_id', ${userId}, true)`.execute(trx);
}
