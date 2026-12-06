import { type Kysely, sql } from "kysely";

/**
 * Feature 002 US4 (Lane C, T091/T094) — integrity of the link between an external assessment and its documents
 * (FR-031, FR-050, FR-053). The writer of a new assessment may hold only S3M (owner / branch manager / consulting
 * specialist before opening with a reason, data-model §3.2), so it cannot read S3 document rows back to check them.
 * This BEFORE INSERT trigger checks, with definer rights and without returning anything, that the linked document
 * belongs to the SAME child and organization, is a health document type (S3: external_assessment / other_medical) and
 * is not soft-deleted. Nothing else is readable or writable through it. New migration (0014–0023 are not edited).
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE FUNCTION ea_documents_link_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM student_documents d
                     WHERE d.id = NEW.document_id AND d.student_id = NEW.student_id
                       AND d.organization_id = NEW.organization_id AND d.sensitivity = 'S3' AND d.deleted_at IS NULL) THEN
        RAISE EXCEPTION 'document not linkable' USING ERRCODE = 'P0027';
      END IF;
      RETURN NEW;
    END $$;
    REVOKE ALL ON FUNCTION ea_documents_link_guard() FROM PUBLIC;
    CREATE TRIGGER ea_documents_link_guard BEFORE INSERT ON external_assessment_documents
      FOR EACH ROW EXECUTE FUNCTION ea_documents_link_guard();
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP TRIGGER IF EXISTS ea_documents_link_guard ON external_assessment_documents;
    DROP FUNCTION IF EXISTS ea_documents_link_guard();
  `.execute(db);
}
