import { type Kysely, sql } from "kysely";
import { uuidv7 } from "uuidv7";
import type { DB } from "../../src/db/types.ts";
import { insertGuardianRelationship } from "./consent-fixtures.ts";
import { addMember, createUser, type OrgFixture } from "./fixtures.ts";

/**
 * Feature 002 fixtures (T007/T008/T014/T015; extended by T035 for the route matrix).
 * Inserted with the admin (superuser) connection, which bypasses RLS. Everything is synthetic: names carry
 * "(GIẢ LẬP)", organizations are is_synthetic, and children are is_synthetic.
 */
export interface StaffFixture {
  leadSpecialistUserId: string;
  leadSpecialistMembershipId: string;
  consultSpecialistUserId: string;
  consultSpecialistMembershipId: string;
  unassignedSpecialistUserId: string;
  adminStaffUserId: string;
  parentUserId: string;
  parentMembershipId: string;
  managerBUserId: string;
  teacherAMembershipId: string;
  unassignedTeacherUserId: string;
}

export interface StudentWorld {
  studentId: string;
  guardianId: string;
  relationshipId: string;
  linkId: string;
  formVersionId: string;
  consentRecordId: string;
  dsrId: string;
  assessmentId: string;
  s3DocumentId: string;
  s1DocumentId: string;
  fileS3Id: string;
  fileS1Id: string;
  importBatchId: string;
}

export const S3_TABLES = ["external_assessment_contents", "external_assessment_documents"] as const;

/** Tables that carry child data and are filtered by app_student_levels (direct or through a parent row). */
export const STUDENT_SCOPED_TABLES = [
  "students",
  "student_details",
  "enrollments",
  "branch_transfers",
  "student_assignments",
  "guardians",
  "guardian_relationships",
  "guardian_account_links",
  "consent_records",
  "consent_record_items",
  "data_subject_requests",
  "development_profile_domains",
  "student_profile_items",
  "student_profile_section_states",
  "prior_educational_assessments",
  "record_revisions",
  "external_assessments",
  "external_assessment_contents",
  "external_assessment_documents",
  "shared_recommendations",
  "student_documents",
  "timeline_events",
] as const;

/** Every 002 tenant table (data-model.md §2a). */
export const TENANT_TABLES_002 = [
  "student_org_settings",
  "students",
  "student_details",
  "student_profile_drafts",
  "enrollments",
  "branch_transfers",
  "student_assignments",
  "guardians",
  "guardian_relationships",
  "guardian_account_links",
  "sensitive_access_sessions",
  "student_view_marks",
  "development_profile_domains",
  "student_profile_items",
  "student_profile_section_states",
  "prior_educational_assessments",
  "record_revisions",
  "external_assessments",
  "external_assessment_contents",
  "external_assessment_documents",
  "shared_recommendations",
  "student_documents",
  "timeline_events",
  "consent_form_versions",
  "consent_records",
  "consent_record_items",
  "data_subject_requests",
  "consent_org_settings",
  "import_batches",
  "import_rows",
  "import_mapping_templates",
  "import_branch_locks",
  "in_app_notifications",
] as const;
export const PLATFORM_TABLES_002 = ["org_data_controls"] as const;
export const GLOBAL_TABLES_002 = ["development_domains", "source_categories", "consent_purposes"] as const;

async function membershipOf(admin: Kysely<DB>, orgId: string, userId: string): Promise<string> {
  const m = await admin
    .selectFrom("memberships")
    .select("id")
    .where("organization_id", "=", orgId)
    .where("user_id", "=", userId)
    .executeTakeFirstOrThrow();
  return m.id;
}

