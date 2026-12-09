import type { ColumnType, Generated, GeneratedAlways } from "kysely";

/** Kysely table types mirroring the migrations (data-model.md). */
type Timestamp = ColumnType<Date, Date | string | undefined, Date | string>;
type NullableTimestamp = ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
type Json = ColumnType<unknown, string | undefined, string>;
type DateColumn = ColumnType<Date | string, Date | string, Date | string>;
type NullableDateColumn = ColumnType<
  Date | string | null,
  Date | string | null | undefined,
  Date | string | null
>;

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
  /** 002 T191 (FR-078a, migration 0032): unique per organization (lower(code)); filled by a trigger when omitted. */
  code: Generated<string>;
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
  purpose:
    | "org_logo"
    | "data_export"
    | "student_document"
    | "student_photo"
    | "import_source"
    | "import_error_report"
    | "student_bundle_export";
  content_type: string;
  size_bytes: string | number;
  sha256: Buffer;
  created_by: string | null;
  created_at: Generated<Date>;
  deleted_at: NullableTimestamp;
  // 002 (0014): malware scan state; 001 purposes keep `not_required`.
  scan_status: Generated<"not_required" | "pending" | "clean" | "infected" | "failed">;
  scanned_at: NullableTimestamp;
  scan_attempts: Generated<number>;
  quarantined: Generated<boolean>;
}

export interface DataExportsTable {
  id: string;
  organization_id: string;
  requested_by: string;
  export_key: string;
  format: "csv" | "xlsx" | "zip";
  status: "queued" | "running" | "ready" | "failed" | "expired";
  file_object_id: string | null;
  error_code: string | null;
  created_at: Generated<Date>;
  completed_at: NullableTimestamp;
  expires_at: NullableTimestamp;
  /** 002 T155 (migration 0028): child of a single-child bundle; NULL for list / 001 exports. */
  student_id: Generated<string | null>;
  student_levels: Generated<string[] | null>;
  /** 002 T193 (FR-065a, migration 0033): write-once scope stamp, see platform/export/scope.ts. */
  scope_stamp: ColumnType<unknown, string | undefined, string>;
}

export interface AuditAnchorsTable {
  organization_id: string | null;
  anchor_date: Date | string;
  last_seq: string;
  last_row_hash: Buffer;
  created_at: Generated<Date>;
}

// ---- Feature 002 (migrations 0014–0020; generated from the migrated schema, then reviewed) ----

export interface DevelopmentDomainsTable {
  code: string;
  name_vi: string;
  sort_order: number;
  status: Generated<string>;
}

export interface SourceCategoriesTable {
  code: string;
  name_vi: string;
  locked: Generated<boolean>;
  manual_selectable: Generated<boolean>;
}

export interface ConsentPurposesTable {
  code: string;
  version: number;
  title_vi: string;
  description_vi: string;
  legal_status: Generated<string>;
  is_ai_processing: Generated<boolean>;
  effective_from: DateColumn;
}

export interface OrgDataControlsTable {
  organization_id: string;
  real_data_enabled: Generated<boolean>;
  guardian_v2_enabled: Generated<boolean>;
  bulk_verification_enabled: Generated<boolean>;
  reason: string;
  updated_by: string | null;
  updated_at: Generated<Date>;
}

export interface StudentOrgSettingsTable {
  organization_id: string;
  code_prefix: Generated<string>;
  code_padding: Generated<number>;
  next_code_seq: Generated<number>;
  second_verifier_required: Generated<boolean>;
  version: Generated<number>;
  updated_at: Generated<Date>;
  updated_by: string | null;
}

