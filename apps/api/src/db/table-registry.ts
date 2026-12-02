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
  // migration bookkeeping (no personal data)
  kysely_migration: "global",
  kysely_migration_lock: "global",
};

/** Roles that application code connects with; none may bypass RLS or own tables. */
export const APP_LOGIN_ROLES = ["app_user", "app_job", "app_platform"] as const;

/** Non-public schemas owned by infrastructure (job queue). Payloads contain IDs only and are signed (R-12). */
export const INFRA_SCHEMAS = ["pgboss"] as const;