/** Adds the staff a child needs: lead/consulting/unassigned specialists, admin staff, parent, manager of branch B. */
export async function createStaff(admin: Kysely<DB>, org: OrgFixture, label: string): Promise<StaffFixture> {
  const leadSpecialistUserId = await createUser(admin, `${label}-lead-sp`);
  const leadSpecialistMembershipId = await addMember(admin, org.orgId, leadSpecialistUserId, [
    { role: "specialist", branchId: org.branchA },
  ]);
  const consultSpecialistUserId = await createUser(admin, `${label}-consult-sp`);
  const consultSpecialistMembershipId = await addMember(admin, org.orgId, consultSpecialistUserId, [
    { role: "specialist" },
  ]);
  const unassignedSpecialistUserId = await createUser(admin, `${label}-free-sp`);
  await addMember(admin, org.orgId, unassignedSpecialistUserId, [
    { role: "specialist", branchId: org.branchA },
  ]);
  const adminStaffUserId = await createUser(admin, `${label}-hc`);
  await addMember(admin, org.orgId, adminStaffUserId, [{ role: "admin_staff", branchId: org.branchA }]);
  const parentUserId = await createUser(admin, `${label}-parent`);
  const parentMembershipId = await addMember(admin, org.orgId, parentUserId, [
    { role: "parent", branchId: org.branchA },
  ]);
  const managerBUserId = await createUser(admin, `${label}-manager-b`);
  await addMember(admin, org.orgId, managerBUserId, [{ role: "branch_manager", branchId: org.branchB }]);
  const unassignedTeacherUserId = await createUser(admin, `${label}-free-teacher`);
  await addMember(admin, org.orgId, unassignedTeacherUserId, [{ role: "teacher", branchId: org.branchA }]);
  return {
    leadSpecialistUserId,
    leadSpecialistMembershipId,
    consultSpecialistUserId,
    consultSpecialistMembershipId,
    unassignedSpecialistUserId,
    adminStaffUserId,
    parentUserId,
    parentMembershipId,
    managerBUserId,
    teacherAMembershipId: await membershipOf(admin, org.orgId, org.teacherAUserId),
    unassignedTeacherUserId,
  };
}

const pseudonym = () =>
  Array.from({ length: 10 }, () => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[Math.floor(Math.random() * 32)]).join(
    "",
  );

/** Inserts a bare child (students + student_details + open enrollment) in the given branch. */
export async function insertStudent(
  admin: Kysely<DB>,
  org: OrgFixture,
  opts: { branchId?: string; label?: string; status?: "intake" | "active" | "paused" | "withdrawn" } = {},
): Promise<string> {
  const id = uuidv7();
  const branchId = opts.branchId ?? org.branchA;
  const name = `Trẻ ${opts.label ?? id.slice(-6)} (GIẢ LẬP)`;
  await admin
    .insertInto("students")
    .values({
      id,
      organization_id: org.orgId,
      student_code: `HS${id.slice(-8)}`,
      full_name: name,
      preferred_name: null,
      // R2-12 search key (same rule as students/core/normalize.ts): no diacritics, lower case.
      name_search: name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[đĐ]/g, "d")
        .toLowerCase(),
      birth_month: "2020-03-01",
      current_branch_id: branchId,
      enrollment_status: opts.status ?? "active",
      pseudonym_label: pseudonym(),
      is_synthetic: true,
      created_by: org.ownerUserId,
    })
    .execute();
  await admin
    .insertInto("student_details")
    .values({
      student_id: id,
      organization_id: org.orgId,
      date_of_birth: "2020-03-14",
      dob_precision: "day",
      gender: "unspecified",
      home_language: "Tiếng Việt",
      group_label: null,
      admin_note: null,
      updated_by: org.ownerUserId,
    })
    .execute();
  await admin
    .insertInto("enrollments")
    .values({
      id: uuidv7(),
      organization_id: org.orgId,
      student_id: id,
      branch_id: branchId,
      status: opts.status === "withdrawn" ? "withdrawn" : (opts.status ?? "active"),
      starts_on: "2025-09-01",
      created_by: org.ownerUserId,
    })
    .execute();
  return id;
}

export async function assign(
  admin: Kysely<DB>,
  org: OrgFixture,
  studentId: string,
  membershipId: string,
  careRole: "lead_teacher" | "teacher" | "lead_specialist" | "consulting_specialist",
): Promise<string> {
  const id = uuidv7();
  await admin
    .insertInto("student_assignments")
    .values({
      id,
      organization_id: org.orgId,
      student_id: studentId,
      membership_id: membershipId,
      care_role: careRole,
      starts_on: "2025-09-01",
      assigned_by: org.ownerUserId,
    })
    .execute();
  return id;
}

async function insertFile(
  admin: Kysely<DB>,
  org: OrgFixture,
  purpose: "student_document" | "import_source",
): Promise<string> {
  const id = uuidv7();
  await admin
    .insertInto("file_objects")
    .values({
      id,
      organization_id: org.orgId,
      storage_key: `org/${org.orgId}/${purpose}/${id}`,
      purpose,
      content_type: purpose === "import_source" ? "text/csv" : "application/pdf",
      size_bytes: 10,
      sha256: Buffer.alloc(32, 1),
      created_by: org.ownerUserId,
      scan_status: "clean",
      quarantined: false,
    })
    .execute();
  return id;
}

