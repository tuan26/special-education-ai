# Data Model — 002 Hồ sơ trẻ và kết quả đánh giá

**Ngày:** 2026-12-03 · Nguồn: [spec.md](./spec.md) (Key Entities, FR, Clarifications lần 2 và lần 3 — founder FQ-1 → FQ-7), [research.md](./research.md)

Quy ước (giống [001 data-model](../001-foundation-auth-tenancy/data-model.md)):
- Bảng/cột tiếng Anh, `snake_case`. Khóa chính `id uuid` (**UUIDv7** sinh ở ứng dụng — ID ổn định cho 003–010).
- `timestamptz` UTC; mọi bảng có `created_at`; bảng sửa được có `updated_at`, `version int` (khóa lạc quan).
- **RLS tenant** = `ENABLE` + `FORCE ROW LEVEL SECURITY`, chủ sở hữu `app_owner`; policy cơ sở
  `organization_id = app_current_org()` cho `USING` và `WITH CHECK`. **RLS trẻ (Sx)** = RLS tenant **AND**
  `'<Sx>' = ANY(app_student_levels(student_id))` (§3). Cột `sensitivity` = mức áp dụng cho dòng đó.
- Không xóa cứng dữ liệu lịch sử; "kết thúc" = cột `ended_at`/`status`. Ngoại lệ: FR-063 (hoàn tác lô 48 giờ),
  FR-064 (hồ sơ tạo nhầm 7 ngày) — chỉ qua hàm service có audit.
- Cờ `is_synthetic` trên `students` (bắt buộc true trong tổ chức giả lập). Mọi dữ liệu con kế thừa qua `student_id`.
- Module sở hữu ghi trong ngoặc. Module khác chỉ dùng interface công khai (contracts/internal-interfaces.md).

---

## 1. Sơ đồ quan hệ (rút gọn)

```mermaid
erDiagram
  students ||--|| student_details : "S1"
  students ||--o{ enrollments : has
  students ||--o{ branch_transfers : has
  students ||--o{ student_assignments : "nguồn quyền GV/CG"
  students ||--o{ guardian_relationships : has
  guardians ||--o{ guardian_relationships : has
  guardian_relationships ||--o{ guardian_account_links : "nguồn quyền PH"
  memberships ||--o{ guardian_account_links : "001"
  memberships ||--o{ student_assignments : "001"
  students ||--o{ consent_records : has
  consent_records ||--|{ consent_record_items : contains
  guardian_relationships ||--o{ consent_records : "người cho đồng ý"
  students ||--o{ data_subject_requests : has
  students ||--o{ development_profile_domains : has
  students ||--o{ student_profile_items : has
  students ||--o{ student_profile_section_states : has
  students ||--o{ prior_educational_assessments : has
  students ||--o{ external_assessments : has
  external_assessments ||--|| external_assessment_contents : "S3"
  external_assessments ||--o{ shared_recommendations : "chia sẻ GV"
  students ||--o{ student_documents : has
  file_objects ||--o{ student_documents : "001"
  students ||--o{ timeline_events : has
  students ||--o{ sensitive_access_sessions : has
  import_batches ||--o{ import_rows : stages
  import_rows |o--o| students : "tạo/bổ sung"
```

## 2. Bảng

### 2.1 Danh mục toàn hệ thống (lớp `global`, chỉ đọc với role ứng dụng, seed trong migration)

**`development_domains` (students)** — contract 002↔003 (R2-20)

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| code | text | PK, `^[A-Z_]{3,40}$`; 9 mã: `COMMUNICATION`, `SOCIAL_INTERACTION`, `PLAY_ENGAGEMENT`, `SELF_CARE`, `MOTOR`, `LEARNING_SKILLS`, `EMOTION_REGULATION`, `ADAPTIVE`, `SENSORY` |
| name_vi | text | tên tiếng Việt FR-038 |
| sort_order | smallint | |
| status | text | `active` \| `retired`; mã không tái sử dụng |

**`source_categories` (students)** — FR-042

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| code | text | PK: `N1_EXTERNAL_PROFESSIONAL`, `N2_EDUCATIONAL_ASSESSMENT`, `N3_TEACHER_OBSERVATION`, `N4_PARENT_REPORTED`, `N5_SPECIALIST_JUDGEMENT`, `N6_AI_SUGGESTED`, `SYSTEM` |
| name_vi | text | |
| locked | boolean | true cho `N6_AI_SUGGESTED` (không chọn thủ công ở 002) |
| manual_selectable | boolean | false cho `N1_*` (chỉ nội dung lấy từ hồ sơ khám), `N6_*`, `SYSTEM` |

**`consent_purposes` (consent)** — FR-015

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| code | text | `M1_EDUCATION_RECORD`, `M2_HEALTH_RECORD`, `M3_CHILD_PHOTO`, `M4_GUARDIAN_ONLINE_SHARING`, `M5_AI_PROCESSING` |
| version | int | PK `(code, version)` |
| title_vi, description_vi | text | nội dung mẫu "MẪU — CHƯA DUYỆT PHÁP LÝ" tới khi NB-03 cung cấp |
| legal_status | text | `sample` \| `approved` (chỉ đổi qua migration sau NB-03) |
| is_ai_processing | boolean | true cho M5 (FR-017a) |
| effective_from | date | |

### 2.2 Trẻ và vòng đời (students)

**`student_org_settings`** — RLS tenant; ghi: owner

`organization_id PK`, `code_prefix text default 'HS'` (1–6 ký tự `[A-Z0-9]`), `code_padding smallint default 5` (3–8),
`next_code_seq int default 1`, `second_verifier_required boolean default true` (FR-035; tắt có audit), `version`, `updated_at`, `updated_by`.

**`students`** — RLS trẻ **S0** (đọc); ghi theo service + `WITH CHECK` S1

