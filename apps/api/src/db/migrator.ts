import { Kysely, PostgresDialect } from "kysely";
import { Migrator, type Migration, type MigrationResultSet } from "kysely/migration";
import pg from "pg";
import { newPool } from "./pool.ts";
import * as m0001 from "./migrations/0001_roles_and_extensions.ts";
import * as m0002 from "./migrations/0002_identity.ts";
import * as m0003 from "./migrations/0003_tenancy.ts";
import * as m0004 from "./migrations/0004_audit.ts";
import * as m0005 from "./migrations/0005_platform.ts";
import * as m0006 from "./migrations/0006_account_lifecycle.ts";
import * as m0007 from "./migrations/0007_owner_invariant.ts";
import * as m0008 from "./migrations/0008_audit_integrity.ts";
import * as m0009 from "./migrations/0009_recovery.ts";
import * as m0010 from "./migrations/0010_email_change.ts";
import * as m0011 from "./migrations/0011_username_rules.ts";
import * as m0012 from "./migrations/0012_refresh_device.ts";
import * as m0013 from "./migrations/0013_review_hardening.ts";
import * as m0014 from "./migrations/0014_platform_student_extensions.ts";
import * as m0015 from "./migrations/0015_students_core.ts";
import * as m0016 from "./migrations/0016_guardians.ts";
import * as m0017 from "./migrations/0017_consent.ts";
import * as m0018 from "./migrations/0018_student_records.ts";
import * as m0019 from "./migrations/0019_student_access_policies.ts";
import * as m0020 from "./migrations/0020_imports.ts";
import * as m0021 from "./migrations/0021_students_withdraw_cascade.ts";
import * as m0022 from "./migrations/0022_students_platform_draft_purge.ts";
import * as m0023 from "./migrations/0023_consent_platform_due_orgs.ts";
import * as m0024 from "./migrations/0024_students_withdrawal_followup.ts";
import * as m0025 from "./migrations/0025_students_records_integrity.ts";
import * as m0026 from "./migrations/0026_students_controlled_maintenance.ts";
import * as m0027 from "./migrations/0027_parent_child_assignees.ts";
import * as m0028 from "./migrations/0028_data_exports_student.ts";
import * as m0029 from "./migrations/0029_student_access_revoked.ts";
import * as m0030 from "./migrations/0030_students_merge_preview.ts";
import * as m0032 from "./migrations/0032_branch_code.ts";
import * as m0033 from "./migrations/0033_export_scope_stamp.ts";
import * as m0034 from "./migrations/0034_withdrawn_record_access.ts";
import * as m0035 from "./migrations/0035_ops_manual_audit.ts";
import * as m0036 from "./migrations/0036_import_undo_db_time.ts";

export const migrations: Record<string, Migration> = {
  "0001_roles_and_extensions": m0001,
  "0002_identity": m0002,
  "0003_tenancy": m0003,
  "0004_audit": m0004,
  "0005_platform": m0005,
  "0006_account_lifecycle": m0006,
  "0007_owner_invariant": m0007,
  "0008_audit_integrity": m0008,
  "0009_recovery": m0009,
  "0010_email_change": m0010,
  "0011_username_rules": m0011,
  "0012_refresh_device": m0012,
  "0013_review_hardening": m0013,
  "0014_platform_student_extensions": m0014,
  "0015_students_core": m0015,
  "0016_guardians": m0016,
  "0017_consent": m0017,
  "0018_student_records": m0018,
  "0019_student_access_policies": m0019,
  "0020_imports": m0020,
  "0021_students_withdraw_cascade": m0021,
  "0022_students_platform_draft_purge": m0022,
  "0023_consent_platform_due_orgs": m0023,
  "0024_students_withdrawal_followup": m0024,
  "0025_students_records_integrity": m0025,
  "0026_students_controlled_maintenance": m0026,
  "0027_parent_child_assignees": m0027,
  "0028_data_exports_student": m0028,
  "0029_student_access_revoked": m0029,
  "0030_students_merge_preview": m0030,
  "0032_branch_code": m0032,
  "0033_export_scope_stamp": m0033,
  "0034_withdrawn_record_access": m0034,
  "0035_ops_manual_audit": m0035,
  "0036_import_undo_db_time": m0036,
};

/**
 * Migrations run as app_migrator and immediately `SET ROLE app_owner`, so every object is owned by
 * the NOLOGIN owner role and never by a login role (FR-022a).
 */
export function createMigratorDb(connection: pg.PoolConfig): Kysely<unknown> {
  // newPool keeps an idle client terminated by the server from becoming an unhandled error.
  const pool = newPool({ ...connection, max: 1 });
  pool.on("connect", (client) => {
    void client.query("SET ROLE app_owner");
  });
  return new Kysely<unknown>({ dialect: new PostgresDialect({ pool }) });
}

export function createMigrator(db: Kysely<unknown>): Migrator {
  return new Migrator({ db, provider: { getMigrations: async () => migrations } });
}

export function assertMigrationResult(result: MigrationResultSet): void {
  if (result.error) {
    const failed = result.results?.find((r) => r.status === "Error");
    throw new Error(
      `Migration failed${failed ? ` at ${failed.migrationName}` : ""}: ${String(result.error)}`,
    );
  }
}
