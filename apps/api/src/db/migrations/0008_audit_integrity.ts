import { type Kysely, sql } from "kysely";

/**
 * Daily audit-chain verification (T083, FR-028a(b), R-29). The worker (app_job) may list organizations that have
 * audit events and record a daily anchor (last seq + hash) — nothing else.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE FUNCTION audit_chain_orgs() RETURNS TABLE (organization_id uuid)
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
      AS $$ SELECT DISTINCT organization_id FROM audit_events $$;

    CREATE FUNCTION audit_record_anchor(p_org uuid, p_date date) RETURNS void
      LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
      AS $$ INSERT INTO audit_anchors (organization_id, anchor_date, last_seq, last_row_hash)
            SELECT p_org, p_date, seq, row_hash FROM audit_events
            WHERE coalesce(organization_id, '00000000-0000-0000-0000-000000000000'::uuid)
                = coalesce(p_org, '00000000-0000-0000-0000-000000000000'::uuid)
            ORDER BY seq DESC LIMIT 1
            ON CONFLICT (organization_id, anchor_date) DO NOTHING $$;

    -- An anchor older than the current chain must still match: a rewritten past fails here even if the attacker
    -- recomputed every later hash (they cannot rewrite anchors without owner rights).
    CREATE FUNCTION audit_anchor_mismatch(p_org uuid) RETURNS bigint
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
      AS $$ SELECT min(a.last_seq) FROM audit_anchors a
            LEFT JOIN audit_events e
              ON coalesce(e.organization_id, '00000000-0000-0000-0000-000000000000'::uuid)
               = coalesce(a.organization_id, '00000000-0000-0000-0000-000000000000'::uuid)
             AND e.seq = a.last_seq
            WHERE coalesce(a.organization_id, '00000000-0000-0000-0000-000000000000'::uuid)
                = coalesce(p_org, '00000000-0000-0000-0000-000000000000'::uuid)
              AND (e.row_hash IS NULL OR e.row_hash <> a.last_row_hash) $$;

    REVOKE ALL ON FUNCTION audit_chain_orgs(), audit_record_anchor(uuid, date), audit_anchor_mismatch(uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION audit_chain_orgs(), audit_record_anchor(uuid, date), audit_anchor_mismatch(uuid) TO app_job;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION IF EXISTS audit_anchor_mismatch(uuid);
    DROP FUNCTION IF EXISTS audit_record_anchor(uuid, date);
    DROP FUNCTION IF EXISTS audit_chain_orgs();
  `.execute(db);
}
