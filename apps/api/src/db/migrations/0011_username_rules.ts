import { type Kysely, sql } from "kysely";

/** Usernames are system-generated, 6–32 characters, lower case (CHK005/CHK007, FR-011). */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_username_check;
    ALTER TABLE users ADD CONSTRAINT users_username_check
      CHECK (username IS NULL OR username ~ '^[a-z0-9._-]{6,32}$');
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_username_check;
    ALTER TABLE users ADD CONSTRAINT users_username_check
      CHECK (username IS NULL OR username ~ '^[a-z0-9._-]{4,32}$');
  `.execute(db);
}