| Cột | Kiểu | Ràng buộc / ghi chú |
|---|---|---|
| id | uuid | PK (UUIDv7) — định danh ổn định duy nhất dùng trong URL/API/feature sau |
| organization_id | uuid | FK organizations, NOT NULL |
| student_code | text | UNIQUE `(organization_id, student_code)`, 1–32 ký tự; không dùng trong URL (FR-002) |
| full_name | text | 1–120 ký tự, NFC |
| preferred_name | text | tùy chọn, ≤ 60 |
| name_search | text | chuẩn hóa không dấu (R2-12); index `(organization_id, name_search)` |
| birth_month | date | ngày 1 của tháng sinh — đủ tính tuổi cho S0 mà không lộ ngày sinh đầy đủ |
| current_branch_id | uuid | FK branches, NOT NULL |
| enrollment_status | enum `enrollment_status` | `intake` (Đang tiếp nhận) \| `active` (Đang học) \| `paused` (Tạm nghỉ) \| `withdrawn` (Đã nghỉ) \| `merged` (Đã gộp, chỉ đọc) |
| merged_into_id | uuid | FK students; NOT NULL ⇔ `enrollment_status = merged` (CHECK) |
| photo_file_id | uuid | FK file_objects; chỉ đặt khi M3 `granted` (service) |
| pseudonym_label | text | UNIQUE trong tổ chức, 10 ký tự ngẫu nhiên base32 — "nhãn bí danh cho AI" (FR-017a), không suy ra danh tính |
| is_synthetic | boolean | NOT NULL; trigger `students_real_data_guard` (R2-17) |
| import_batch_id, import_row_id | uuid | FK imports; `import_row_id` UNIQUE (idempotent, FR-060) |
| created_by | uuid | FK users |
| version, created_at, updated_at | | |

Chuyển trạng thái (FR-003, FR-007, FR-008): `intake → active` (cần M1 `granted` + ≥ 1 người giám hộ, FR-010, FR-017) ·
`active ⇄ paused` · `intake|active|paused → withdrawn` · `withdrawn → intake|active` (mở lại) · `* → merged` (chỉ qua gộp,
không quay lại). Mỗi lần đổi: dòng mới trong `enrollments` hoặc cập nhật đoạn hiện hành + sự kiện dòng thời gian + audit.

**`student_details`** — RLS trẻ **S1**

`student_id uuid PK FK students`, `organization_id`, `date_of_birth date NOT NULL` (không ở tương lai; CHECK
`date_of_birth <= current_date`), `dob_precision text` `day|month` (khi `month`: ngày = 01), `gender text`
`female|male|other|unspecified` (tùy chọn), `home_language text` ≤ 60, `group_label text` ≤ 60 (nhãn lớp tới khi có 011),
`admin_note text` ≤ 1.000, `version`, `updated_at`, `updated_by`.

**`student_profile_drafts`** — RLS tenant **AND** `created_by = app_current_user()`

`id`, `organization_id`, `created_by`, `payload jsonb` (chỉ trường S0–S1 của luồng tạo + người giám hộ; kiểm tra Zod),
`updated_at`, `expires_at` (= `updated_at + 7 ngày`, FR-082a). Không cấp mã; job `students.purge_drafts` xóa khi hết hạn.

**`enrollments`** — RLS trẻ **S1** (FR-004)

`id`, `organization_id`, `student_id`, `branch_id`, `status enrollment_status` (không có `merged`), `starts_on date`,
`ends_on date` (NULL = đoạn hiện hành), `end_reason_code text` (`transfer|withdrawn|paused|reopened|merged|correction`),
`end_reason_note` ≤ 300, `created_by`, `created_at`. UNIQUE một phần `(student_id) WHERE ends_on IS NULL`.
Không xóa đoạn cũ.

**`branch_transfers`** — RLS trẻ **S1** (FR-078 → FR-080)

`id`, `organization_id`, `student_id`, `from_branch_id`, `to_branch_id` (≠ from; chi nhánh đích `active`),
`effective_on date`, `reason_code`, `reason_note` ≤ 300, `status` `pending|accepted|rejected|expired|cancelled|applied`,
`requested_by`, `decided_by`, `decided_at`, `kept_assignment_ids uuid[]`, `expires_at` (= `created_at + 14 ngày`),
`created_at`. UNIQUE một phần `(student_id) WHERE status = 'pending'`.

**`student_assignments`** — RLS trẻ **S0** (người phụ trách là S0); ghi: owner/QL CN (FR-021 → FR-023)

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| id, organization_id, student_id | | |
| membership_id | uuid | FK memberships; phải có vai trò `teacher` (cho `lead_teacher`/`teacher`) hoặc `specialist` (cho `lead_specialist`/`consulting_specialist`) **đang hiệu lực** bao phủ chi nhánh của trẻ (service; hàm quyền kiểm lại mỗi lần đọc) |
| care_role | enum `care_role` | `lead_teacher` \| `teacher` \| `lead_specialist` \| `consulting_specialist` |
| starts_on | date | |
| ends_on | date | NULL = đang hiệu lực |
| assigned_by, ended_by | uuid | |
| end_reason_code | text | `manual\|membership_deactivated\|role_revoked\|transferred\|withdrawn` |
| created_at | | |

UNIQUE một phần `(student_id) WHERE care_role = 'lead_specialist' AND ends_on IS NULL` và tương tự `lead_teacher`
(Clarification lần 2). Không xóa dòng (FR-023).

### 2.3 Người giám hộ (students)

**`guardians`** — RLS tenant **AND** `app_guardian_visible(id)` (có quan hệ với ít nhất một trẻ mà người xem có **S1**)

`id`, `organization_id`, `full_name` (1–120), `name_search`, `phone_e164 text` (`^\+84\d{9,10}$`), `email text`
(chữ thường, tùy chọn), `address text` ≤ 300, `contact_note text` ≤ 300, `import_batch_id`, `import_row_id`,
`created_by`, `version`, timestamps. Index `(organization_id, phone_e164)`. Tra cứu ngoài phạm vi chỉ qua
`guardians_exist_in_org(phone_e164, email) → boolean` (FR-011).

**`guardian_relationships`** — RLS trẻ **S1**; đọc thêm cho phụ huynh qua liên kết của chính họ (FR-012, FR-027a)

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| id, organization_id, student_id, guardian_id | | UNIQUE `(student_id, guardian_id) WHERE status <> 'ended'` |
| relation_type | text | `mother\|father\|grandparent\|sibling\|legal_guardian\|other_caregiver` |
| has_consent_authority | boolean | người đại diện theo pháp luật |
| may_be_contacted | boolean | |
| is_primary_contact | boolean | UNIQUE một phần `(student_id) WHERE is_primary_contact AND status = 'active'` |
| status | text | `active` (Hiệu lực) \| `restricted` (Hạn chế) \| `ended` (Đã kết thúc) |
| restriction_reason_code | text | khi `restricted`; ghi chú ≤ 200, không chi tiết vụ việc |
| starts_on, ends_on | date | |
| verification_status | text | `unverified` (mặc định, kể cả nhập Excel) \| `verified` |
| verified_by, verified_at | | người xác minh: owner hoặc QL CN của chi nhánh trẻ |
| verification_method | text | `V1_IN_PERSON_ORIGINALS` \| `V2_PRIOR_ENROLLMENT_RECORDS` (V2 chỉ khi `org_data_controls.guardian_v2_enabled`) |
| evidence_types | text[] | mã **loại** giấy tờ (`birth_certificate`, `guardianship_decision`, `guardian_id_document`, `other`); **không** số giấy tờ, **không** bản sao (FR-027) |
| verification_note | text | ≤ 300 |
| recorded_by | uuid | |
| import_batch_id, import_row_id | uuid | |
| version, timestamps | | |