/**
 * One child in branch A with a row in EVERY 002 table (so RLS checks never pass vacuously): lead specialist,
 * consulting specialist and lead teacher assigned; verified guardian relationship with a verified parent link;
 * M1 + M2 granted; profile items (S2, S2F, essential safety note); verified external assessment with S3 content and
 * document; shared recommendation; timeline events; import batch + row; notification; draft; view mark.
 */
export async function createStudentWorld(
  admin: Kysely<DB>,
  org: OrgFixture,
  staff: StaffFixture,
): Promise<StudentWorld> {
  const studentId = await insertStudent(admin, org, { label: "Thế Giới" });
  await assign(admin, org, studentId, staff.leadSpecialistMembershipId, "lead_specialist");
  await assign(admin, org, studentId, staff.consultSpecialistMembershipId, "consulting_specialist");
  await assign(admin, org, studentId, staff.teacherAMembershipId, "lead_teacher");

  await admin
    .insertInto("student_org_settings")
    .values({ organization_id: org.orgId, updated_by: org.ownerUserId })
    .onConflict((oc) => oc.column("organization_id").doNothing())
    .execute();
  await admin
    .insertInto("consent_org_settings")
    .values({ organization_id: org.orgId, updated_by: org.ownerUserId })
    .onConflict((oc) => oc.column("organization_id").doNothing())
    .execute();
  await admin
    .insertInto("org_data_controls")
    .values({ organization_id: org.orgId, reason: "Mặc định giả lập (GIẢ LẬP)" })
    .onConflict((oc) => oc.column("organization_id").doNothing())
    .execute();

  const guardianId = uuidv7();
  await admin
    .insertInto("guardians")
    .values({
      id: guardianId,
      organization_id: org.orgId,
      full_name: "Phụ Huynh Thế Giới (GIẢ LẬP)",
      name_search: "phu huynh the gioi (gia lap)",
      phone_e164: `+849000${String(Math.floor(Math.random() * 1e5)).padStart(5, "0")}`,
      email: null,
      address: null,
      contact_note: null,
      created_by: org.ownerUserId,
    })
    .execute();
  const relationshipId = uuidv7();
  await admin
    .insertInto("guardian_relationships")
    .values({
      id: relationshipId,
      organization_id: org.orgId,
      student_id: studentId,
      guardian_id: guardianId,
      relation_type: "mother",
      has_consent_authority: true,
      may_be_contacted: true,
      is_primary_contact: true,
      verification_status: "verified",
      verified_by: org.ownerUserId,
      verified_at: new Date(),
      verification_method: "V1_IN_PERSON_ORIGINALS",
      evidence_types: sql`ARRAY['birth_certificate']::text[]`,
      recorded_by: org.ownerUserId,
    })
    .execute();
  const linkId = uuidv7();
  await admin
    .insertInto("guardian_account_links")
    .values({
      id: linkId,
      organization_id: org.orgId,
      relationship_id: relationshipId,
      membership_id: staff.parentMembershipId,
      status: "verified",
      created_by: org.ownerUserId,
      verified_by: org.ownerUserId,
      verified_at: new Date(),
      verification_method: "V1_IN_PERSON_ORIGINALS",
    })
    .execute();

  const formVersionId = uuidv7();
  await admin
    .insertInto("consent_form_versions")
    .values({
      id: formVersionId,
      organization_id: org.orgId,
      version_label: `MAU-${formVersionId.slice(-6)}`,
      body_text: "MẪU — CHƯA DUYỆT PHÁP LÝ (GIẢ LẬP)",
      purpose_versions: JSON.stringify([{ code: "M1_EDUCATION_RECORD", version: 1 }]),
      effective_from: "2025-01-01",
      created_by: org.ownerUserId,
    })
    .execute();
  const consentRecordId = uuidv7();
  await admin
    .insertInto("consent_records")
    .values({
      id: consentRecordId,
      organization_id: org.orgId,
      student_id: studentId,
      guardian_relationship_id: relationshipId,
      kind: "decision",
      form_version_id: formVersionId,
      method: "paper_signed",
      signed_on: "2025-09-01",
      recorded_by: org.ownerUserId,
    })
    .execute();
  await admin
    .insertInto("consent_record_items")
    .values(
      (["M1_EDUCATION_RECORD", "M2_HEALTH_RECORD", "M3_CHILD_PHOTO"] as const).map((code) => ({
        record_id: consentRecordId,
        organization_id: org.orgId,
        purpose_code: code,
        purpose_version: 1,
        decision: "granted" as const,
      })),
    )
    .execute();
  const dsrId = uuidv7();
  await admin
    .insertInto("data_subject_requests")
    .values({
      id: dsrId,
      organization_id: org.orgId,
      student_id: studentId,
      request_type: "access",
      requester_relationship_id: relationshipId,
      channel: "in_person",
      received_on: "2025-10-01",
      due_on: "2025-10-31",
      created_by: org.ownerUserId,
    })
    .execute();

  await admin
    .insertInto("development_profile_domains")
    .values({
      id: uuidv7(),
      organization_id: org.orgId,
      student_id: studentId,
      domain_code: "COMMUNICATION",
      data_state: "has_data",
      current_description: "Mô tả giả lập (GIẢ LẬP)",
      source_code: "N5_SPECIALIST_JUDGEMENT",
      recorded_on: "2025-10-01",
      updated_by: staff.leadSpecialistUserId,
    })
    .execute();
  const items = [
    { kind: "strength", category: null, content: "Thích xếp khối (GIẢ LẬP)", essential: false },
    {
      kind: "environment_factor",
      category: "family_context",
      content: "Bối cảnh gia đình (GIẢ LẬP)",
      essential: false,
    },
    { kind: "safety_note", category: null, content: "Lưu ý an toàn thiết yếu (GIẢ LẬP)", essential: true },
  ] as const;
  for (const it of items) {
    await admin
      .insertInto("student_profile_items")
      .values({
        id: uuidv7(),
        organization_id: org.orgId,
        student_id: studentId,
        kind: it.kind,
        content: it.content,
        category: it.category,
        details: JSON.stringify(it.kind === "safety_note" ? { hasHealthContent: false } : {}),
        source_code: "N3_TEACHER_OBSERVATION",
        essential_safety: it.essential,
        essential_safety_note: it.essential ? "Cần biết để giữ an toàn cho trẻ" : null,
        created_by: staff.leadSpecialistUserId,
      })
      .execute();
  }
  await admin
    .insertInto("student_profile_section_states")
    .values([
      { student_id: studentId, section_code: "strengths", organization_id: org.orgId, state: "has_data" },
      {
        student_id: studentId,
        section_code: "family_priorities",
        organization_id: org.orgId,
        state: "unknown",
      },
    ])
    .execute();

  const fileS3Id = await insertFile(admin, org, "student_document");
  const fileS1Id = await insertFile(admin, org, "student_document");
  const s3DocumentId = uuidv7();
  const s1DocumentId = uuidv7();
  await admin
    .insertInto("student_documents")
    .values([
      {
        id: s3DocumentId,
        organization_id: org.orgId,
        student_id: studentId,
        doc_type: "external_assessment",
        file_object_id: fileS3Id,
        display_name: "Phiếu khám (GIẢ LẬP).pdf",
        uploaded_by: staff.leadSpecialistUserId,
      },
      {
        id: s1DocumentId,
        organization_id: org.orgId,
        student_id: studentId,
        doc_type: "administrative",
        file_object_id: fileS1Id,
        display_name: "Giấy tờ hành chính (GIẢ LẬP).pdf",
        uploaded_by: org.ownerUserId,
      },
    ])
    .execute();
  await admin
    .insertInto("prior_educational_assessments")
    .values({
      id: uuidv7(),
      organization_id: org.orgId,
      student_id: studentId,
      assessor: "Người đánh giá (GIẢ LẬP)",
      assessed_on: "2025-05-01",
      summary: "Tóm tắt đánh giá giáo dục (GIẢ LẬP)",
      created_by: staff.leadSpecialistUserId,
    })
    .execute();
  await admin
    .insertInto("record_revisions")
    .values({
      id: uuidv7(),
      organization_id: org.orgId,
      student_id: studentId,
      target_type: "profile_item",
      target_id: uuidv7(),
      revision_no: 1,
      sensitivity: "S2",
      snapshot: JSON.stringify({ content: "Phiên bản 1 (GIẢ LẬP)" }),
      source_code: "N3_TEACHER_OBSERVATION",
      changed_by: staff.leadSpecialistUserId,
    })
    .execute();

  const assessmentId = uuidv7();
  await admin
    .insertInto("external_assessments")
    .values({
      id: assessmentId,
      organization_id: org.orgId,
      student_id: studentId,
      record_type: "developmental_assessment",
      facility_name: "Bệnh viện Mẫu (GIẢ LẬP)",
      facility_type: "hospital",
      examined_on: "2025-06-01",
      provided_by: "guardian",
      verification_status: "unverified",
      created_by: staff.leadSpecialistUserId,
    })
    .execute();
  await admin
    .insertInto("external_assessment_contents")
    .values({
      assessment_id: assessmentId,
      organization_id: org.orgId,
      student_id: studentId,
      verbatim_result: "Kết quả nguyên văn (GIẢ LẬP)",
      recommendations_original: "Khuyến nghị nguyên văn (GIẢ LẬP)",
    })
    .execute();
  await admin
    .insertInto("external_assessment_documents")
    .values({
      assessment_id: assessmentId,
      document_id: s3DocumentId,
      organization_id: org.orgId,
      student_id: studentId,
    })
    .execute();
  await admin
    .updateTable("external_assessments")
    .set({
      verification_status: "verified",
      verified_by: org.managerAUserId,
      verified_at: new Date(),
      verification_document_type: "original",
    })
    .where("id", "=", assessmentId)
    .execute();
  await admin
    .insertInto("shared_recommendations")
    .values({
      id: uuidv7(),
      organization_id: org.orgId,
      student_id: studentId,
      assessment_id: assessmentId,
      text: "Khuyến nghị cho giáo viên (GIẢ LẬP)",
      facility_name: "Bệnh viện Mẫu (GIẢ LẬP)",
      examined_on: "2025-06-01",
      source_version: 2,
      source_recommendations_sha256: Buffer.alloc(32, 7),
      confirmed_faithful_at: new Date(),
      shared_by: staff.leadSpecialistUserId,
    })
    .execute();
  await admin
    .insertInto("timeline_events")
    .values([
      {
        id: uuidv7(),
        organization_id: org.orgId,
        student_id: studentId,
        event_type: "student.enrollment.started",
        owner_feature: "002",
        occurred_on: "2025-09-01",
        sensitivity: "S0",
        source_code: "SYSTEM",
        actor_user_id: org.ownerUserId,
        summary_key: "student.enrollment.started",
      },
      {
        id: uuidv7(),
        organization_id: org.orgId,
        student_id: studentId,
        event_type: "student.assessment.verified",
        owner_feature: "002",
        occurred_on: "2025-06-02",
        sensitivity: "S3M",
        source_code: "SYSTEM",
        actor_user_id: org.managerAUserId,
        summary_key: "student.assessment.verified",
      },
    ])
    .execute();
  await admin
    .insertInto("enrollments")
    .values({
      id: uuidv7(),
      organization_id: org.orgId,
      student_id: studentId,
      branch_id: org.branchB,
      status: "active",
      starts_on: "2024-09-01",
      ends_on: "2025-08-31",
      end_reason_code: "transfer",
      created_by: org.ownerUserId,
    })
    .execute();
  await admin
    .insertInto("branch_transfers")
    .values({
      id: uuidv7(),
      organization_id: org.orgId,
      student_id: studentId,
      from_branch_id: org.branchA,
      to_branch_id: org.branchB,
      effective_on: "2026-12-31",
      reason_code: "family_moved",
      requested_by: org.managerAUserId,
    })
    .execute();
  await admin
    .insertInto("student_profile_drafts")
    .values({
      id: uuidv7(),
      organization_id: org.orgId,
      created_by: org.managerAUserId,
      payload: JSON.stringify({ fullName: "Nháp (GIẢ LẬP)" }),
    })
    .execute();
  await admin
    .insertInto("student_view_marks")
    .values({
      user_id: org.managerAUserId,
      student_id: studentId,
      section: "overview",
      organization_id: org.orgId,
    })
    .execute();
  const sessionBase = Date.now();
  await admin
    .insertInto("sensitive_access_sessions")
    .values({
      id: uuidv7(),
      organization_id: org.orgId,
      user_id: org.managerAUserId,
      student_id: studentId,
      active_role: "branch_manager",
      reason_code: "verify_record",
      note: "Kiểm tra hồ sơ giả lập",
      // One clock reading: two Date.now() calls could make the window exceed 30 minutes by 1 ms (flaky CHECK).
      started_at: new Date(sessionBase - 3600_000),
      expires_at: new Date(sessionBase - 1800_000),
      ended_at: new Date(sessionBase - 1800_000),
      end_reason: "expired",
    })
    .execute();
  await admin
    .insertInto("in_app_notifications")
    .values({
      id: uuidv7(),
      organization_id: org.orgId,
      user_id: org.managerAUserId,
      kind: "transfer.pending",
      ref_type: "branch_transfer",
      ref_id: uuidv7(),
    })
    .execute();

  const importBatchId = uuidv7();
  // Like a real batch, the fixture batch points at its source file row (Lane H, g); the blob itself is not stored,
  // so reading it answers a controlled 409 "Không còn tệp gốc…".
  const importSourceId = await insertFile(admin, org, "import_source");
  await admin
    .insertInto("import_batches")
    .values({
      id: importBatchId,
      source_file_id: importSourceId,
      organization_id: org.orgId,
      created_by: org.managerAUserId,
      file_sha256: Buffer.alloc(32, 3),
      file_format: "xlsx",
      status: "ready_for_review",
      row_count: 1,
    })
    .execute();
  await admin
    .insertInto("import_rows")
    .values({
      id: uuidv7(),
      organization_id: org.orgId,
      batch_id: importBatchId,
      row_number: 1,
      raw: JSON.stringify({ A: "Trẻ nhập (GIẢ LẬP)" }),
      status: "valid",
    })
    .execute();
  await admin
    .insertInto("import_mapping_templates")
    .values({
      id: uuidv7(),
      organization_id: org.orgId,
      name: `Mẫu ánh xạ ${importBatchId.slice(-6)}`,
      mapping: JSON.stringify({ A: "fullName" }),
      created_by: org.managerAUserId,
    })
    .execute();
  await admin
    .insertInto("import_branch_locks")
    .values({ branch_id: org.branchA, organization_id: org.orgId, batch_id: importBatchId })
    .onConflict((oc) => oc.column("branch_id").doNothing())
    .execute();

  return {
    studentId,
    guardianId,
    relationshipId,
    linkId,
    formVersionId,
    consentRecordId,
    dsrId,
    assessmentId,
    s3DocumentId,
    s1DocumentId,
    fileS3Id,
    fileS1Id,
    importBatchId,
  };
}

