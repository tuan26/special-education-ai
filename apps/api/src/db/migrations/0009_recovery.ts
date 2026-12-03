import { type Kysely, sql } from "kysely";

/**
 * Account recovery (D-24, FR-013a–FR-013e). recovery_requests / recovery_verifications are "user" class tables:
 * verifiers reach them only through these functions, from their organization context.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    -- Number of organizations where the person has an active or invited membership (C2 eligibility, FR-013b).
    CREATE FUNCTION recovery_subject_org_count(p_user uuid) RETURNS integer
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
      AS $$ SELECT count(DISTINCT organization_id)::int FROM memberships WHERE user_id = p_user AND status <> 'deactivated' $$;

    -- Records an in-person verification and the one-time reset code (hash only) for a member of the CURRENT
    -- organization, verified by the CURRENT user. The trigger on recovery_verifications forbids self-verification.
    CREATE FUNCTION recovery_record(p_request uuid, p_subject uuid, p_scope text, p_code_hash bytea, p_expires timestamptz,
                                    p_verification uuid, p_doc text, p_note text) RETURNS void
      LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
      DECLARE v_org uuid := app_current_org(); v_verifier uuid := app_current_user();
      BEGIN
        IF v_org IS NULL OR v_verifier IS NULL THEN RAISE EXCEPTION 'context required'; END IF;
        IF NOT EXISTS (SELECT 1 FROM memberships WHERE organization_id = v_org AND user_id = p_subject) THEN
          RAISE EXCEPTION 'not a member';
        END IF;
        UPDATE recovery_requests SET status = 'expired' WHERE subject_user_id = p_subject AND status = 'verified';
        INSERT INTO recovery_requests (id, subject_user_id, organization_id, scope, status, reset_code_hash, expires_at)
          VALUES (p_request, p_subject, v_org, p_scope, 'verified', p_code_hash, p_expires);
        INSERT INTO recovery_verifications (id, request_id, verifier_user_id, method, id_document_type, note)
          VALUES (p_verification, p_request, v_verifier, 'in_person', p_doc, p_note);
      END $$;

    -- Public completion: the newest open request of the account identified by email or username.
    CREATE FUNCTION recovery_lookup(p_identifier text)
      RETURNS TABLE (id uuid, subject_user_id uuid, organization_id uuid, scope text, reset_code_hash bytea, expires_at timestamptz)
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
      AS $$ SELECT r.id, r.subject_user_id, r.organization_id, r.scope, r.reset_code_hash, r.expires_at
            FROM recovery_requests r JOIN users u ON u.id = r.subject_user_id
            WHERE (u.email = lower(p_identifier) OR u.username = lower(p_identifier)) AND r.status = 'verified'
            ORDER BY r.created_at DESC LIMIT 1 $$;

    CREATE FUNCTION recovery_mark_completed(p_request uuid) RETURNS boolean
      LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp
      AS $$ UPDATE recovery_requests SET status = 'completed', completed_at = now()
            WHERE id = p_request AND status = 'verified' AND subject_user_id = app_current_user()
            RETURNING true $$;

    REVOKE ALL ON FUNCTION recovery_subject_org_count(uuid), recovery_record(uuid, uuid, text, bytea, timestamptz, uuid, text, text),
      recovery_lookup(text), recovery_mark_completed(uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION recovery_subject_org_count(uuid), recovery_record(uuid, uuid, text, bytea, timestamptz, uuid, text, text),
      recovery_lookup(text), recovery_mark_completed(uuid) TO app_user;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION IF EXISTS recovery_mark_completed(uuid);
    DROP FUNCTION IF EXISTS recovery_lookup(text);
    DROP FUNCTION IF EXISTS recovery_record(uuid, uuid, text, bytea, timestamptz, uuid, text, text);
    DROP FUNCTION IF EXISTS recovery_subject_org_count(uuid);
  `.execute(db);
}