Trigger `guardian_relationship_reverify`: đổi `relation_type` hoặc `has_consent_authority` khi `verified` → `unverified`,
xóa trường xác minh, đặt mọi liên kết `verified` của quan hệ về `pending` (FR-028). Đổi sang `restricted|ended` → liên kết
`revoked` (FR-013, FR-028).

**`guardian_account_links`** — RLS tenant **AND** (`'S1' = ANY(levels)` **OR** membership của link thuộc `app_current_user()`)

`id`, `organization_id`, `relationship_id` FK, `membership_id` FK (vai trò `parent` trong tổ chức),
`status` `pending|verified|rejected|revoked`, `created_by`, `verified_by` (≠ user của membership — trigger),
`verified_at`, `verification_method`, `evidence_types text[]`, `decision_note` ≤ 300, `revoked_at`, `revoked_by`,
`revoke_reason_code` (`relationship_ended|relationship_restricted|guardian_request|student_withdrawn|student_merged|account_deactivated|relationship_changed|manual`),
timestamps. UNIQUE một phần `(relationship_id, membership_id) WHERE status IN ('pending','verified')`.
`verified` chỉ khi quan hệ `verified` + `active` (service + trigger). Là nguồn quyền **P0** cho Phụ huynh.

### 2.4 Đồng ý và yêu cầu dữ liệu (consent)

**`consent_form_versions`** — RLS tenant (đọc: mọi vai trò quản lý; ghi: owner)

`id`, `organization_id`, `version_label` (≤ 40, UNIQUE trong tổ chức), `body_text` ≤ 20.000, `purpose_versions jsonb`
(`[{code, version}]`), `is_sample boolean` (true → hiển thị "MẪU — CHƯA DUYỆT PHÁP LÝ"), `effective_from date`,
`superseded_at`, `created_by`, `created_at`.

**`consent_records`** — RLS trẻ **S1**; **bất biến** (trigger chặn UPDATE/DELETE)

`id`, `organization_id`, `student_id`, `guardian_relationship_id` (quan hệ `active` + `has_consent_authority` +
`verified` — trigger `consent_records_guard` qua `students_relationship_can_consent()`), `kind` `decision|withdrawal`,
`form_version_id` FK, `method` `paper_signed|in_person_minutes|other_recorded`, `signed_on date`, `recorded_by`,
`scan_document_id` FK student_documents (loại `consent_form`, tùy chọn), `note` ≤ 300, `created_at`.

**`consent_record_items`** — RLS tenant + theo `consent_records` (cùng mức S1); bất biến

`record_id` FK, `organization_id`, `purpose_code`, `purpose_version`, `decision` `granted|refused|withdrawn`.
PK `(record_id, purpose_code)`. CHECK: `withdrawn` chỉ trong record `kind = withdrawal`; không có ô "đồng ý tất cả" (mỗi mục một dòng).

Trạng thái hiệu lực (tính khi đọc): `consent_purpose_state(student_id, purpose_code) → granted|refused|withdrawn|conflict|none`
+ `form_version_id` mới nhất (R2-05, FR-019, FR-020).

**`data_subject_requests`** — RLS trẻ **S1** **AND** vai trò ∈ {owner, branch_manager, admin_staff} (FR-018a)

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| id, organization_id, student_id | | |
| request_type | text | `access\|rectification\|export\|erasure\|withdrawal_followup` (loại cuối do hệ thống tạo) |
| requester_relationship_id | uuid | FK guardian_relationships; NULL chỉ với `withdrawal_followup` |
| requester_verified | boolean | false → trạng thái `verifying_requester`, không cung cấp dữ liệu |
| channel | text | `in_person\|paper\|phone\|email\|system` |
| received_on | date | |
| due_on | date | = `received_on + consent_org_settings.dsr_due_days` (mặc định 30; chờ NB-03) |
| assignee_user_id | uuid | người xử lý được giao |
| status | text | `new → verifying_requester → in_progress → completed \| rejected`; `rejected` cần `resolution_note` |
| related_purpose_code | text | với `withdrawal_followup` |
| resolution_note | text | ≤ 1.000, không chứa nội dung hồ sơ |
| runbook_step | text | `R1`…`R6` + bước |
| closed_by, closed_at | | chỉ owner/QL CN đóng |
| version, timestamps | | |

Index `(organization_id, status, due_on)` cho danh sách việc (≤ 7 ngày tới hạn, quá hạn).

**`consent_org_settings`** — RLS tenant; ghi: owner. `organization_id PK`, `dsr_due_days smallint default 30` (1–90),
`dsr_warning_days smallint default 7`, `updated_by`, `updated_at`.

**`org_data_controls`** — lớp `platform` (R2-17)

`organization_id PK`, `real_data_enabled boolean default false`, `guardian_v2_enabled boolean default false`,
`bulk_verification_enabled boolean default false`, `reason text` (bắt buộc khi đổi), `updated_by`, `updated_at`.
Policy: `app_user`/`app_job` SELECT dòng `organization_id = app_current_org()`; `app_platform` SELECT/INSERT/UPDATE.
Không dòng = mọi khóa tắt (fail-closed).

### 2.5 Quyền nhạy cảm (students)

**`sensitive_access_sessions`** — RLS tenant **AND** (`user_id = app_current_user()` **OR** vai trò `owner` đọc toàn bộ).
INSERT (`WITH CHECK`, FQ-2 — lý do không tạo quyền): `user_id = app_current_user()` **AND** `active_role = app_current_role()`
**AND** `'S3M' = ANY(app_student_levels(student_id))` **AND** (`active_role IN ('owner','branch_manager')` **OR** người dùng có
phân công `consulting_specialist` hiệu lực với trẻ). Người thiếu điều kiện không tạo được phiên dù gửi lý do.