/** Opens a valid "access with reason" session directly (admin), bypassing the API (for DB-level tests). */
export async function openSensitiveSession(
  admin: Kysely<DB>,
  org: OrgFixture,
  userId: string,
  studentId: string,
  role: "owner" | "branch_manager" | "specialist",
  opts: { expired?: boolean } = {},
): Promise<string> {
  const id = uuidv7();
  await admin
    .updateTable("sensitive_access_sessions")
    .set({ ended_at: new Date(), end_reason: "switched_student" })
    .where("user_id", "=", userId)
    .where("ended_at", "is", null)
    .execute();
  const started = opts.expired ? new Date(Date.now() - 40 * 60_000) : new Date();
  await admin
    .insertInto("sensitive_access_sessions")
    .values({
      id,
      organization_id: org.orgId,
      user_id: userId,
      student_id: studentId,
      active_role: role,
      reason_code: "verify_record",
      note: "Kiểm tra hồ sơ giả lập",
      started_at: started,
      expires_at: new Date(started.getTime() + 30 * 60_000),
    })
    .execute();
  return id;
}

/**
 * T035 route matrix: one identifier per route resource kind (src/tenant-routes.ts ROUTE_RESOURCES_002) in `org`,
 * used as the "other organization" target. A lane adding a resource kind adds its row here.
 */
