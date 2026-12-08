import { type Kysely, sql } from "kysely";

/**
 * Feature 002 T199 (FR-063b, FR-086a) — the 48-hour import undo window is enforced in the DATABASE with the database
 * clock, not only by the API with the service clock. `undo_deadline` = `completed_at` + 48 h (0020 trigger) and
 * `completed_at` is now written with `now()` by the pipeline, so the deadline and every check use one time source.
 *
 * 1. `import_batches.undo_requested_at / undo_requested_by`: one undo request per batch.
 * 2. `imports_undo_request(batch)` (app_user, service `undoBatch`): locks the batch, checks role (owner, or the
 *    importer as branch manager / admin staff), state, `now() <= undo_deadline` and that no request exists, then
 *    records the request. Two concurrent requests: the second waits for the lock and gets P0043 → exactly one wins.
 *    Raises 42501 not permitted, P0045 invalid state, P0044 undo_expired, P0043 already requested.
 * 3. `imports_undo_begin(batch)` (app_job, start of the undo job): locks the batch and returns whether the undo may
 *    run now (same checks, DB time). A job that runs late (worker down, queue backlog) is refused here.
 * 4. `imports_undo_finish(batch)` (app_job, end of the undo job): marks the batch undone only if the deadline has not
 *    passed by the DATABASE wall clock at that moment (`clock_timestamp()`, not the transaction start) — a run that
 *    crosses the deadline is rolled back by the job (savepoint) and nothing is undone.
 * 5. `imports_undo_created_student` (0026) also refuses after the deadline (DB time), so the definer that removes a
 *    child never runs outside the window whoever calls it.
 * 6. Backstop trigger: `import_batches.status` can become `undone` only from completed / partially_completed and
 *    before the deadline (DB wall clock), for every role and code path.
 */
const UNDO_CREATED_STUDENT = (deadlineCheck: boolean) => `
  CREATE OR REPLACE FUNCTION imports_undo_created_student(p_student uuid, p_batch uuid) RETURNS boolean
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  DECLARE
    v_org uuid := app_current_org();
    v_user uuid := app_current_user();
    b import_batches;
    s students;
  BEGIN
    IF session_user <> 'app_job' OR v_org IS NULL OR v_user IS NULL THEN RETURN false; END IF;
    SELECT * INTO b FROM import_batches WHERE id = p_batch AND organization_id = v_org FOR UPDATE;
    IF NOT FOUND OR b.status NOT IN ('completed', 'partially_completed') OR b.undone_at IS NOT NULL
       OR b.undo_deadline IS NULL${deadlineCheck ? " OR now() > b.undo_deadline" : ""} THEN
      RETURN false;
    END IF;
    IF NOT (app_acting_as(ARRAY['owner'])
            OR (app_acting_as(ARRAY['branch_manager', 'admin_staff']) AND b.created_by = v_user)) THEN
      RETURN false;
    END IF;
    SELECT * INTO s FROM students WHERE id = p_student AND organization_id = v_org FOR UPDATE;
    IF NOT FOUND OR s.import_batch_id IS DISTINCT FROM p_batch OR s.import_row_id IS NULL
       OR NOT ('S1' = ANY (app_student_base_levels(p_student))) THEN
      RETURN false;
    END IF;
    IF cardinality(students_removal_blockers(v_org, p_student, s.import_row_id)) > 0 THEN RETURN false; END IF;
    PERFORM app_maintenance_open('import_undo');
    PERFORM students_remove_child_internal(v_org, p_student);
    PERFORM app_maintenance_close();
    RETURN true;
  END $$;
`;