`id`, `organization_id`, `user_id`, `student_id`, `active_role` (`owner|branch_manager|specialist`), `reason_code`
`verify_record|data_request|complaint_or_safety|coordination_no_specialist|full_export`, `note` (10–200 ký tự),
`dsr_id` (bắt buộc khi `data_request`), `started_at`, `expires_at` (= `started_at + 30 phút`), `ended_at`, `end_reason`
(`left|expired|switched_student|logout`). UNIQUE một phần `(user_id) WHERE ended_at IS NULL` (một phiên đang mở/người).
Hiệu lực khi `ended_at IS NULL AND now() < expires_at`.

**`student_view_marks`** — RLS tenant **AND** `user_id = app_current_user()`. PK `(user_id, student_id, section)`,
`organization_id`, `last_logged_at`. Gộp nhật ký xem S1–S2 15 phút (FR-075).

### 2.6 Hồ sơ giáo dục (students) — FR-038 → FR-044, FR-047

**`development_profile_domains`** — RLS trẻ **S2**

`id`, `organization_id`, `student_id`, `domain_code` FK development_domains (UNIQUE `(student_id, domain_code)`),
`data_state` `has_data|unknown|not_assessed|no_data` (mặc định `no_data`, FR-043), `current_description` ≤ 2.000,
`does_well` ≤ 1.000, `difficulties` ≤ 1.000, `source_code` FK source_categories (NOT NULL khi `has_data`; không
`N1_*`, không `N6_*`), `recorded_on date`, `updated_by`, `version`, timestamps. Ghi: Chuyên gia phụ trách (FR-044).

**`student_profile_items`** — RLS trẻ theo `sensitivity` (R2-07)

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| id, organization_id, student_id | | |
| kind | text | `strength\|interest\|motivator\|support_need\|safety_note\|helpful_support\|applied_approach\|environment_factor\|family_priority\|milestone` |
| content | text | 1–500 ký tự (milestone: 1 câu ≤ 200) |
| domain_code | text | FK development_domains, tùy chọn |
| category | text | theo `kind`: interest `object\|activity\|character_topic\|sensory\|other`; support_need `communication\|sensory\|behavior\|motor\|learning\|daily_living\|safety_health`; motivator `preferred_item_activity\|praise_interaction\|choice\|advance_notice_visual\|other`; environment_factor `family_context\|home_routine\|home_language\|triggers`; applied_approach nơi áp dụng `center\|elsewhere\|home` |
| details | jsonb | khóa cho phép theo `kind` (CHECK `details ?& …` + Zod): interest `{level: very_much\|likes, usedAsReward}`; applied_approach `{period, resultNote}`; helpful_support `{context, supportNeedId?}`; family_priority `{rank, statedByRelationshipId}`; safety_note `{hasHealthContent}`; support_need `{helpfulSupportIds[]}` |
| shared_with_teachers | boolean | chỉ có ý nghĩa với `family_priority` (mặc định false; Clarification lần 2) |
| sensitivity | text | **GENERATED STORED**: `S2F` khi (`kind='environment_factor'` AND `category IN ('family_context','home_routine')`) OR (`kind='family_priority'` AND NOT `shared_with_teachers`); còn lại `S2` |
| source_code | text | FK source_categories, NOT NULL; `manual_selectable` (FR-042) |
| status | text | `active\|ended` (không xóa cứng, FR-041) |
| occurred_on | date | milestone: ngày xảy ra; khác `created_at` khi nhập bù (US8-4) |
| recorded_on | date | |
| essential_safety | boolean | mặc định false; chỉ được true khi `kind = 'safety_note'` (CHECK); đặt/bỏ bởi Chuyên gia phụ trách, QL chi nhánh, Chủ TT — FR-018c nhóm 1 |
| essential_safety_note | text | 10–300 ký tự, bắt buộc khi `essential_safety`; lý do đánh dấu, không chứa nội dung hồ sơ; **không** đưa vào audit (audit chỉ ghi action + ID, FR-076) |
| consent_review_status | text | `none\|needs_review\|basis_confirmed\|closed_hidden` (mặc định `none`); thay cờ `needs_consent_review` cũ. Đặt `needs_review` khi mục đích liên quan bị rút (FR-018c) |
| consent_review_owner_id | uuid | người chịu trách nhiệm xem xét (mặc định QL chi nhánh của trẻ); NOT NULL khi `needs_review`/`basis_confirmed` |
| safety_basis_confirmed_by, safety_basis_confirmed_at | uuid, timestamptz | người xác nhận căn cứ xử lý; NOT NULL khi `basis_confirmed` |
| safety_basis_note | text | 10–300 ký tự, không chứa nội dung hồ sơ; bắt buộc khi `basis_confirmed` (danh mục căn cứ chính thức chờ NB-03) |
| created_by, updated_by, version, timestamps | | |
| import_row_id | uuid | UNIQUE khi có |

Index `(organization_id, student_id, kind, status)`.

**`student_profile_section_states`** — RLS trẻ theo `sensitivity` (`S2F` cho `environment_family`, còn lại `S2`)

PK `(student_id, section_code)`, `organization_id`, `section_code` (`strengths|interests|motivators|support_needs|safety_notes|helpful_supports|applied_approaches|environment_factors|family_priorities`),
`state` `has_data|unknown|not_assessed|no_data|none_confirmed` (`none_confirmed` chỉ cho `safety_notes` — "Không có lưu ý",
FR-043), `confirmed_by`, `updated_at`.

**`prior_educational_assessments`** — RLS trẻ **S2**; bất biến sau khi lưu (FR-038a)

`id`, `organization_id`, `student_id`, `assessor` ≤ 200, `assessed_on date`, `tool_name` ≤ 120 (chỉ tên),
`summary` ≤ 4.000, `is_verbatim boolean`, `source_code` = `N2_EDUCATIONAL_ASSESSMENT` (CHECK), `document_id` FK student_documents
(loại `prior_education_record`), `corrects_id` FK self, `correction_reason` (bắt buộc khi `corrects_id`), `created_by`, `created_at`.

**`record_revisions`** — RLS trẻ theo `sensitivity`; append-only (trigger chặn UPDATE/DELETE)

`id`, `organization_id`, `student_id`, `target_type` (`development_domain|profile_item|shared_recommendation`),
`target_id`, `revision_no int` (UNIQUE `(target_type, target_id, revision_no)`), `sensitivity`, `snapshot jsonb`,
`source_code`, `changed_by`, `changed_at`. Snapshot chỉ trường nghiệp vụ, không chứa dữ liệu S3.

### 2.7 Hồ sơ khám từ cơ sở bên ngoài (students) — FR-031 → FR-037, FR-033c

