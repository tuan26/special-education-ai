import type { ColumnType, Generated } from "kysely";

/** Kysely table types mirroring the migrations (data-model.md). */
type Timestamp = ColumnType<Date, Date | string | undefined, Date | string>;
type NullableTimestamp = ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
type Json = ColumnType<unknown, string | undefined, string>;

export interface UsersTable {
  id: string;
  email: string | null;
  username: string | null;
  display_name: string;
  password_hash: string | null;
  password_changed_at: NullableTimestamp;
  email_verified_at: NullableTimestamp;
  mfa_enabled: Generated<boolean>;
  status: Generated<"active" | "disabled_global">;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface SessionsTable {
  id: string;
  user_id: string;
  access_token_hash: Buffer;
  access_expires_at: Timestamp;
  refresh_family_id: string;
  active_organization_id: string | null;
  active_role: string | null;
  platform_context: Generated<boolean>;
  mfa_verified_at: NullableTimestamp;
  last_auth_at: Timestamp;
  created_at: Generated<Date>;
  last_seen_at: Timestamp;
  idle_timeout_seconds: number;
  absolute_expires_at: Timestamp;
  remember_device: Generated<boolean>;
  device_id_hash: Buffer | null;
  user_agent_summary: string | null;
  ip_address: string | null;
  revoked_at: NullableTimestamp;
  revoked_reason: string | null;
}

export interface RefreshTokensTable {
  id: string;
  session_id: string;
  family_id: string;
  token_hash: Buffer;
  parent_id: string | null;
  issued_at: Generated<Date>;
  expires_at: Timestamp;
  used_at: NullableTimestamp;
  replaced_by_id: string | null;
  used_device_hash: Buffer | null;
}

export interface OrganizationsTable {
  id: string;
  name: string;
  display_name: string;
  contact_email: string | null;
  contact_phone: string | null;
  address: string | null;
  timezone: Generated<string>;
  logo_file_id: string | null;
  status: Generated<"active" | "suspended">;
  is_synthetic: Generated<boolean>;
  session_policy: Json;
  settings: Json;
  version: Generated<number>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface BranchesTable {
  id: string;
  organization_id: string;
  name: string;
  address: string | null;
  phone: string | null;
  status: Generated<"active" | "inactive">;
  version: Generated<number>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface MembershipsTable {
  id: string;
  organization_id: string;
  user_id: string;
  status: "invited" | "active" | "deactivated";
  invited_by: string | null;
  activated_at: NullableTimestamp;
  deactivated_at: NullableTimestamp;
  deactivated_by: string | null;
  deactivation_reason: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface RoleAssignmentsTable {
  id: string;
  organization_id: string;
  membership_id: string;
  role: "owner" | "branch_manager" | "specialist" | "teacher" | "parent" | "admin_staff";
  branch_id: string | null;
  granted_by: string | null;
  granted_at: Generated<Date>;
  revoked_at: NullableTimestamp;
  revoked_by: string | null;
}

export interface ModuleSettingsTable {
  organization_id: string;
  module_key: string;
  enabled: boolean;
  updated_by: string | null;
  updated_at: Generated<Date>;
}

export interface AuditEventsTable {
  id: string;
  organization_id: string | null;
  branch_id: string | null;
  actor_type: "user" | "system" | "platform_admin";
  actor_user_id: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  outcome: "success" | "denied" | "failure";
  before: unknown;
  after: unknown;
  reason: string | null;
  ip_address: string | null;
  user_agent_summary: string | null;
  request_id: string | null;
  seq: string;
  prev_hash: Buffer | null;
  row_hash: Buffer;
  created_at: Generated<Date>;
}

export interface OpsErrorEventsTable {
  id: string;
  occurred_at: Generated<Date>;
  source: "api" | "worker" | "web";
  fingerprint: string;
  message_redacted: string;
  count: Generated<number>;
}

export interface SecurityNotificationsTable {
  id: string;
  user_id: string;
  event_type: string;
  created_at: Generated<Date>;
  read_at: NullableTimestamp;
  email_sent_at: NullableTimestamp;
}

export interface KnownDevicesTable {
  user_id: string;
  device_id_hash: Buffer;
  first_seen_at: Generated<Date>;
  last_seen_at: Generated<Date>;
}

export interface PlatformAdminsTable {
  user_id: string;
  created_by: string | null;
  created_at: Generated<Date>;
}

export interface InvitationsTable {
  id: string;
  organization_id: string;
  kind: "email_invite" | "username_activation";
  email: string | null;
  user_id: string | null;
  intended_roles: Json;
  token_hash: Buffer;
  expires_at: Timestamp;
  used_at: NullableTimestamp;
  revoked_at: NullableTimestamp;
  created_by: string | null;
  created_at: Generated<Date>;
}

export interface CredentialTokensTable {
  id: string;
  user_id: string;
  kind: "email_reset" | "email_unlock" | "email_verify";
  token_hash: Buffer;
  target_email: Generated<string | null>;
  issued_in_organization_id: string | null;
  created_by: string | null;
  expires_at: Timestamp;
  used_at: NullableTimestamp;
  created_at: Generated<Date>;
}

export interface MfaFactorsTable {
  id: string;
  user_id: string;
  label: string;
  secret_enc: Buffer;
  key_version: number;
  last_used_step: string | null;
  created_at: Generated<Date>;
  last_used_at: NullableTimestamp;
  deleted_at: NullableTimestamp;
  confirmed_at: NullableTimestamp;
}

export interface MfaRecoveryCodesTable {
  id: string;
  user_id: string;
  code_hash: string;
  used_at: NullableTimestamp;
  created_at: Generated<Date>;
}

export interface AccountRecoveryCodesTable {
  id: string;
  user_id: string;
  batch_id: string;
  code_hash: string;
  used_at: NullableTimestamp;
  created_at: Generated<Date>;
}

export interface RecoveryRequestsTable {
  id: string;
  subject_user_id: string;
  organization_id: string;
  scope: "password" | "mfa" | "both";
  status: "verified" | "completed" | "expired";
  reset_code_hash: Buffer;
  expires_at: Timestamp;
  created_at: Generated<Date>;
  completed_at: NullableTimestamp;
}

export interface RecoveryVerificationsTable {
  id: string;
  request_id: string;
  verifier_user_id: string;
  method: "in_person";
  id_document_type: string;
  note: string | null;
  verified_at: Generated<Date>;
}

export interface AccountReplacementsTable {
  id: string;
  organization_id: string;
  old_membership_id: string;
  new_membership_id: string | null;
  performed_by: string;
  reason: string;
  created_at: Generated<Date>;
}

export interface FileObjectsTable {
  id: string;
  organization_id: string;
  storage_key: string;
  purpose: "org_logo" | "data_export";
  content_type: string;
  size_bytes: string | number;
  sha256: Buffer;
  created_by: string | null;
  created_at: Generated<Date>;
  deleted_at: NullableTimestamp;
}

export interface DataExportsTable {
  id: string;
  organization_id: string;
  requested_by: string;
  export_key: string;
  format: "csv" | "xlsx";
  status: "queued" | "running" | "ready" | "failed" | "expired";
  file_object_id: string | null;
  error_code: string | null;
  created_at: Generated<Date>;
  completed_at: NullableTimestamp;
  expires_at: NullableTimestamp;
}

export interface AuditAnchorsTable {
  organization_id: string | null;
  anchor_date: Date | string;
  last_seq: string;
  last_row_hash: Buffer;
  created_at: Generated<Date>;
}

export interface DB {
  users: UsersTable;
  sessions: SessionsTable;
  refresh_tokens: RefreshTokensTable;
  organizations: OrganizationsTable;
  branches: BranchesTable;
  memberships: MembershipsTable;
  role_assignments: RoleAssignmentsTable;
  module_settings: ModuleSettingsTable;
  audit_events: AuditEventsTable;
  ops_error_events: OpsErrorEventsTable;
  security_notifications: SecurityNotificationsTable;
  known_devices: KnownDevicesTable;
  platform_admins: PlatformAdminsTable;
  invitations: InvitationsTable;
  credential_tokens: CredentialTokensTable;
  mfa_factors: MfaFactorsTable;
  mfa_recovery_codes: MfaRecoveryCodesTable;
  account_recovery_codes: AccountRecoveryCodesTable;
  recovery_requests: RecoveryRequestsTable;
  recovery_verifications: RecoveryVerificationsTable;
  account_replacements: AccountReplacementsTable;
  file_objects: FileObjectsTable;
  data_exports: DataExportsTable;
  audit_anchors: AuditAnchorsTable;
  v_org_admin_stats: { organization_id: string; branch_count: string; member_count: string };
}
