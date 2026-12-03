import { type Kysely, sql } from "kysely";

/**
 * Append-only audit log with a per-organization hash chain (data-model.md §2.14, research R-29, FR-026–FR-028a).
 * Rows are written only through audit_append() (SECURITY DEFINER). UPDATE/DELETE are blocked by trigger.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE audit_events (
      id uuid PRIMARY KEY,
      organization_id uuid REFERENCES organizations (id),
      branch_id uuid,
      actor_type text NOT NULL CHECK (actor_type IN ('user', 'system', 'platform_admin')),
      actor_user_id uuid,
      action text NOT NULL CHECK (action ~ '^[a-z][a-z0-9_.]{2,80}$'),
      target_type text,
      target_id uuid,
      outcome text NOT NULL CHECK (outcome IN ('success', 'denied', 'failure')),
      before jsonb,
      after jsonb,
      reason text,
      ip_address inet,
      user_agent_summary text,
      request_id text,
      seq bigint NOT NULL,
      prev_hash bytea,
      row_hash bytea NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX audit_events_chain ON audit_events (coalesce(organization_id, '00000000-0000-0000-0000-000000000000'::uuid), seq);
    CREATE INDEX audit_events_org_time ON audit_events (organization_id, created_at DESC);
    CREATE INDEX audit_events_org_action ON audit_events (organization_id, action, created_at DESC);
    CREATE INDEX audit_events_org_branch ON audit_events (organization_id, branch_id, created_at DESC);

    CREATE FUNCTION audit_block_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'audit_events is append-only'; END $$;
    CREATE TRIGGER audit_events_append_only BEFORE UPDATE OR DELETE ON audit_events
      FOR EACH ROW EXECUTE FUNCTION audit_block_mutation();
    CREATE TRIGGER audit_events_no_truncate BEFORE TRUNCATE ON audit_events
      FOR EACH STATEMENT EXECUTE FUNCTION audit_block_mutation();

    CREATE TABLE audit_anchors (
      organization_id uuid,
      anchor_date date NOT NULL,
      last_seq bigint NOT NULL,
      last_row_hash bytea NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (organization_id, anchor_date)
    );

    ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
    ALTER TABLE audit_events FORCE ROW LEVEL SECURITY;
    CREATE POLICY owner_access ON audit_events FOR ALL TO app_owner USING (true) WITH CHECK (true);
    CREATE POLICY tenant_read ON audit_events FOR SELECT TO app_user, app_job
      USING (organization_id IS NOT NULL AND organization_id = app_current_org());
    CREATE POLICY platform_read ON audit_events FOR SELECT TO app_platform USING (organization_id IS NULL);
    GRANT SELECT ON audit_events TO app_user, app_job, app_platform;

    ALTER TABLE audit_anchors ENABLE ROW LEVEL SECURITY;
    ALTER TABLE audit_anchors FORCE ROW LEVEL SECURITY;
    CREATE POLICY owner_access ON audit_anchors FOR ALL TO app_owner USING (true) WITH CHECK (true);

    CREATE FUNCTION audit_append(
      p_id uuid, p_org uuid, p_branch uuid, p_actor_type text, p_actor uuid, p_action text,
      p_target_type text, p_target uuid, p_outcome text, p_before jsonb, p_after jsonb, p_reason text,
      p_ip inet, p_ua text, p_request_id text
    ) RETURNS void
    LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    DECLARE
      v_last record;
      v_seq bigint;
      v_prev bytea;
      v_hash bytea;
      v_caller text := session_user;
    BEGIN
      -- Callers may only append for their current organization; NULL (platform) events are restricted.
      IF p_org IS NULL THEN
        IF v_caller NOT IN ('app_platform', 'app_job', 'app_user') THEN RAISE EXCEPTION 'not allowed'; END IF;
        IF v_caller = 'app_user' AND p_actor_type <> 'user' THEN RAISE EXCEPTION 'not allowed'; END IF;
      ELSIF v_caller IN ('app_user', 'app_job') AND p_org IS DISTINCT FROM app_current_org() THEN
        RAISE EXCEPTION 'audit organization does not match tenant context';
      ELSIF v_caller = 'app_platform' AND p_org IS NOT NULL AND p_actor_type <> 'platform_admin' THEN
        RAISE EXCEPTION 'not allowed';
      END IF;

      PERFORM pg_advisory_xact_lock(hashtextextended(coalesce(p_org::text, 'platform'), 42));
      SELECT seq, row_hash INTO v_last FROM audit_events
        WHERE coalesce(organization_id, '00000000-0000-0000-0000-000000000000'::uuid)
            = coalesce(p_org, '00000000-0000-0000-0000-000000000000'::uuid)
        ORDER BY seq DESC LIMIT 1;
      v_seq := coalesce(v_last.seq, 0) + 1;
      v_prev := v_last.row_hash;
      v_hash := sha256(coalesce(v_prev, '\\x'::bytea) || convert_to(jsonb_build_object(
        'id', p_id, 'org', p_org, 'branch', p_branch, 'actor_type', p_actor_type, 'actor', p_actor,
        'action', p_action, 'target_type', p_target_type, 'target', p_target, 'outcome', p_outcome,
        'before', p_before, 'after', p_after, 'reason', p_reason, 'seq', v_seq)::text, 'UTF8'));
      INSERT INTO audit_events (id, organization_id, branch_id, actor_type, actor_user_id, action, target_type,
        target_id, outcome, before, after, reason, ip_address, user_agent_summary, request_id, seq, prev_hash, row_hash)
      VALUES (p_id, p_org, p_branch, p_actor_type, p_actor, p_action, p_target_type, p_target, p_outcome,
        p_before, p_after, p_reason, p_ip, p_ua, p_request_id, v_seq, v_prev, v_hash);
    END $$;

    -- Recomputes the chain for one organization; returns the first broken seq or NULL (R-29, TC-54).
    CREATE FUNCTION audit_verify_chain(p_org uuid) RETURNS bigint
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    DECLARE r record; v_prev bytea; v_expected bytea;
    BEGIN
      FOR r IN SELECT * FROM audit_events
        WHERE coalesce(organization_id, '00000000-0000-0000-0000-000000000000'::uuid)
            = coalesce(p_org, '00000000-0000-0000-0000-000000000000'::uuid)
        ORDER BY seq LOOP
        v_expected := sha256(coalesce(v_prev, '\\x'::bytea) || convert_to(jsonb_build_object(
          'id', r.id, 'org', r.organization_id, 'branch', r.branch_id, 'actor_type', r.actor_type, 'actor', r.actor_user_id,
          'action', r.action, 'target_type', r.target_type, 'target', r.target_id, 'outcome', r.outcome,
          'before', r.before, 'after', r.after, 'reason', r.reason, 'seq', r.seq)::text, 'UTF8'));
        IF r.prev_hash IS DISTINCT FROM v_prev OR r.row_hash <> v_expected THEN RETURN r.seq; END IF;
        v_prev := r.row_hash;
      END LOOP;
      RETURN NULL;
    END $$;

    REVOKE ALL ON FUNCTION audit_append(uuid, uuid, uuid, text, uuid, text, text, uuid, text, jsonb, jsonb, text, inet, text, text),
      audit_verify_chain(uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION audit_append(uuid, uuid, uuid, text, uuid, text, text, uuid, text, jsonb, jsonb, text, inet, text, text)
      TO app_user, app_job, app_platform;
    GRANT EXECUTE ON FUNCTION audit_verify_chain(uuid) TO app_job;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP FUNCTION IF EXISTS audit_verify_chain(uuid);
    DROP FUNCTION IF EXISTS audit_append(uuid, uuid, uuid, text, uuid, text, text, uuid, text, jsonb, jsonb, text, inet, text, text);
    DROP TABLE IF EXISTS audit_anchors;
    DROP TRIGGER IF EXISTS audit_events_no_truncate ON audit_events;
    DROP TABLE IF EXISTS audit_events;
    DROP FUNCTION IF EXISTS audit_block_mutation();
  `.execute(db);
}