const UP = `
  ALTER TABLE import_batches ADD COLUMN undo_requested_at timestamptz,
    ADD COLUMN undo_requested_by uuid REFERENCES users (id);

  -- Role rule of an undo (FR-063): owner, or the importer acting as branch manager / admin staff.
  CREATE FUNCTION imports_undo_allowed(b import_batches) RETURNS boolean
  LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
    SELECT b.organization_id = app_current_org()
       AND (app_acting_as(ARRAY['owner'])
            OR (app_acting_as(ARRAY['branch_manager', 'admin_staff']) AND b.created_by = app_current_user())) $$;
  REVOKE ALL ON FUNCTION imports_undo_allowed(import_batches) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION imports_undo_allowed(import_batches) TO app_user, app_job;

  CREATE FUNCTION imports_undo_request(p_batch uuid) RETURNS timestamptz
  LANGUAGE plpgsql VOLATILE SET search_path = public, pg_temp AS $$
  DECLARE b import_batches;
  BEGIN
    IF session_user <> 'app_user' OR app_current_org() IS NULL OR app_current_user() IS NULL THEN
      RAISE EXCEPTION 'not permitted' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO b FROM import_batches WHERE id = p_batch AND organization_id = app_current_org() FOR UPDATE;
    IF NOT FOUND OR NOT imports_undo_allowed(b) THEN RAISE EXCEPTION 'not permitted' USING ERRCODE = '42501'; END IF;
    IF b.status NOT IN ('completed', 'partially_completed') OR b.undone_at IS NOT NULL THEN
      RAISE EXCEPTION 'invalid state' USING ERRCODE = 'P0045';
    END IF;
    IF b.undo_deadline IS NULL OR now() > b.undo_deadline THEN
      RAISE EXCEPTION 'undo_expired' USING ERRCODE = 'P0044';
    END IF;
    IF b.undo_requested_at IS NOT NULL THEN RAISE EXCEPTION 'undo_already_requested' USING ERRCODE = 'P0043'; END IF;
    UPDATE import_batches SET undo_requested_at = now(), undo_requested_by = app_current_user() WHERE id = b.id;
    RETURN b.undo_deadline;
  END $$;
  REVOKE ALL ON FUNCTION imports_undo_request(uuid) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION imports_undo_request(uuid) TO app_user;

  CREATE FUNCTION imports_undo_begin(p_batch uuid) RETURNS boolean
  LANGUAGE plpgsql VOLATILE SET search_path = public, pg_temp AS $$
  DECLARE b import_batches;
  BEGIN
    IF session_user <> 'app_job' OR app_current_org() IS NULL OR app_current_user() IS NULL THEN RETURN false; END IF;
    SELECT * INTO b FROM import_batches WHERE id = p_batch AND organization_id = app_current_org() FOR UPDATE;
    RETURN FOUND AND imports_undo_allowed(b) AND b.status IN ('completed', 'partially_completed')
       AND b.undone_at IS NULL AND b.undo_deadline IS NOT NULL AND now() <= b.undo_deadline;
  END $$;
  REVOKE ALL ON FUNCTION imports_undo_begin(uuid) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION imports_undo_begin(uuid) TO app_job;

  CREATE FUNCTION imports_undo_finish(p_batch uuid) RETURNS boolean
  LANGUAGE plpgsql VOLATILE SET search_path = public, pg_temp AS $$
  BEGIN
    IF session_user <> 'app_job' OR app_current_org() IS NULL THEN RETURN false; END IF;
    UPDATE import_batches SET status = 'undone', undone_at = now(), version = version + 1
      WHERE id = p_batch AND organization_id = app_current_org() AND status IN ('completed', 'partially_completed')
        AND undone_at IS NULL AND undo_deadline IS NOT NULL AND clock_timestamp() <= undo_deadline;
    RETURN FOUND;
  END $$;
  REVOKE ALL ON FUNCTION imports_undo_finish(uuid) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION imports_undo_finish(uuid) TO app_job;

  ${UNDO_CREATED_STUDENT(true)}

  CREATE FUNCTION import_batches_undo_guard() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF NEW.status = 'undone' AND OLD.status IS DISTINCT FROM 'undone' AND (
         OLD.status NOT IN ('completed', 'partially_completed') OR OLD.undo_deadline IS NULL
         OR clock_timestamp() > OLD.undo_deadline) THEN
      RAISE EXCEPTION 'undo_expired' USING ERRCODE = 'P0044';
    END IF;
    RETURN NEW;
  END $$;
  CREATE TRIGGER import_batches_undo_guard BEFORE UPDATE OF status ON import_batches
    FOR EACH ROW EXECUTE FUNCTION import_batches_undo_guard();
`;

const DOWN = `
  DROP TRIGGER import_batches_undo_guard ON import_batches;
  DROP FUNCTION import_batches_undo_guard();
  ${UNDO_CREATED_STUDENT(false)}
  DROP FUNCTION imports_undo_finish(uuid);
  DROP FUNCTION imports_undo_begin(uuid);
  DROP FUNCTION imports_undo_request(uuid);
  DROP FUNCTION imports_undo_allowed(import_batches);
  ALTER TABLE import_batches DROP COLUMN undo_requested_by, DROP COLUMN undo_requested_at;
`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql.raw(UP).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql.raw(DOWN).execute(db);
}