export interface StudentsTable {
  id: string;
  organization_id: string;
  student_code: string;
  full_name: string;
  preferred_name: string | null;
  name_search: string;
  birth_month: DateColumn;
  current_branch_id: string;
  enrollment_status: Generated<"intake" | "active" | "paused" | "withdrawn" | "merged">;
  merged_into_id: string | null;
  photo_file_id: string | null;
  pseudonym_label: Generated<string>;
  is_synthetic: boolean;
  import_batch_id: string | null;
  import_row_id: string | null;
  created_by: string | null;
  version: Generated<number>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface StudentDetailsTable {
  student_id: string;
  organization_id: string;
  date_of_birth: DateColumn;
  dob_precision: Generated<string>;
  gender: string | null;
  home_language: string | null;
  group_label: string | null;
  admin_note: string | null;
  version: Generated<number>;
  updated_at: Generated<Date>;
  updated_by: string | null;
}

export interface StudentProfileDraftsTable {
  id: string;
  organization_id: string;
  created_by: string;
  payload: Json;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  expires_at: Generated<Date>;
}

export interface EnrollmentsTable {
  id: string;
  organization_id: string;
  student_id: string;
  branch_id: string;
  status: "intake" | "active" | "paused" | "withdrawn" | "merged";
  starts_on: DateColumn;
  ends_on: NullableDateColumn;
  end_reason_code: string | null;
  end_reason_note: string | null;
  created_by: string | null;
  created_at: Generated<Date>;
}

export interface BranchTransfersTable {
  id: string;
  organization_id: string;
  student_id: string;
  from_branch_id: string;
  to_branch_id: string;
  effective_on: DateColumn;
  reason_code: string;
  reason_note: string | null;
  status: Generated<string>;
  requested_by: string;
  decided_by: string | null;
  decided_at: NullableTimestamp;
  kept_assignment_ids: Generated<string[]>;
  expires_at: Generated<Date>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface StudentAssignmentsTable {
  id: string;
  organization_id: string;
  student_id: string;
  membership_id: string;
  care_role: "lead_teacher" | "teacher" | "lead_specialist" | "consulting_specialist";
  starts_on: Generated<Date | string>;
  ends_on: NullableDateColumn;
  assigned_by: string | null;
  ended_by: string | null;
  end_reason_code: string | null;
  created_at: Generated<Date>;
}

export interface GuardiansTable {
  id: string;
  organization_id: string;
  full_name: string;
  name_search: string;
  phone_e164: string;
  email: string | null;
  address: string | null;
  contact_note: string | null;
  import_batch_id: string | null;
  import_row_id: string | null;
  created_by: string | null;
  version: Generated<number>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface GuardianRelationshipsTable {
  id: string;
  organization_id: string;
  student_id: string;
  guardian_id: string;
  relation_type: string;
  has_consent_authority: Generated<boolean>;
  may_be_contacted: Generated<boolean>;
  is_primary_contact: Generated<boolean>;
  status: Generated<string>;
  restriction_reason_code: string | null;
  restriction_note: string | null;
  starts_on: Generated<Date | string>;
  ends_on: NullableDateColumn;
  verification_status: Generated<string>;
  verified_by: string | null;
  verified_at: NullableTimestamp;
  verification_method: string | null;
  evidence_types: Generated<string[]>;
  verification_note: string | null;
  recorded_by: string | null;
  import_batch_id: string | null;
  import_row_id: string | null;
  version: Generated<number>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface GuardianAccountLinksTable {
  id: string;
  organization_id: string;
  relationship_id: string;
  membership_id: string;
  status: Generated<string>;
  created_by: string | null;
  verified_by: string | null;
  verified_at: NullableTimestamp;
  verification_method: string | null;
  evidence_types: Generated<string[]>;
  decision_note: string | null;
  revoked_at: NullableTimestamp;
  revoked_by: string | null;
  revoke_reason_code: string | null;
  version: Generated<number>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface SensitiveAccessSessionsTable {
  id: string;
  organization_id: string;
  user_id: string;
  student_id: string;
  active_role: string;
  reason_code: string;
  note: string;
  dsr_id: string | null;
  started_at: Generated<Date>;
  expires_at: Generated<Date>;
  ended_at: NullableTimestamp;
  end_reason: string | null;
}

export interface StudentViewMarksTable {
  user_id: string;
  student_id: string;
  section: string;
  organization_id: string;
  last_logged_at: Generated<Date>;
}

export interface DevelopmentProfileDomainsTable {
  id: string;
  organization_id: string;
  student_id: string;
  domain_code: string;
  data_state: Generated<string>;
  current_description: string | null;
  does_well: string | null;
  difficulties: string | null;
  source_code: string | null;
  recorded_on: NullableDateColumn;
  updated_by: string | null;
  version: Generated<number>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface StudentProfileItemsTable {
  id: string;
  organization_id: string;
  student_id: string;
  kind: string;
  content: string;
  domain_code: string | null;
  category: string | null;
  details: Json;
  shared_with_teachers: Generated<boolean>;
  sensitivity: GeneratedAlways<string | null>;
  source_code: string;
  status: Generated<string>;
  occurred_on: NullableDateColumn;
  recorded_on: Generated<Date | string>;
  essential_safety: Generated<boolean>;
  essential_safety_note: string | null;
  consent_review_status: Generated<string>;
  consent_review_owner_id: string | null;
  safety_basis_confirmed_by: string | null;
  safety_basis_confirmed_at: NullableTimestamp;
  safety_basis_note: string | null;
  import_row_id: string | null;
  created_by: string | null;
  updated_by: string | null;
  version: Generated<number>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface StudentProfileSectionStatesTable {
  student_id: string;
  section_code: string;
  organization_id: string;
  state: string;
  sensitivity: GeneratedAlways<string | null>;
  confirmed_by: string | null;
  updated_at: Generated<Date>;
}

export interface PriorEducationalAssessmentsTable {
  id: string;
  organization_id: string;
  student_id: string;
  assessor: string;
  assessed_on: DateColumn;
  tool_name: string | null;
  summary: string;
  is_verbatim: Generated<boolean>;
  source_code: Generated<string>;
  document_id: string | null;
  corrects_id: string | null;
  correction_reason: string | null;
  created_by: string | null;
  created_at: Generated<Date>;
}

export interface RecordRevisionsTable {
  id: string;
  organization_id: string;
  student_id: string;
  target_type: string;
  target_id: string;
  revision_no: number;
  sensitivity: string;
  snapshot: Json;
  source_code: string | null;
  changed_by: string | null;
  changed_at: Generated<Date>;
}

export interface ExternalAssessmentsTable {
  id: string;
  organization_id: string;
  student_id: string;
  record_type: string;
  specialty: string | null;
  facility_name: string;
  facility_type: string;
  examined_on: DateColumn;
  provided_by: string;
  verification_status: Generated<string>;
  verified_by: string | null;
  verified_at: NullableTimestamp;
  verification_document_type: string | null;
  verification_note: string | null;
  corrects_id: string | null;
  correction_reason: string | null;
  superseded_by_id: string | null;
  created_by: string;
  version: Generated<number>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface ExternalAssessmentContentsTable {
  assessment_id: string;
  organization_id: string;
  student_id: string;
  verbatim_result: string;
  is_partial_transcription: Generated<boolean>;
  recommendations_original: string | null;
  tool_name: string | null;
  classification_code: string | null;
  center_specialist_note: string | null;
  created_at: Generated<Date>;
}

export interface ExternalAssessmentDocumentsTable {
  assessment_id: string;
  document_id: string;
  organization_id: string;
  student_id: string;
  created_at: Generated<Date>;
}

export interface SharedRecommendationsTable {
  id: string;
  organization_id: string;
  student_id: string;
  assessment_id: string;
  text: string;
  facility_name: string;
  examined_on: DateColumn;
  source_version: number;
  source_recommendations_sha256: Buffer;
  confirmed_faithful_at: Timestamp;
  shared_by: string;
  shared_at: Generated<Date>;
  revoked_at: NullableTimestamp;
  revoked_by: string | null;
  revoked_reason: string | null;
  version: Generated<number>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface StudentDocumentsTable {
  id: string;
  organization_id: string;
  student_id: string;
  doc_type: string;
  sensitivity: GeneratedAlways<string | null>;
  file_object_id: string;
  display_name: string;
  uploaded_by: string;
  deleted_at: NullableTimestamp;
  deleted_by: string | null;
  delete_reason: string | null;
  created_at: Generated<Date>;
}

export interface TimelineEventsTable {
  id: string;
  organization_id: string;
  student_id: string;
  event_type: string;
  owner_feature: string;
  occurred_on: DateColumn;
  recorded_at: Generated<Date>;
  sensitivity: string;
  source_code: string;
  actor_user_id: string | null;
  summary_key: string;
  summary_params: Json;
  ref_type: string | null;
  ref_id: string | null;
  domain_code: string | null;
}

export interface ConsentFormVersionsTable {
  id: string;
  organization_id: string;
  version_label: string;
  body_text: string;
  purpose_versions: Json;
  is_sample: Generated<boolean>;
  effective_from: DateColumn;
  superseded_at: NullableTimestamp;
  created_by: string | null;
  created_at: Generated<Date>;
}

export interface ConsentRecordsTable {
  id: string;
  organization_id: string;
  student_id: string;
  guardian_relationship_id: string;
  kind: string;
  form_version_id: string | null;
  method: string;
  signed_on: DateColumn;
  recorded_by: string;
  scan_document_id: string | null;
  note: string | null;
  created_at: Generated<Date>;
}

export interface ConsentRecordItemsTable {
  record_id: string;
  organization_id: string;
  purpose_code: string;
  purpose_version: number;
  decision: string;
}

export interface DataSubjectRequestsTable {
  id: string;
  organization_id: string;
  student_id: string;
  request_type: string;
  requester_relationship_id: string | null;
  requester_verified: Generated<boolean>;
  channel: string;
  received_on: DateColumn;
  due_on: DateColumn;
  assignee_user_id: string | null;
  status: Generated<string>;
  related_purpose_code: string | null;
  resolution_note: string | null;
  runbook_step: string | null;
  closed_by: string | null;
  closed_at: NullableTimestamp;
  created_by: string | null;
  version: Generated<number>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface ConsentOrgSettingsTable {
  organization_id: string;
  dsr_due_days: Generated<number>;
  dsr_warning_days: Generated<number>;
  updated_by: string | null;
  updated_at: Generated<Date>;
}

export interface ImportBatchesTable {
  id: string;
  organization_id: string;
  created_by: string;
  source_file_id: string | null;
  file_sha256: Buffer;
  file_format: string;
  csv_encoding: string | null;
  csv_delimiter: string | null;
  sheet_name: string | null;
  status: Generated<string>;
  mapping: Json | null;
  mapping_template_id: string | null;
  mapping_confirmed_at: NullableTimestamp;
  row_count: Generated<number>;
  counts: Json;
  failure_code: string | null;
  confirmed_at: NullableTimestamp;
  completed_at: NullableTimestamp;
  undo_deadline: NullableTimestamp;
  undone_at: NullableTimestamp;
  undo_requested_at: NullableTimestamp;
  undo_requested_by: string | null;
  purge_after: Generated<Date>;
  purged_at: NullableTimestamp;
  version: Generated<number>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface ImportRowsTable {
  id: string;
  organization_id: string;
  batch_id: string;
  row_number: number;
  raw: Json | null;
  rejected_fields: Json;
  normalized: Json | null;
  status: string;
  issues: Json;
  has_formula: Generated<boolean>;
  duplicate_candidates: Json;
  decision: string | null;
  applied_at: NullableTimestamp;
  result: string | null;
  result_refs: Json | null;
  filled_fields: Json | null;
  edited_by: string | null;
  edited_at: NullableTimestamp;
}

export interface ImportMappingTemplatesTable {
  id: string;
  organization_id: string;
  name: string;
  mapping: Json;
  created_by: string;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface ImportBranchLocksTable {
  branch_id: string;
  organization_id: string;
  batch_id: string;
  locked_at: Generated<Date>;
}

export interface InAppNotificationsTable {
  id: string;
  organization_id: string;
  user_id: string;
  kind: string;
  ref_type: string | null;
  ref_id: string | null;
  created_at: Generated<Date>;
  read_at: NullableTimestamp;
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
  // 002
  development_domains: DevelopmentDomainsTable;
  source_categories: SourceCategoriesTable;
  consent_purposes: ConsentPurposesTable;
  org_data_controls: OrgDataControlsTable;
  student_org_settings: StudentOrgSettingsTable;
  students: StudentsTable;
  student_details: StudentDetailsTable;
  student_profile_drafts: StudentProfileDraftsTable;
  enrollments: EnrollmentsTable;
  branch_transfers: BranchTransfersTable;
  student_assignments: StudentAssignmentsTable;
  guardians: GuardiansTable;
  guardian_relationships: GuardianRelationshipsTable;
  guardian_account_links: GuardianAccountLinksTable;
  sensitive_access_sessions: SensitiveAccessSessionsTable;
  student_view_marks: StudentViewMarksTable;
  development_profile_domains: DevelopmentProfileDomainsTable;
  student_profile_items: StudentProfileItemsTable;
  student_profile_section_states: StudentProfileSectionStatesTable;
  prior_educational_assessments: PriorEducationalAssessmentsTable;
  record_revisions: RecordRevisionsTable;
  external_assessments: ExternalAssessmentsTable;
  external_assessment_contents: ExternalAssessmentContentsTable;
  external_assessment_documents: ExternalAssessmentDocumentsTable;
  shared_recommendations: SharedRecommendationsTable;
  student_documents: StudentDocumentsTable;
  timeline_events: TimelineEventsTable;
  consent_form_versions: ConsentFormVersionsTable;
  consent_records: ConsentRecordsTable;
  consent_record_items: ConsentRecordItemsTable;
  data_subject_requests: DataSubjectRequestsTable;
  consent_org_settings: ConsentOrgSettingsTable;
  import_batches: ImportBatchesTable;
  import_rows: ImportRowsTable;
  import_mapping_templates: ImportMappingTemplatesTable;
  import_branch_locks: ImportBranchLocksTable;
  in_app_notifications: InAppNotificationsTable;
}