**`external_assessments`** — RLS trẻ **S3M**

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| id, organization_id, student_id | | |
| record_type | text | `diagnosis\|developmental_assessment\|specialty_assessment\|other` |
| specialty | text | `language\|motor\|hearing\|vision\|other` (khi `specialty_assessment`) |
| facility_name | text | 1–200 (văn bản tự do, gợi ý từ tên đã dùng) |
| facility_type | text | `hospital\|clinic\|assessment_center\|other` |
| examined_on | date | ≤ hôm nay |
| provided_by | text | `guardian\|facility_direct`; CHECK `record_type <> 'diagnosis' OR provided_by = 'guardian'` (Hiến chương I, FR-031) |
| verification_status | text | `unverified\|verified\|unverifiable\|superseded` |
| verified_by, verified_at | | `verified_by <> created_by` khi `second_verifier_required` (trigger) |
| verification_document_type | text | `original\|certified_copy` |
| verification_note | text | ≤ 300 |
| corrects_id | uuid | FK self (bản đính chính), `correction_reason` bắt buộc |
| superseded_by_id | uuid | FK self |
| created_by, created_at, updated_at, version | | |

**`external_assessment_contents`** — RLS trẻ **S3**; trigger `ea_contents_immutable` chặn UPDATE khi bản ghi cha `verified|superseded`

`assessment_id PK FK`, `organization_id`, `student_id`, `verbatim_result` (≤ 20.000, nguyên văn), `is_partial_transcription boolean`,
`recommendations_original` ≤ 8.000, `tool_name` ≤ 120 (chỉ tên), `classification_code` ≤ 40 (chỉ khi tài liệu ghi),
`center_specialist_note` ≤ 2.000 (nhãn "Nhận xét của chuyên gia trung tâm", FR-032).

**`external_assessment_documents`** — RLS trẻ **S3**: `assessment_id`, `document_id` FK student_documents (loại S3), PK cặp.

**`shared_recommendations`** — RLS trẻ **S2** (Giáo viên được phân công đọc) — FR-033c

`id`, `organization_id`, `student_id`, `assessment_id` FK (phải `verified` lúc chia sẻ), `text` (1–1.000), `facility_name`,
`source_version int` NOT NULL (= `external_assessments.version` lúc chia sẻ), `source_recommendations_sha256 bytea` NOT NULL
(băm `external_assessment_contents.recommendations_original` lúc chia sẻ), `confirmed_faithful_at` NOT NULL (Chuyên gia phụ trách
xác nhận câu chữ không làm sai lệch nội dung chuyên môn — FQ-7; đặt lại mỗi lần sửa),
`examined_on` (sao chép để hiển thị "Theo [cơ sở], ngày …" mà không đọc S3M), `shared_by` (Chuyên gia phụ trách),
`shared_at`, `revoked_at`, `revoked_by`, `revoked_reason` (`manual|source_corrected|source_superseded|consent_withdrawn`),
`version`, `updated_at`. UNIQUE một phần `(assessment_id) WHERE revoked_at IS NULL`.

### 2.8 Tài liệu (students) — FR-050 → FR-055

**`student_documents`** — RLS trẻ theo `sensitivity`

`id`, `organization_id`, `student_id`, `doc_type` `external_assessment|other_medical|consent_form|prior_education_record|child_work|administrative|student_photo`,
`sensitivity` **GENERATED**: `S3` (external_assessment, other_medical), `S2` (prior_education_record, child_work),
`S1` (consent_form, administrative), `S0` (student_photo — ẩn khi M3 không `granted`, kiểm ở service),
`file_object_id` FK file_objects, `display_name` ≤ 120 (tên gốc đã làm sạch; chỉ hiển thị trong ứng dụng),
`uploaded_by`, `deleted_at`, `deleted_by`, `delete_reason` ≤ 200, `created_at`.
Không có loại giấy tờ tùy thân (FR-050). Xóa = mềm; không xóa khi là căn cứ hồ sơ khám đang hiệu lực (FR-053).

**Mở rộng `file_objects` (platform, 001)**: thêm `scan_status text NOT NULL default 'not_required'`
(`not_required|pending|clean|infected|failed` — FQ-5; `failed` = lỗi/timeout, "chưa xác nhận an toàn"), `scanned_at`,
`scan_attempts int`, `quarantined boolean` (true tới khi `clean`; khóa lưu trữ `org/{orgId}/quarantine/{uuid}`); mở rộng CHECK `purpose` thêm `student_document`,
`student_photo`, `import_source`, `import_error_report`, `student_bundle_export`. Chỉ `clean` (hoặc `not_required` của mục đích 001) được đọc nội dung, cấp liên kết tải, xử lý ảnh
hay nhập (FR-051a); `pending|failed|infected` bị chặn ở `canRead` và ở job.

### 2.9 Dòng thời gian (students) — FR-045 → FR-049

**`timeline_events`** — RLS trẻ theo `sensitivity`; append-only

`id`, `organization_id`, `student_id`, `event_type` (đã đăng ký, dạng `<feature>.<noun>.<verb>`, ví dụ
`student.enrollment.started`, `student.assessment.verified`; 004 đăng ký `assessment.*`, `plan.*`…), `owner_feature`
(`002`…), `occurred_on date`, `recorded_at timestamptz`, `sensitivity` (`S0|S1|S2|S2F|S3M`; **không** `S3` — tóm tắt
không chứa nội dung S3), `source_code`, `actor_user_id`, `summary_key` + `summary_params jsonb` (mẫu cố định, không
văn bản tự do của S3), `ref_type`, `ref_id`, `domain_code` (tùy chọn). Index `(student_id, occurred_on DESC)`.
Sự kiện đồng ý = `S1` (chỉ quản lý thấy, FR-046).

### 2.10 Nhập dữ liệu (imports) — FR-056 → FR-063a