export interface CrossOrgResources {
  student: string;
  file: string;
  notification: string;
  export: string;
  draft: string;
  assignment: string;
  relationship: string;
  data_request: string;
  import_batch: string;
  import_template: string;
  external_assessment: string;
  shared_recommendation: string;
  document: string;
  profile_item: string;
  prior_assessment: string;
  transfer: string;
  guardian_link: string;
}

export async function crossOrgResources(admin: Kysely<DB>, org: OrgFixture): Promise<CrossOrgResources> {
  const student = await insertStudent(admin, org, { label: "Ma trận route" });
  const file = await insertFile(admin, org, "student_document");
  const notification = uuidv7();
  await admin
    .insertInto("in_app_notifications")
    .values({
      id: notification,
      organization_id: org.orgId,
      user_id: org.ownerUserId,
      kind: "file.scan_failed",
      ref_type: "file",
      ref_id: file,
    })
    .execute();
  const exportId = uuidv7();
  await admin
    .insertInto("data_exports")
    .values({
      id: exportId,
      organization_id: org.orgId,
      requested_by: org.ownerUserId,
      export_key: "org_admin",
      format: "csv",
      status: "ready",
      file_object_id: file,
      expires_at: new Date(Date.now() + 86_400_000),
    })
    .execute();
  const draft = uuidv7();
  await admin
    .insertInto("student_profile_drafts")
    .values({
      id: draft,
      organization_id: org.orgId,
      created_by: org.ownerUserId,
      payload: JSON.stringify({ fullName: "Nháp ma trận (GIẢ LẬP)" }),
    })
    .execute();
  const teacherMembership = await membershipOf(admin, org.orgId, org.teacherAUserId);
  const assignment = await assign(admin, org, student, teacherMembership, "teacher");
  // US3 (Lane B): an UNVERIFIED relationship (a cross-organization verify would change it) and an open data request.
  const relationship = await insertGuardianRelationship(admin, org.orgId, student, org.ownerUserId, {
    verified: false,
  });
  const dataRequest = uuidv7();
  await admin
    .insertInto("data_subject_requests")
    .values({
      id: dataRequest,
      organization_id: org.orgId,
      student_id: student,
      request_type: "access",
      requester_relationship_id: relationship,
      requester_verified: true,
      channel: "paper",
      received_on: "2026-11-20",
      due_on: "2026-12-20",
      created_by: org.ownerUserId,
    })
    .execute();
  // US7 (Lane D): a batch of the owner with one staged row, and a mapping template.
  const importBatch = uuidv7();
  const importBatchSource = await insertFile(admin, org, "import_source");
  await admin
    .insertInto("import_batches")
    .values({
      id: importBatch,
      source_file_id: importBatchSource,
      organization_id: org.orgId,
      created_by: org.ownerUserId,
      file_sha256: Buffer.alloc(32, 7),
      file_format: "csv",
      status: "ready_for_review",
      counts: "{}",
    })
    .execute();
  await admin
    .insertInto("import_rows")
    .values({
      id: uuidv7(),
      organization_id: org.orgId,
      batch_id: importBatch,
      row_number: 2,
      raw: JSON.stringify({ "0": "Ma trận (GIẢ LẬP)" }),
      status: "error",
    })
    .execute();
  const importTemplate = uuidv7();
  await admin
    .insertInto("import_mapping_templates")
    .values({
      id: importTemplate,
      organization_id: org.orgId,
      name: `Mẫu ma trận ${importTemplate.slice(-6)}`,
      mapping: JSON.stringify({ columns: [] }),
      created_by: org.ownerUserId,
    })
    .execute();
  // US4 (Lane C): a verified external assessment with content, a shared recommendation and an S1 document.
  const externalAssessment = uuidv7();
  await admin
    .insertInto("external_assessments")
    .values({
      id: externalAssessment,
      organization_id: org.orgId,
      student_id: student,
      record_type: "developmental_assessment",
      facility_name: "Phòng khám ma trận (GIẢ LẬP)",
      facility_type: "clinic",
      examined_on: "2025-06-01",
      provided_by: "guardian",
      created_by: org.ownerUserId,
    })
    .execute();
  await admin
    .insertInto("external_assessment_contents")
    .values({
      assessment_id: externalAssessment,
      organization_id: org.orgId,
      student_id: student,
      verbatim_result: "Kết quả ma trận (GIẢ LẬP)",
      recommendations_original: "Khuyến nghị ma trận (GIẢ LẬP)",
    })
    .execute();
  await admin
    .updateTable("external_assessments")
    .set({
      verification_status: "verified",
      verified_by: org.managerAUserId,
      verified_at: new Date(),
      verification_document_type: "original",
    })
    .where("id", "=", externalAssessment)
    .execute();
  const sharedRecommendation = uuidv7();
  await admin
    .insertInto("shared_recommendations")
    .values({
      id: sharedRecommendation,
      organization_id: org.orgId,
      student_id: student,
      assessment_id: externalAssessment,
      text: "Khuyến nghị chia sẻ ma trận (GIẢ LẬP)",
      facility_name: "Phòng khám ma trận (GIẢ LẬP)",
      examined_on: "2025-06-01",
      source_version: 1,
      source_recommendations_sha256: Buffer.alloc(32, 3),
      confirmed_faithful_at: new Date(),
      shared_by: org.ownerUserId,
    })
    .execute();
  const document = uuidv7();
  await admin
    .insertInto("student_documents")
    .values({
      id: document,
      organization_id: org.orgId,
      student_id: student,
      doc_type: "administrative",
      file_object_id: await insertFile(admin, org, "student_document"),
      display_name: "Giấy tờ ma trận (GIẢ LẬP)",
      uploaded_by: org.ownerUserId,
    })
    .execute();
  // US5 (Lane C): a safety note (S2) and a prior educational assessment.
  const profileItem = uuidv7();
  await admin
    .insertInto("student_profile_items")
    .values({
      id: profileItem,
      organization_id: org.orgId,
      student_id: student,
      kind: "safety_note",
      content: "Lưu ý ma trận (GIẢ LẬP)",
      source_code: "N5_SPECIALIST_JUDGEMENT",
    })
    .execute();
  const priorAssessment = uuidv7();
  await admin
    .insertInto("prior_educational_assessments")
    .values({
      id: priorAssessment,
      organization_id: org.orgId,
      student_id: student,
      assessor: "Trường cũ ma trận (GIẢ LẬP)",
      assessed_on: "2025-01-10",
      summary: "Tóm tắt ma trận (GIẢ LẬP)",
    })
    .execute();
  // US10 (Lane A2): a pending branch transfer of that child (branch A → B).
  const transfer = uuidv7();
  await admin
    .insertInto("branch_transfers")
    .values({
      id: transfer,
      organization_id: org.orgId,
      student_id: student,
      from_branch_id: org.branchA,
      to_branch_id: org.branchB,
      effective_on: "2026-12-20",
      reason_code: "family_moved",
      status: "pending",
      requested_by: org.ownerUserId,
      kept_assignment_ids: [],
      expires_at: new Date(Date.now() + 14 * 86400_000),
    })
    .execute();
  // US6 (Lane E): a PENDING parent account link (a cross-organization verify/reject/revoke would change it).
  const guardianLink = uuidv7();
  const ownerMembership = await membershipOf(admin, org.orgId, org.ownerUserId);
  await admin
    .insertInto("guardian_account_links")
    .values({
      id: guardianLink,
      organization_id: org.orgId,
      relationship_id: relationship,
      membership_id: ownerMembership,
      status: "pending",
      created_by: org.ownerUserId,
    })
    .execute();
  return {
    transfer,
    import_batch: importBatch,
    import_template: importTemplate,
    student,
    file,
    notification,
    export: exportId,
    draft,
    assignment,
    relationship,
    data_request: dataRequest,
    external_assessment: externalAssessment,
    shared_recommendation: sharedRecommendation,
    document,
    profile_item: profileItem,
    prior_assessment: priorAssessment,
    guardian_link: guardianLink,
  };
}

const RESOURCE_SNAPSHOT_TABLES = [
  "students",
  "student_profile_drafts",
  "student_assignments",
  "file_objects",
  "in_app_notifications",
  "data_exports",
  "guardian_relationships",
  "data_subject_requests",
  "import_batches",
  "import_rows",
  "import_mapping_templates",
  "external_assessments",
  "shared_recommendations",
  "student_documents",
  "sensitive_access_sessions",
  "student_profile_items",
  "development_profile_domains",
  "prior_educational_assessments",
  "record_revisions",
  "guardian_account_links",
] as const;

/** Serialized state of the route-resource rows of `orgId` (unchanged after cross-organization attempts). */
export async function resourceSnapshot(admin: Kysely<DB>, orgId: string): Promise<string> {
  const parts = await Promise.all(
    RESOURCE_SNAPSHOT_TABLES.map((t) =>
      admin
        .selectFrom(t)
        .selectAll()
        .where("organization_id", "=", orgId)
        .orderBy("id" as never)
        .execute(),
    ),
  );
  return JSON.stringify(parts);
}
