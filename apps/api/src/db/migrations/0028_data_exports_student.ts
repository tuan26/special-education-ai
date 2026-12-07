import { type Kysely, sql } from "kysely";

/**
 * Feature 002 US11 (T155, FR-066; founder rule "kiểm quyền lúc tạo và lúc tải") — the export row of a single-child
 * bundle names that child, so the download can be re-checked against THAT child (current level of the requester,
 * scope of the active role, consent). Additive and nullable: 001 exports and list exports keep NULL.
 * `student_levels` = the levels the bundle was built with (e.g. S1, S2, S3M); the requester must still hold all of
 * them at download. A deleted child (FR-064 hard delete) sets the reference to NULL, and a bundle exporter that needs
 * a child refuses a NULL reference (fail closed). New migration: earlier ones are never edited.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    ALTER TABLE data_exports
      ADD COLUMN student_id uuid REFERENCES students (id) ON DELETE SET NULL,
      ADD COLUMN student_levels text[] CHECK (student_levels <@ ARRAY['S0', 'S1', 'S2', 'S2F', 'S3M', 'S3']::text[]);
    CREATE INDEX data_exports_student ON data_exports (student_id) WHERE student_id IS NOT NULL;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP INDEX IF EXISTS data_exports_student;
    ALTER TABLE data_exports DROP COLUMN IF EXISTS student_levels, DROP COLUMN IF EXISTS student_id;
  `.execute(db);
}