**`import_batches`** — RLS tenant **AND** (`created_by = app_current_user()` OR vai trò `owner`)

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| id, organization_id | | |
| created_by | uuid | |
| source_file_id | uuid | FK file_objects (purpose `import_source`); xóa nội dung ≤ 7 ngày / khi hủy |
| file_sha256 | bytea | nhận diện tệp đã nhập |
| file_format | text | `xlsx\|csv` |
| csv_encoding, csv_delimiter | text | `utf-8\|windows-1258`, `,` `;` `\t` |
| sheet_name | text | |
| status | text | `checking\|ready_for_review\|importing\|completed\|partially_completed\|failed\|cancelled\|undone` |
| mapping | jsonb | `{column → field}`, nguồn cho cột S2, định dạng ngày cho cả cột |
| mapping_template_id | uuid | FK |
| mapping_confirmed_at | timestamptz | |
| row_count | int | ≤ 5.000 |
| counts | jsonb | `{valid, warning, error, duplicate, created, filled, skipped, failed}` |
| failure_code | text | `file_rejected_macro\|file_too_large\|zip_limits\|malware\|unreadable\|too_many_rows\|real_data_locked\|…` |
| confirmed_at, completed_at, undo_deadline (= completed_at + 48h), undone_at | | |
| purge_after | timestamptz | = created_at + 7 ngày |
| version, timestamps | | |

**`import_rows`** — RLS tenant theo lô (cùng điều kiện `import_batches`); **staging**

`id`, `organization_id`, `batch_id`, `row_number int` (số dòng trong tệp; UNIQUE `(batch_id, row_number)`),
`raw jsonb` (giá trị đọc được, chuỗi; **không** chứa trường S2 bị từ chối — FQ-3), `rejected_fields jsonb`
(`[{column, field, code: consent_missing|consent_withdrawn}]`, chỉ vị trí + mã lý do, không giá trị), `normalized jsonb`, `status` `valid|warning|error|duplicate`, `issues jsonb`
(`[{column, code, messageVi}]`, không lặp giá trị nhạy cảm ngoài ô lỗi), `has_formula boolean`,
`duplicate_candidates jsonb` (`[{studentId, inScope}]`), `decision` `skip|fill_empty|create_new` (mặc định `skip`
cho dòng trùng), `applied_at`, `result` `created|filled|skipped|failed`, `result_refs jsonb` (ID đã tạo/bổ sung),
`filled_fields jsonb` (giá trị đã điền để hoàn tác FR-063), `edited_by`, `edited_at`. `raw`/`normalized`/`filled_fields`
bị xóa khi `purge_after` (giữ số dòng, trạng thái, mã lỗi).

**`import_mapping_templates`** — RLS tenant. `id`, `organization_id`, `name` (UNIQUE trong tổ chức), `mapping jsonb`,
`created_by`, timestamps.

**`import_branch_locks`** — RLS tenant. `branch_id PK`, `organization_id`, `batch_id`, `locked_at` (FR-063a).

### 2.11 Thông báo trong ứng dụng (platform — mở rộng)

**`in_app_notifications`** — SELECT/UPDATE: RLS tenant **AND** `user_id = app_current_user()`; INSERT: RLS tenant **AND** `user_id` là người dùng có membership `active` trong tổ chức hiện hành (để `notifyUser` gửi cho người khác trong cùng tổ chức; không đọc lại được — không dùng `RETURNING`)

`id`, `organization_id`, `user_id`, `kind` (`guardian_link.status_changed|import.finished|transfer.pending|dsr.due_soon|…`),
`ref_type`, `ref_id`, `created_at`, `read_at`. Nội dung từ mẫu cố định theo `kind`, không dữ liệu trẻ (FR-030, FR-072).

## 2a. Phân loại bảng mới (bổ sung `table-registry.ts`)

| Loại | Bảng |
|---|---|
| tenant | student_org_settings, students, student_details, student_profile_drafts, enrollments, branch_transfers, student_assignments, guardians, guardian_relationships, guardian_account_links, sensitive_access_sessions, student_view_marks, development_profile_domains, student_profile_items, student_profile_section_states, prior_educational_assessments, record_revisions, external_assessments, external_assessment_contents, external_assessment_documents, shared_recommendations, student_documents, timeline_events, consent_form_versions, consent_records, consent_record_items, data_subject_requests, consent_org_settings, import_batches, import_rows, import_mapping_templates, import_branch_locks, in_app_notifications |
| platform | org_data_controls |
| global | development_domains, source_categories, consent_purposes |

## 3. Hàm và trigger tầng dữ liệu (chủ sở hữu `app_owner`, `SECURITY DEFINER`, `SET search_path = public, pg_temp`)

| Hàm | Module | Mục đích |
|---|---|---|
| `app_current_role() → text` | db (001 mở rộng) | đọc `app.active_role` (rỗng → NULL) |
| `app_student_levels(student_id) → text[]` | students | quyền theo trẻ tầng dữ liệu (bảng §3.1); STABLE, plpgsql |
| `app_guardian_visible(guardian_id) → boolean` | students | có quan hệ với trẻ mà người xem có S1 |
| `students_find_duplicates(name_search, dob, precision, phone_e164, code) → setof (student_id, student_code, branch_id, in_scope)` | students | FR-005 toàn tổ chức, trả tối thiểu |
| `guardians_exist_in_org(phone_e164, email) → boolean` | students | FR-011 ngoài phạm vi |
| `students_teacher_contact(student_id) → (primary_contact_name, has_restricted_guardian)` | students | S1 giới hạn cho giáo viên (ma trận) |
| `students_relationship_can_consent(rel_id) → boolean` | students | cổng SQL cho `consent_records_guard` |
| `consent_purpose_state(student_id, purpose_code) → text` | consent | trạng thái hiệu lực (R2-05) |
| `consent_withdrawal_handler(student_id, purpose_code) → uuid` | consent | người xử lý mục follow-up đang mở (để `app_student_levels` cho phép) |
| `platform_set_data_controls(org_id, …, reason)` | consent | chỉ `app_platform` EXECUTE |
| `students_job_*`, `imports_job_purge`, `consent_job_due_requests` | students / imports / consent | thao tác bảo trì của job hệ thống (§3.3); chỉ `app_job` EXECUTE |
| Trigger `students_real_data_guard`, `guardian_relationship_reverify`, `guardian_link_guard`, `consent_records_guard`, `consent_immutable`, `ea_verifier_guard`, `ea_contents_immutable`, `append_only_guard` (record_revisions, timeline_events, prior_educational_assessments) | | §2 |

Quy tắc chung cho mọi hàm `SECURITY DEFINER` của 002: kiểm tra `session_user` thuộc danh sách role được phép, `app_current_org()`
khác NULL, và chỉ đọc/ghi dòng của tổ chức đó (mẫu `record_audit` của 001). Hàm trả thông tin về **một trẻ cụ thể**
(`consent_purpose_state`, `students_teacher_contact`, `students_relationship_can_consent`) trả kết quả "không có" (`none`/rỗng/false)
khi `app_student_levels(student_id)` của người gọi rỗng; `students_teacher_contact` chỉ trả khi người gọi có `S2` qua phân công
giáo viên. Consent gate vì thế fail-closed khi người gọi không có quyền với trẻ.

