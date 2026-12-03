import { type Kysely, sql } from "kysely";

/**
 * Records which device consumed a refresh token (security review M2): a parallel refresh is a harmless race
 * only when both requests come from the session's device; anything else is token reuse.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE refresh_tokens ADD COLUMN used_device_hash bytea`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE refresh_tokens DROP COLUMN IF EXISTS used_device_hash`.execute(db);
}
