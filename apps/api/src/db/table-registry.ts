/**
 * Table classification registry (T019, FR-022a, data-model.md §2a).
 * Every table in the `public` schema MUST be listed here; CI fails on unclassified tables (TC-45).
 * - tenant:   organization data; RLS by organization_id.
 * - user:     personal data of an identity, not owned by an organization; RLS by user.
 * - platform: platform administration; RLS restricted to platform role / definer functions.
 * - global:   catalogs without personal data (RLS not required).
 */
export type TableClass = "tenant" | "user" | "platform" | "global";

export const TABLE_REGISTRY: Record<string, TableClass> = {
  // identity (0002)
  users: "user",
  platform_admins: "platform",
  credential_tokens: "user",
  mfa_factors: "user",
  mfa_recovery_codes: "user",
  account_recovery_codes: "user",
  sessions: "user",
  refresh_tokens: "user",
  known_devices: "user",
  auth_throttles: "platform",
  recovery_requests: "user",
  recovery_verifications: "user",
  security_notifications: "user",
  // tenancy (0003)
  organizations: "platform",
  branches: "tenant",
  memberships: "tenant",
  role_assignments: "tenant",
  invitations: "tenant",
  module_settings: "tenant",
  account_replacements: "tenant",
  // audit (0004)
  audit_events: "tenant",
  audit_anchors: "platform",
  // platform (0005)
  file_objects: "tenant",
  data_exports: "tenant",
  ops_error_events: "platform",
  // feature 002 — platform extension (0014)
  in_app_notifications: "tenant",
  // students core (0015)
  development_domains: "global",
  source_categories: "global",
  student_org_settings: "tenant",
  students: "tenant",
  student_details: "tenant",
  student_profile_drafts: "tenant",
  enrollments: "tenant",
  branch_transfers: "tenant",
  student_assignments: "tenant",
  // guardians (0016)
  guardians: "tenant",
  guardian_relationships: "tenant",
  guardian_account_links: "tenant",
  // consent (0017)
  consent_purposes: "global",
  consent_form_versions: "tenant",
  consent_records: "tenant",
  consent_record_items: "tenant",
  data_subject_requests: "tenant",
  consent_org_settings: "tenant",
  org_data_controls: "platform",
  // student records (0018)
  sensitive_access_sessions: "tenant",
  student_view_marks: "tenant",
  development_profile_domains: "tenant",
  student_profile_items: "tenant",
  student_profile_section_states: "tenant",
  prior_educational_assessments: "tenant",
  record_revisions: "tenant",
  external_assessments: "tenant",
  external_assessment_contents: "tenant",
  external_assessment_documents: "tenant",
  shared_recommendations: "tenant",
  student_documents: "tenant",
  timeline_events: "tenant",
  // imports (0020)
  import_batches: "tenant",
  import_rows: "tenant",
  import_mapping_templates: "tenant",
  import_branch_locks: "tenant",
  // controlled maintenance window (0026, D-35): no application role can read or write it
  maintenance_windows: "platform",
  // migration bookkeeping (no personal data)
  kysely_migration: "global",
  kysely_migration_lock: "global",
};

/** Roles that application code connects with; none may bypass RLS or own tables. */
export const APP_LOGIN_ROLES = ["app_user", "app_job", "app_platform"] as const;

/** Non-public schemas owned by infrastructure (job queue). Payloads contain IDs only and are signed (R-12). */
export const INFRA_SCHEMAS = ["pgboss"] as const;