### 3.1 Quy tắc `app_student_levels` (giống hàm TS `computeStudentLevels`; contracts/permissions.md §3 là nguồn)

Điều kiện chung: `app.org_id` = tổ chức của trẻ; membership `active`; vai trò `app.active_role` có `role_assignment`
còn hiệu lực. Trẻ `merged` → chỉ đọc (mức giữ nguyên, ghi bị chặn ở service + `WITH CHECK`).

| Vai trò đang chọn | Điều kiện | Mức |
|---|---|---|
| owner | — | S0, S1, S2, S2F, S3M; +S3 khi có phiên mở có lý do hợp lệ cho trẻ |
| branch_manager | chi nhánh hiện tại của trẻ ∈ phạm vi | S0, S1, S2, S2F, S3M; +S3 khi có phiên mở có lý do |
| specialist | phân công `lead_specialist` hiệu lực + vai trò bao phủ chi nhánh + trẻ không `withdrawn` | S0, S1, S2, S2F, S3M, S3 |
| specialist | phân công `consulting_specialist` hiệu lực (như trên) | S0, S1, S2, S2F, S3M; +S3 khi có phiên mở có lý do |
| specialist | không phân công, vai trò bao phủ chi nhánh | S0 |
| teacher | phân công `lead_teacher`/`teacher` hiệu lực + vai trò bao phủ chi nhánh + trẻ không `withdrawn` | S0, S2 |
| admin_staff | chi nhánh ∈ phạm vi + trẻ không `withdrawn` (FR-007a, migration 0034) | S0, S1 |
| parent | liên kết `verified` + quan hệ `verified`+`active` + vai trò `parent` bao phủ chi nhánh + trẻ `intake/active/paused` | P0 |
| khác / thiếu ngữ cảnh | | ∅ |

Gỡ khi rút đồng ý (FR-018c, founder FQ-4/6 — giải quyết I2): M1 `withdrawn|conflict` → bỏ `S2`, `S2F`; M2 `withdrawn|conflict`
→ bỏ `S3M`, `S3` (trừ owner và người xử lý follow-up). Ngoại lệ duy nhất, **như nhau cho M1 và M2**: policy bổ sung trên
`student_profile_items` cho đọc ở mức S2 (chỉ cột tối thiểu qua service: `content`, huy hiệu "Cần rà soát") khi
`essential_safety AND consent_review_status = 'basis_confirmed'` và người xem vẫn có điều kiện phân công/phạm vi nền.
Mục `safety_note` khác (kể cả có nội dung sức khỏe) ẩn như nhóm dữ liệu của nó; không có xóa tự động.
Mức `S2` của bảng `shared_recommendations` cũng bị bỏ khi M2 rút (khuyến nghị đã tự thu hồi).

### 3.2 Ghi dữ liệu S3 khi người ghi chưa có quyền đọc S3 (FR-033, `s3.create`)

Chủ TT, QL chi nhánh, Chuyên gia tư vấn có quyền `s3.create` nhưng chỉ có `S3M` khi chưa mở có lý do. Policy tách theo lệnh:
- `external_assessment_contents`, `external_assessment_documents`, `student_documents` (dòng `sensitivity = 'S3'`):
  **SELECT/UPDATE** cần `'S3' = ANY(app_student_levels(student_id))`; **INSERT** (`WITH CHECK`) cần `'S3M' = ANY(levels)` **và**
  dòng cha `external_assessments.created_by = app_current_user()` trong cùng transaction tạo/đính chính (với tài liệu S3:
  `uploaded_by = app_current_user()`). Không policy nào cho phép đọc lại nội dung vừa ghi khi thiếu `S3`.
- Service ghi S3 **không dùng `RETURNING`** trên các bảng này; "người tạo thấy nội dung mình đang nhập" (FR-033) là dữ liệu
  còn trên màn hình nhập (phía client), không đọc lại từ DB. Đính chính (`corrections`) vẫn cần `S3` (đọc bản gốc).
- Test: T015 (truy vấn trực tiếp), T086 (tạo bởi owner/QL không có phiên → tạo được, đọc lại → 0 dòng).

### 3.3 Tác vụ nền hệ thống (actor `system:*`, không có người dùng/vai trò)

Job hệ thống chạy bằng `app_job` với `app.org_id` của tổ chức (001 R-12), **không** có `app.active_role` → `app_student_levels`
trả rỗng, nên job **không** đọc/ghi trực tiếp bảng dữ liệu trẻ. Mỗi thao tác bảo trì là một hàm `SECURITY DEFINER` hẹp, chỉ
`app_job` được EXECUTE, kiểm tra `session_user = 'app_job'` và `app_current_org()`, chỉ thực hiện đúng một việc, không trả dữ
liệu cá nhân (chỉ ID/số lượng):
`students_job_purge_drafts()`, `students_job_expire_transfers()`, `students_job_apply_transfer(transfer_id)`,
`students_job_end_invalid_assignments()`, `imports_job_purge()`, `consent_job_due_requests() → setof (request_id, assignee_user_id)`.
Không role nào có `BYPASSRLS`; không policy chung nào mở bảng 002 cho `app_job` (Hiến chương VI). Job do người dùng khởi tạo
(`imports.*`, `export.student_bundle`) chạy với `activeRole` của người đó trong payload đã ký và chịu đủ RLS theo trẻ.

## 4. Kiểm tra dữ liệu (validation) chính

| Trường | Quy tắc | FR |
|---|---|---|
| `students.full_name` | 1–120, NFC, không chỉ khoảng trắng | FR-001 |
| `student_details.date_of_birth` | không tương lai; > 18 tuổi → cảnh báo, không chặn | FR-001, Assumptions |
| Tạo trẻ | bắt buộc đúng 4 trường: họ tên, ngày sinh + độ chính xác, chi nhánh trong phạm vi, ngày bắt đầu | FR-082 |
| Người giám hộ (nếu nhập) | họ tên, SĐT VN, loại quan hệ | FR-082 |
| `guardian_relationships.evidence_types` | chỉ mã loại trong danh mục; không trường số giấy tờ | FR-027 |
| `consent_records.guardian_relationship_id` | quan hệ `active` + `has_consent_authority` + `verified` | FR-016 |
| `student_profile_items.source_code` | bắt buộc; không `N6_*`; `N1_*` không chọn thủ công | FR-042 |
| `sensitive_access_sessions.note` | 10–200 ký tự | FR-033a |
| `shared_recommendations.text` | 1–1.000; nguồn đã xác minh | FR-033c |
| `shared_recommendations.source_version` | bằng `external_assessments.version` hiện tại khi lưu; lệch → `409 source_changed` | FR-033c (FQ-7) |
| `student_profile_items.essential_safety` | chỉ `kind = safety_note`; `essential_safety_note` 10–300 bắt buộc khi true | FR-018c |
| `student_profile_items.safety_basis_note` | 10–300; bắt buộc khi `basis_confirmed` | FR-018c |
| `import_rows.rejected_fields` | chỉ `{column, field, code}`; không giá trị | FR-056 (FQ-3) |
| Tệp tài liệu | PDF/JPEG/PNG/HEIC theo nội dung; ≤ 20 MB; ≤ 10 tệp/lần | FR-051 |
| Tệp nhập | `.xlsx`/`.csv`; ≤ 10 MB; ≤ 5.000 dòng; ZIP ≤ 50 MB sau giải nén | FR-056, FR-056a |

## 5. Migration (dự kiến 7 migration, `apps/api/src/db/migrations/`, mỗi migration có `up`/`down`)

| # | Migration | Nội dung |
|---|---|---|
| 14 | `0014_platform_student_extensions` | `app_current_role()`; `file_objects.scan_status`, mở rộng `purpose`; `in_app_notifications`; index `audit_events (organization_id, target_type, target_id, created_at DESC)` |
| 15 | `0015_students_core` | `development_domains`, `source_categories` (seed); `student_org_settings`, `students`, `student_details`, `student_profile_drafts`, `enrollments`, `branch_transfers`, `student_assignments`; `students_real_data_guard`; `students_find_duplicates` |
| 16 | `0016_guardians` | `guardians`, `guardian_relationships`, `guardian_account_links`; trigger xác minh lại/thu hồi; `guardians_exist_in_org`, `students_teacher_contact`, `students_relationship_can_consent` |
| 17 | `0017_consent` | `consent_purposes` (seed mẫu), `consent_form_versions`, `consent_records`, `consent_record_items`, `data_subject_requests`, `consent_org_settings`, `org_data_controls`; `consent_purpose_state`, `consent_withdrawal_handler`, `platform_set_data_controls`; trigger bất biến |
| 18 | `0018_student_records` | `sensitive_access_sessions`, `student_view_marks`, `development_profile_domains`, `student_profile_items`, `student_profile_section_states`, `prior_educational_assessments`, `record_revisions`, `external_assessments`, `external_assessment_contents`, `external_assessment_documents`, `shared_recommendations`, `student_documents`, `timeline_events`; trigger bất biến |
| 19 | `0019_student_access_policies` | `app_student_levels`, `app_guardian_visible`; policy RLS trẻ cho mọi bảng 0015–0018 (một chỗ để rà soát), gồm policy ghi S3 tách lệnh (§3.2); hàm bảo trì job hệ thống của students/consent (§3.3) |
| 20 | `0020_imports` | `import_batches`, `import_rows`, `import_mapping_templates`, `import_branch_locks`; FK `students.import_*`, `guardians.import_*`; `imports_job_purge` (§3.3). Thuộc Phase 2 (task T174) để bộ catalog/RLS của Phase 2 phủ đủ bảng §2a |

CI chạy up → down → up (TC-26 của 001). `down` của 0019 gỡ policy trước khi 0018 xóa bảng.

## 6. Đánh giá dữ liệu cá nhân (Hiến chương II) — hoàn thiện từ spec

| Dữ liệu | Mục đích | Ai truy cập (mức) | Lưu ở | Thời hạn (giả định, chốt ở 014/NB-03) | Rời hệ thống? |
|---|---|---|---|---|---|
| Họ tên, tên gọi, mã, tháng sinh, chi nhánh, trạng thái (S0) | Nhận diện, chống nhầm trẻ | Theo §3.1 | DB | Thời gian theo học + thời hạn lưu trữ | Chỉ khi xuất theo quyền |
| Ngày sinh đầy đủ, ngôn ngữ ở nhà, ghi chú hành chính (S1) | Hành chính | Chủ TT, QL CN, HC, CG PC | DB | Như trên | Như trên |
| Người giám hộ, liên hệ, quan hệ, bằng chứng xác minh (chỉ loại) | Liên lạc, đồng ý, quyền phụ huynh | Như S1; GV chỉ tên liên hệ chính | DB | Như trên | Không |
| Bản ghi đồng ý + bản chụp | Bằng chứng | Chủ TT, QL CN, HC | DB + kho tệp (mã hóa) | ≥ thời hạn xử lý + thời hạn pháp lý | Không |
| Hồ sơ phát triển, mục có cấu trúc (S2) | Cá nhân hóa giáo dục | Người phụ trách, QL, Chủ TT | DB | Như trên | Không trong 002; 006/010 chỉ qua "góc nhìn tối thiểu" khi gate cho phép |
| Yếu tố gia đình, mong muốn gia đình chưa chia sẻ (S2F) | Hiểu bối cảnh | CG PC, QL, Chủ TT | DB | Như trên | Không |
| Hồ sơ khám, tài liệu y tế (S3) | Hỗ trợ giáo dục phù hợp | CG phụ trách; CG tư vấn/QL/Chủ TT qua mở có lý do | DB + kho tệp (mã hóa) | Như trên | Không |
| Khuyến nghị đã chia sẻ (S2) | Hướng dẫn giáo viên | GV, CG PC, QL, Chủ TT | DB | Như trên | Không |
| Tệp nhập nguồn + staging | Onboarding | Người nhập, Chủ TT | Kho tệp + DB | ≤ 7 ngày; trường S2 bị từ chối không lưu (FQ-3) | Không |
| Tệp mới chưa quét (vùng cách ly) | An toàn tệp | Không ai đọc được tới khi `clean` | Kho tệp (cách ly) | Tới khi quét xong; `infected` xóa nội dung | Không (quét cục bộ) |
| Nhật ký (không nội dung trẻ) | Truy vết | Chủ TT, QL CN | DB | ≥ 2 năm | Không |
| Nháp trên thiết bị (S0–S2) | Làm việc khi mạng yếu | Chính người dùng | IndexedDB thiết bị | ≤ 7 ngày / tới khi đăng xuất / mất quyền | Không |

Kênh tách biệt tenant (Hiến chương VI) — xem plan §"Tách biệt tenant theo kênh".
