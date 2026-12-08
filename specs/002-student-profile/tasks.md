---
description: "Task list — 002 student profile"
---

# Tasks: Hồ sơ trẻ và kết quả đánh giá (002)

**Input**: `specs/002-student-profile/` — plan.md, spec.md (US1–US11, Clarifications lần 2 và lần 3 — founder FQ-1 → FQ-7), research.md, data-model.md, contracts/, quickstart.md

**Prerequisites**: plan.md, spec.md, data-model.md, contracts/ (api-v1.md, permissions.md, internal-interfaces.md)

**Tests**: **BẮT BUỘC** (Hiến chương VII, spec TC-01 → TC-33). Trong mỗi phase, task test đứng **trước** task triển khai và
phải **thất bại trước** khi triển khai. Không tuyên bố đạt khi chưa chạy.

**Trạng thái**: Founder đã trả lời FQ-1 → FQ-7 và đồng ý định hướng contract 001 (2026-12-03, lần 3); 001 đã merge (`bb6e44f`). Task mới lần 3: T175–T189. **Chưa chạy `/speckit-implement`.**

## Format: `[ID] [P?] [Story] Description`

- **[P]**: chạy song song được (khác tệp, không phụ thuộc task chưa xong).
- **[Story]**: US1 … US11 theo spec.md. **[HUMAN]**: cần người thật (kiểm chứng, pháp lý, founder) — **không chặn** task khác.
- Ràng buộc trường trích dẫn dạng `data-model.md Entity.field` (Entity = tên bảng).
- Đường dẫn theo plan.md (`apps/api`, `apps/web`, `packages/contracts`, `infra`).

## Lane cho nhiều agent (CLAUDE.md, feature-dependencies §5)

Chỉ chạy song song **sau khi Phase 2 xong và `contracts/` đã merge**. Ảnh chụp giao diện (T183–T189): mỗi lane chỉ sửa tệp `apps/web/tests/e2e/screenshots/002-<nhóm>.spec.ts` của nhóm mình và thư mục con tương ứng trong `docs/screenshots/002/`. Mỗi lane chỉ sửa thư mục của mình; sửa contract chung
→ dừng, cập nhật plan.

| Lane | Thư mục được sửa | Phase | Bắt đầu khi |
|---|---|---|---|
| A — students/core | `modules/students/{core,guardians}`, `apps/web/app/(app)/hoc-sinh` (danh sách, tạo, Tổng quan, Người giám hộ), `apps/web/app/(app)/con-cua-toi` | US1 → US2 → US6 → US10 | Phase 2 xong |
| B — consent | `modules/consent`, `modules/students/guardians/{verification,consent-directory}.ts`, `apps/web/app/(app)/yeu-cau-du-lieu`, `infra/runbooks/002-*` | US3 | Phase 2 xong (song song A) |
| C — students/records | `modules/students/{records,documents,timeline}`, tab Hồ sơ khám/Đánh giá/Điểm mạnh/Tài liệu/Lịch sử, `components/students/{specialist-overview,safety-review}` | US4 → US5 → US8 | US2 xong (cần phân công) |
| D — imports | `modules/imports`, `modules/students/core/import-api.ts`, `apps/web/app/(app)/hoc-sinh/nhap-du-lieu` (migration 0020 đã làm ở Phase 2 — T174) | US7 | T048 (tạo trẻ) xong |
| E — export & access log | `modules/students/{export,access/access-log.ts}` | US9, US11 | US4 + US5 xong |

---

## Phase 1: Setup

**Purpose**: phụ thuộc, hạ tầng quét mã độc, khung module. Một agent, tuần tự ngắn.

- [X] T001 Thêm phụ thuộc `yauzl`, `heic-decode`, `pdfkit`, `archiver` (phiên bản chính xác, đã ≥ 2 tuần) vào `apps/api/package.json`; chạy `pnpm audit --prod` và ghi kết quả thật vào `specs/002-student-profile/research.md` R2-11 (R2-10, R2-14)
- [X] T002 [P] Thêm dịch vụ `clamav` (mạng nội bộ, cổng 3310, không mở ra ngoài) vào `infra/compose/dev.yml` và `infra/compose/prod.yml`; thêm tên biến `MALWARE_SCANNER`, `CLAMD_HOST`, `CLAMD_PORT` vào `.env.example`; kiểm tra bằng Zod trong `apps/api/src/config/` (production cấm `fake`) (R2-09)
- [X] T003 [P] Quy tắc dependency-cruiser cho `students`, `consent`, `imports` (chỉ import `index.ts`; `consent` KHÔNG import `students`; `students` KHÔNG import `imports`) trong `packages/config/dependency-cruiser.cjs` (R2-01)
- [X] T004 [P] Tạo khung module `apps/api/src/modules/students/index.ts`, `apps/api/src/modules/consent/index.ts`, `apps/api/src/modules/imports/index.ts` và thư mục con theo plan.md (chỉ khung, chưa logic)
- [X] T005 [P] Tạo khung schema `packages/contracts/src/v1/students/`, `…/consent/`, `…/imports/` và nối vào script sinh `packages/contracts/openapi.json`
- [X] T006 [P] Bộ sinh tệp nhập giả lập `apps/api/tests/fixtures/imports/build.ts`: 3 kiểu bảng tính (tên cột khác, định dạng ngày khác), 150 dòng có 10 lỗi, 6 trùng hồ sơ có sẵn, 3 cặp trùng trong tệp; mẫu độc hại tạo lúc chạy (chuỗi EICAR, `.xlsm` có `vbaProject.bin`, ZIP vượt giới hạn nhỏ, `.xlsx` có công thức + liên kết ngoài); mọi tên gắn "(GIẢ LẬP)" (FR-070)

---

## Phase 2: Foundational (chặn mọi story)

**Purpose**: mở rộng contract 001, schema 0014–0020, quyền theo trẻ hai lớp, consent gate lõi, tệp + quét mã độc, timeline,
seed giả lập. **Không story nào bắt đầu trước khi phase này xong.** Một agent (contract chung).

### Tests trước (phải thất bại trước khi triển khai)

- [X] T007 [P] Mở rộng test danh mục DB: mọi bảng ở data-model.md §2a đã phân loại, RLS `ENABLE`+`FORCE`, có policy cho từng role; `org_data_controls` chỉ `app_platform` ghi, trong `apps/api/tests/isolation/catalog.test.ts` (TC-45 của 001)
- [X] T008 [P] (DB + job hệ thống: đợt 1; route 002 với ngữ cảnh giả mạo: đợt 2c, `forged-context.test.ts` — chờ agent chính đánh dấu) Test RLS fail-closed cho mọi bảng 002: thiếu `app.org_id`, thiếu `app.active_role`, vai trò sai → 0 dòng; `WITH CHECK` chặn ghi sang tổ chức khác, trong `apps/api/tests/isolation/rls-fail-closed.test.ts` (TC-06); thêm: ngữ cảnh **giả mạo** (org_id không khớp membership, vai trò không thuộc người dùng) bị từ chối với route 002; job hệ thống (`app_job`, không `app.active_role`) truy vấn trực tiếp bảng 002 → 0 dòng, chỉ làm được việc qua hàm `students_job_*`/`imports_job_purge`/`consent_job_due_requests` (data-model.md §3.3; Hiến chương VI)
- [X] T009 [P] Test ma trận mức theo trẻ sinh từ `contracts/permissions.md` §3 (mọi vai trò × quan hệ × trạng thái trẻ × phiên lý do × rút M1/M2) cho `computeStudentLevels`, trong `apps/api/tests/unit/students/levels-matrix.test.ts` (TC-05, TC-21, TC-27)
- [X] T010 [P] Test parity: cùng bộ tình huống T009 chạy qua `app_student_levels` (SQL thật) và `computeStudentLevels`, so từng ô, trong `apps/api/tests/isolation/student-levels-parity.test.ts` (R2-02)
- [X] T011 [P] Mở rộng test ma trận action: đọc thêm `specs/002-student-profile/contracts/permissions.md` §2 (action × vai trò × grant `PC/PCL/PCT/LK/R`, MFA), trong `apps/api/tests/unit/authz/policy-matrix.test.ts`
- [X] T012 [P] Unit test tính trạng thái đồng ý: một/nhiều người giám hộ có thẩm quyền, `granted/refused/withdrawn/conflict/none`, phiên bản văn bản mới nhất, trong `apps/api/tests/unit/consent/consent-state.test.ts` (FR-019, FR-020)
- [X] T013 [P] Test consent gate: fail-closed khi lỗi/thiếu dữ liệu; M5 luôn chặn khi thiếu, rút, mâu thuẫn, hoặc khóa dữ liệu thật tắt với trẻ không giả lập; không có đường gọi AI nào, trong `apps/api/tests/integration/consent/consent-gate.test.ts` (TC-25, FR-017a)
- [X] T014 [P] Test trigger dữ liệu thật: tạo trẻ trong tổ chức không giả lập khi `org_data_controls.real_data_enabled = false` → lỗi; tổ chức giả lập buộc `students.is_synthetic = true`, trong `apps/api/tests/integration/students/real-data-guard.test.ts` (TC-20, FR-069)
- [X] T015 [P] Test truy vấn trực tiếp bằng `app_user` vào `external_assessment_contents`, `student_documents` loại S3 khi thiếu phân công `lead_specialist` hoặc phiên mở có lý do → 0 dòng, trong `apps/api/tests/isolation/s3-direct-query.test.ts` (TC-21, FR-033b, SC-014); thêm: Chủ TT/QL không có phiên tạo được `external_assessment_contents` (policy INSERT theo S3M + `created_by`) nhưng SELECT lại → 0 dòng; INSERT bởi người không có `s3.create`/S3M → bị chặn (data-model.md §3.2)
- [X] T016 [P] Test `withDbContext` đặt/xóa `app.active_role` theo transaction; job tenant mang `activeRole` trong payload đã ký, sửa payload → từ chối, trong `apps/api/tests/integration/tenant-context.test.ts` và `apps/api/tests/integration/jobs-tenant.test.ts` (R2-03)
- [X] T017 [P] Test đường tải tệp: nhận diện theo nội dung (đuôi giả mạo bị từ chối), > 20 MB, > 10 tệp, ảnh có GPS bị loại metadata, HEIC → JPEG, `scan_status = pending|failed|infected` không cấp liên kết và không đọc được nội dung (`readFileContent`), tệp mới nằm vùng cách ly tới khi `clean`, ClamAV lỗi/timeout → `failed` (không bao giờ `clean`), hàng đợi tôn trọng `CLAMD_MAX_CONCURRENCY` (TC-32, FR-051a, SC-016), EICAR → `infected` + audit `file.malware_detected` (FakeScanner), trong `apps/api/tests/security/student-files.test.ts` (TC-12, FR-051, FR-055)
- [X] T175 [P] (đợt 2c: job mẫu + `files.normalize_image` ảnh trẻ + kiểm tra lại vai trò/phạm vi lúc chạy; phần `imports.apply` chưa có job — kiểm ở T126/T132 lane D, cùng checkpoint) Test kiểm tra lại consent gate trong job (lần 3): `openConsentCheckpoint` chặn job đang chờ khi đồng ý đã rút; job đang chạy (job mẫu trong test + `imports.apply` + `files.normalize_image` ảnh trẻ) dừng ở điểm kiểm tra kế tiếp, không ghi thêm dữ liệu thuộc mục đích đã rút; không cache trạng thái; audit `consent.gate.denied` không chứa dữ liệu trẻ; M5 với job AI mẫu luôn dừng, trong `apps/api/tests/integration/consent/job-recheck.test.ts` (TC-30, FR-017b, SC-016)
- [X] T018 [P] Test khung dòng thời gian: loại chưa đăng ký bị từ chối; không đăng ký được mức `S3`; append-only (UPDATE/DELETE bị trigger chặn); lọc theo mức người xem, trong `apps/api/tests/integration/students/timeline-core.test.ts` (FR-045, FR-049)

### Triển khai nền

- [X] T019 Mở rộng `withDbContext` thêm `activeRole` và `withTenantTx` luôn truyền `ctx.activeRole`; job payload thêm `activeRole` ký HMAC, trong `apps/api/src/db/context.ts` và `apps/api/src/modules/platform/jobs/jobs.ts` (R2-03)
- [X] T020 Migration `0014_platform_student_extensions`: `app_current_role()`; `data-model.md file_objects.scan_status` (`not_required|pending|clean|infected|failed`, + `scanned_at`, `scan_attempts`, `quarantined`), mở rộng CHECK `file_objects.purpose`; bảng `in_app_notifications`; index `audit_events (organization_id, target_type, target_id, created_at DESC)`, trong `apps/api/src/db/migrations/0014_platform_student_extensions.ts` (+ `down`); cột `in_app_notifications.kind` và policy INSERT/SELECT tách (data-model.md §2.11)
- [X] T021 Migration `0015_students_core`: seed `development_domains` (9 mã `data-model.md development_domains.code`) và `source_categories` (`source_categories.locked`, `.manual_selectable`); bảng `student_org_settings` (`.code_prefix`, `.code_padding`, `.next_code_seq`, `.second_verifier_required`), `students` (`students.student_code` UNIQUE theo tổ chức, `students.birth_month`, `students.enrollment_status`, CHECK `students.merged_into_id`, `students.pseudonym_label` UNIQUE, `students.import_row_id` UNIQUE), `student_details` (`student_details.date_of_birth` không tương lai, `.dob_precision`), `student_profile_drafts` (`.expires_at`), `enrollments` (UNIQUE một phần `enrollments.ends_on IS NULL`), `branch_transfers` (`.status`, `.expires_at`, UNIQUE pending), `student_assignments` (`student_assignments.care_role`, UNIQUE một phần lead); trigger `students_real_data_guard` (đọc `org_data_controls.real_data_enabled`, `organizations.is_synthetic`; buộc `students.is_synthetic`); hàm `students_find_duplicates`; ràng buộc trường: `students.full_name` (1–120, NFC), `students.preferred_name` (≤ 60), `students.current_branch_id` NOT NULL, `student_details.gender`, `student_details.home_language` (≤ 60), `student_details.group_label` (≤ 60), `student_details.admin_note` (≤ 1.000), `enrollments.status` (không `merged`), `enrollments.end_reason_code`, `enrollments.end_reason_note` (≤ 300), `branch_transfers.to_branch_id` (≠ `from_branch_id`), `branch_transfers.reason_note` (≤ 300), `student_assignments.end_reason_code`, `development_domains.status`, trong `apps/api/src/db/migrations/0015_students_core.ts` (FR-001 → FR-004, FR-021)
- [X] T022 Migration `0016_guardians`: `guardians` (`guardians.phone_e164` định dạng `+84`), `guardian_relationships` (`.relation_type`, `.status`, `.verification_status` mặc định `unverified`, `.verification_method`, `.evidence_types` chỉ mã loại, UNIQUE `.is_primary_contact`), `guardian_account_links` (`guardian_account_links.status`, `.revoke_reason_code`); trigger `guardian_relationship_reverify`, `guardian_link_guard` (`verified_by` ≠ chủ tài khoản); hàm `guardians_exist_in_org`, `students_teacher_contact`, `students_relationship_can_consent` (trả rỗng/false khi người gọi không có mức với trẻ — data-model.md §3); ràng buộc trường: `guardians.full_name` (1–120), `guardians.email` (chữ thường), `guardians.address` (≤ 300), `guardians.contact_note` (≤ 300), `guardian_relationships.has_consent_authority`, `guardian_relationships.may_be_contacted`, `guardian_relationships.restriction_reason_code`, `guardian_relationships.verification_note` (≤ 300), `guardian_account_links.decision_note` (≤ 300), trong `apps/api/src/db/migrations/0016_guardians.ts` (FR-010 → FR-013, FR-027, FR-028)
- [X] T023 Migration `0017_consent`: seed `consent_purposes` (`consent_purposes.legal_status = sample`, `.is_ai_processing`); `consent_form_versions`, `consent_records` (`consent_records.kind`, `.method`), `consent_record_items` (`consent_record_items.decision`, PK theo mục đích), `data_subject_requests` (`data_subject_requests.request_type`, `.status`, `.due_on`), `consent_org_settings` (`.dsr_due_days` 1–90), `org_data_controls`; trigger `consent_records_guard`, `consent_immutable`; hàm `consent_purpose_state` (trả `none` khi người gọi không có mức với trẻ), `consent_withdrawal_handler`, `platform_set_data_controls` (chỉ `app_platform` EXECUTE); ràng buộc trường: `consent_form_versions.version_label` (≤ 40, UNIQUE), `consent_form_versions.body_text` (≤ 20.000), `consent_records.note` (≤ 300), `consent_records.guardian_relationship_id` (quan hệ `active` + thẩm quyền + `verified`), `data_subject_requests.channel`, `data_subject_requests.requester_relationship_id` (NULL chỉ với `withdrawal_followup`), `data_subject_requests.resolution_note` (≤ 1.000; bắt buộc khi `rejected`), `consent_org_settings.dsr_warning_days`, `org_data_controls.real_data_enabled`, `org_data_controls.guardian_v2_enabled`, `org_data_controls.bulk_verification_enabled` (mặc định false), trong `apps/api/src/db/migrations/0017_consent.ts` (FR-015, FR-016, FR-018a, FR-027b, FR-069)
- [X] T024 Migration `0018_student_records`: `sensitive_access_sessions` (`sensitive_access_sessions.reason_code`, `.note` 10–200, `.expires_at`, UNIQUE một phiên mở/người), `student_view_marks`, `development_profile_domains` (`.data_state`, `.source_code`), `student_profile_items` (`student_profile_items.kind`, `.category`, `.details`, `.sensitivity` GENERATED, `.source_code`, `.essential_safety` (CHECK chỉ `safety_note`), `.essential_safety_note` (10–300), `.consent_review_status`, `.consent_review_owner_id`, `.safety_basis_confirmed_by`, `.safety_basis_confirmed_at`, `.safety_basis_note` (10–300)), `student_profile_section_states` (`.state`, `none_confirmed` chỉ `safety_notes`), `prior_educational_assessments` (`.source_code` = N2, `.corrects_id`), `record_revisions` (`.revision_no`), `external_assessments` (`external_assessments.verification_status`, `.verified_by`, `.corrects_id`, `.superseded_by_id`), `external_assessment_contents`, `external_assessment_documents`, `shared_recommendations` (`shared_recommendations.text` ≤ 1.000, `.revoked_reason`, `.source_version`, `.source_recommendations_sha256`, `.confirmed_faithful_at` NOT NULL — FQ-7), `student_documents` (`student_documents.doc_type`, `.sensitivity` GENERATED), `timeline_events` (`timeline_events.sensitivity` không có S3); trigger `ea_verifier_guard`, `ea_contents_immutable`, `append_only_guard`; ràng buộc trường: `sensitive_access_sessions.active_role`, `development_profile_domains.current_description` (≤ 2.000), `development_profile_domains.does_well` (≤ 1.000), `development_profile_domains.difficulties` (≤ 1.000), `student_profile_items.content` (1–500; milestone ≤ 200), `prior_educational_assessments.assessor` (≤ 200), `prior_educational_assessments.tool_name` (≤ 120), `prior_educational_assessments.summary` (≤ 4.000), `external_assessments.specialty`, `external_assessments.facility_name` (1–200), `external_assessments.facility_type`, `external_assessments.examined_on` (≤ hôm nay), `external_assessments.provided_by` (CHECK `diagnosis` ⇒ `guardian`, Hiến chương I), `external_assessments.verification_document_type`, `external_assessments.verification_note` (≤ 300), `external_assessment_contents.verbatim_result` (≤ 20.000), `external_assessment_contents.recommendations_original` (≤ 8.000), `external_assessment_contents.tool_name` (≤ 120), `external_assessment_contents.classification_code` (≤ 40), `external_assessment_contents.center_specialist_note` (≤ 2.000), `external_assessment_contents.is_partial_transcription`, `student_documents.display_name` (≤ 120), `student_documents.delete_reason` (≤ 200), `timeline_events.event_type`, `timeline_events.summary_key`, trong `apps/api/src/db/migrations/0018_student_records.ts` (FR-031 → FR-047, FR-050)
- [X] T025 Migration `0019_student_access_policies`: hàm `app_student_levels` đúng bảng data-model.md §3.1 (gồm gỡ mức khi rút M1/M2, ngoại lệ duy nhất mục `essential_safety` + `basis_confirmed` cho cả M1 và M2 — FR-018c; policy INSERT `sensitive_access_sessions` cần `S3M` + vai trò/phân công phù hợp — FQ-2, data-model.md §2.5) và `app_guardian_visible`; policy RLS trẻ cho mọi bảng 0015–0018, gồm policy ghi S3 tách INSERT/SELECT (data-model.md §3.2) và hàm bảo trì job hệ thống `students_job_*`, `consent_job_due_requests` (data-model.md §3.3), trong `apps/api/src/db/migrations/0019_student_access_policies.ts` (FR-025, FR-033b)
- [X] T174 Migration `0020_imports` (ID thêm sau `/speckit-analyze`, chạy ngay sau T025): `import_batches` (`data-model.md import_batches.status`, `.file_format`, `.csv_encoding`, `.csv_delimiter`, `.row_count` ≤ 5.000, `.failure_code`, `.file_sha256`, `.undo_deadline`, `.purge_after`), `import_rows` (`import_rows.row_number` UNIQUE theo lô, `.status`, `.decision`, `.result`), `import_mapping_templates` (`import_mapping_templates.name` UNIQUE), `import_branch_locks` (`import_branch_locks.branch_id` PK); RLS tenant + người nhập/owner, `FORCE`; FK `students.import_batch_id`, `students.import_row_id`, `guardians.import_*`; hàm `imports_job_purge` (data-model.md §3.3), trong `apps/api/src/db/migrations/0020_imports.ts` (+ `down`) (FR-056 → FR-063a)
- [X] T026 Cập nhật `apps/api/src/db/table-registry.ts` (data-model.md §2a) và kiểu `apps/api/src/db/types.ts`
- [X] T027 Mở rộng `Grant` (`PC/PCL/PCT/LK/R`), thêm action 002 và quy tắc MFA vào `apps/api/src/modules/authz/domain/policy.ts` theo `contracts/permissions.md` §2
- [X] T028 `computeStudentLevels` + bộ nạp sự kiện quyền + `assertStudentLevel` (404 + audit `access.denied`) + đăng ký `SubjectAccessProvider` "student", trong `apps/api/src/modules/students/access/levels.ts` và `apps/api/src/modules/students/access/assert.ts` (FR-025, FR-022)
- [X] T029 Consent gate lõi: tính trạng thái (TS), `PURPOSE_GUARDS`, `checkProcessing`/`assertProcessing` (fail-closed, `409 consent_required`), `getDataControls`, cổng `ConsentSubjectDirectory`, `openConsentCheckpoint` (đọc trạng thái mới mỗi lần, FR-017b), trong `apps/api/src/modules/consent/domain/` và `apps/api/src/modules/consent/index.ts` (R2-05)
- [X] T030 Tệp: `registerFilePurpose` có `canRead`/`scan`, `storeUpload` (PDF/JPEG/PNG/HEIC theo nội dung, ≤ 20 MB), `MalwareScanner` + `ClamdScanner` (INSTREAM, timeout) + `FakeScanner`, vùng cách ly, `readFileContent` chặn tập trung khi chưa `clean`, job `files.scan` (hàng đợi, `CLAMD_MAX_CONCURRENCY` mặc định 1) và `files.normalize_image` (chỉ sau `clean`; ảnh trẻ gọi `openConsentCheckpoint` M3) (FR-051a); chuyển logo sang cơ chế mới không đổi hành vi, trong `apps/api/src/modules/platform/files/` (R2-09, R2-10)
- [X] T031 [P] Thông báo trong ứng dụng: `notifyUser`, mẫu cố định theo `kind` (không dữ liệu trẻ), `GET /me/notifications`, `POST /me/notifications/{id}/read`, trong `apps/api/src/modules/platform/notifications/` (R2-18)
- [X] T032 [P] `registerBundleExporter` (ZIP qua `archiver`, chạy job, 24 giờ, chỉ người yêu cầu tải), trong `apps/api/src/modules/platform/export/bundle.ts` (R2-14)
- [X] T033 Khung dòng thời gian: `registerTimelineEventType`, `appendTimelineEvent`, `queryTimeline` (lọc theo mức, ẩn hoàn toàn) và **đăng ký sẵn mọi loại sự kiện 002 của FR-046** trong `apps/api/src/modules/students/timeline/types-002.ts` (để mỗi lane tự phát sự kiện, không sửa thư mục lane khác), trong `apps/api/src/modules/students/timeline/` (FR-045, FR-046)
- [X] T034 [P] Danh mục action audit + redaction danh sách trắng cho mọi `targetType` mới; tiện ích gộp xem 15 phút (`student_view_marks`), trong `apps/api/src/modules/students/audit.ts`, `apps/api/src/modules/consent/audit.ts`, `apps/api/src/modules/imports/audit.ts`, `apps/api/src/modules/students/access/view-marks.ts` (R2-15, FR-075, FR-076)
- [X] T035 Khung route 002 trong `apps/api/src/tenant-routes.ts` + fixture tài nguyên "student" cho route matrix trong `apps/api/tests/support/students-fixtures.ts` và `apps/api/tests/isolation/route-matrix.test.ts` (mọi route 002 phải khai báo resource, TC-01, TC-06) (SC-003)
- [X] T036 [P] Schema Zod dùng chung (`AccessLevel`, `SourceCode`, `DevelopmentDomainCode`, `PurposeCode`, mã lỗi `consent_required`, `real_data_locked`) trong `packages/contracts/src/v1/students/common.ts` và `packages/contracts/src/v1/consent/common.ts`
- [X] T037 Seed giả lập tất định ≥ 140 trẻ / 7 chi nhánh (15–25/CN, 18 tháng – 12 tuổi, đủ tình huống FR-070: anh chị em, nhiều người giám hộ, "Hạn chế", chưa đồng ý/đã rút, hồ sơ khám đã/chưa xác minh/mâu thuẫn, đã chuyển CN, nghỉ rồi quay lại, chưa có người phụ trách), chặn `APP_ENV=production`, trong `apps/api/src/db/seed/students-synthetic.ts` + test `apps/api/tests/integration/seed-students.test.ts` (SC-013, R2-17)
- [X] T038 [P] Web: mục điều hướng "Học sinh" (theo vai trò), thành phần `StudentChip` (FR-086), `SourceBadge`, `StatusBadge`, `SyntheticLabel` (huy hiệu có chữ, FR-084), chuỗi `messages/vi.ts`, trong `apps/web/components/students/` và `apps/web/lib/navigation.ts`
- [X] T039 Chạy lại toàn bộ test 001 (unit, integration, isolation, security, E2E) sau thay đổi contract; ghi kết quả thật vào `specs/002-student-profile/acceptance-report.md` mục "Hồi quy 001"

- [X] T176 [P] Benchmark ClamAV theo research.md R2-09 (FQ-5): `clamd` và `clamscan` theo lô, đồng thời 1 và 2, trên cấu hình VM pilot với stack đầy đủ + dữ liệu giả lập; đo RAM đỉnh/nền, CPU, thời gian quét p50/p95 theo kích thước, độ dài hàng đợi, API p95 và SC-012 khi đang quét, OOM/swap; ghi số đo thật + kết luận vào `specs/002-student-profile/validation/clamav-benchmark.md`; nếu cần thêm RAM: lập đề xuất chi phí để founder duyệt — **không** tự nâng cấu hình (FR-051a). Sau T002 + T030, không chặn lane

**Checkpoint**: nền xong + `contracts/` merge → các lane A, B bắt đầu song song.

---

## Phase 3: User Story 1 — Hồ sơ cơ bản, người giám hộ, lịch sử theo học (P1) 🎯 MVP · Lane A

**Goal**: QL/HC tạo trẻ 3 bước/4 trường, người giám hộ, mã học sinh, trùng lặp, trạng thái, nháp.
**Independent Test**: spec US1 Independent Test (QL CN1 tạo trẻ 2 người giám hộ, đổi trạng thái, kiểm mã, trùng, lịch sử, audit).

### Tests trước

- [X] T040 [P] [US1] Test tạo trẻ đúng 4 trường bắt buộc, mã `HS00001` duy nhất, trạng thái `intake`, đoạn theo học mở, audit `student.created`, nhãn GIẢ LẬP, trong `apps/api/tests/integration/students/create-student.test.ts` (TC-26, FR-001, FR-002, FR-082)
- [X] T041 [P] [US1] Test trùng: tên khác dấu/Unicode/khoảng trắng, tháng/năm, mã, SĐT + năm sinh; trùng ngoài phạm vi chỉ trả mã + CN; cần `duplicateAcknowledged`, trong `apps/api/tests/integration/students/duplicates.test.ts` và `apps/api/tests/unit/students/normalize.test.ts` (TC-16, FR-005)
- [X] T042 [P] [US1] Test HC chỉ thấy S0/S1; QL CN2 mở trẻ CN1 → 404 + audit `access.denied`; tìm kiếm không trả trẻ ngoài phạm vi, trong `apps/api/tests/integration/students/basic-visibility.test.ts` (TC-01, US1-4, US1-5) (SC-003)
- [X] T043 [P] [US1] Test chuyển trạng thái: `active` cần M1 + người giám hộ; `withdrawn` → chỉ đọc, phân công kết thúc, liên kết thu hồi; mở lại tạo đoạn mới; gộp và xóa hồ sơ tạo nhầm ≤ 7 ngày (xác thực lại), trong `apps/api/tests/integration/students/status.test.ts` (FR-003 → FR-008, FR-006, FR-064) (FR-010, SC-009); cảnh báo FR-014 khi trẻ "Đang học" không còn quan hệ "Hiệu lực" có thẩm quyền đồng ý
- [X] T044 [P] [US1] Test nháp: chỉ người tạo thấy, không cấp mã, hết hạn 7 ngày (đồng hồ test), trong `apps/api/tests/integration/students/drafts.test.ts` (FR-082a)
- [X] T045 [P] [US1] Test gợi ý dùng lại người giám hộ theo SĐT/email trong phạm vi; ngoài phạm vi chỉ `existsOutOfScope`, trong `apps/api/tests/integration/students/guardian-reuse.test.ts` (FR-011)

### Triển khai

- [X] T046 [P] [US1] Chuẩn hóa tên tiếng Việt và SĐT E.164 (R2-12), trong `apps/api/src/modules/students/core/normalize.ts`
- [X] T047 [P] [US1] Dịch vụ trùng lặp dùng `students_find_duplicates`, chỉ trả thông tin trong phạm vi, trong `apps/api/src/modules/students/core/duplicates.ts`
- [X] T048 [US1] Dịch vụ trẻ: tạo (cấp mã qua `data-model.md student_org_settings.next_code_seq`, `students.birth_month` từ `student_details.date_of_birth` + `student_details.dob_precision`), sửa (khóa lạc quan `students.version`), đổi trạng thái theo `students.enrollment_status` + `enrollments`, mở lại, trong `apps/api/src/modules/students/core/student-service.ts`; phát sự kiện dòng thời gian tạo hồ sơ/đổi trạng thái (FR-046)
- [X] T049 [US1] Người giám hộ và quan hệ cơ bản (tạo/dùng lại/sửa liên hệ; `guardian_relationships.verification_status` luôn `unverified` khi tạo; `guardian_relationships.is_primary_contact` duy nhất), trong `apps/api/src/modules/students/guardians/guardian-service.ts` (FR-010, FR-012)
- [X] T050 [US1] Nháp máy chủ (`student_profile_drafts.payload`, `.expires_at`) + job `students.purge_drafts` (gọi `students_job_purge_drafts`, data-model.md §3.3), trong `apps/api/src/modules/students/core/drafts.ts` và `apps/api/src/modules/students/jobs.ts`
- [X] T051 [US1] Gộp hồ sơ (chuyển toàn bộ dữ liệu con, `students.merged_into_id`, liên kết → `pending`) và xóa hồ sơ tạo nhầm, trong `apps/api/src/modules/students/core/merge.ts`
- [X] T052 [US1] Routes `POST /students/search`, `POST /students`, `GET/PATCH /students/{id}`, `/status`, `/enrollments`, `/merge`, `DELETE`, `/student-drafts`, `/guardians/lookup`, `POST /students/{id}/guardians`, `/settings/students` + schema Zod, trong `apps/api/src/modules/students/api/students-routes.ts` và `packages/contracts/src/v1/students/students.ts`
- [X] T053 [P] [US1] Web danh sách "Học sinh" (tìm ≥ 2 ký tự, bộ lọc FR-009, trạng thái rỗng/tải/lỗi) = màn hình quản lý FR-009a: trạng thái hồ sơ (theo học + đầy đủ), lối tắt phân công/chuyển chi nhánh/nhập Excel, "hồ sơ thiếu thông tin", không xếp hạng, trong `apps/web/app/(app)/hoc-sinh/page.tsx`
- [X] T054 [P] [US1] Web luồng tạo 3 bước (Thông tin trẻ → Người giám hộ "Bổ sung sau" → Xem lại), tự lưu nháp, cảnh báo trùng, ≤ 7 trường/màn hình, trong `apps/web/app/(app)/hoc-sinh/tao-moi/page.tsx` và `apps/web/components/students/create-wizard/`
- [X] T055 [US1] Web trang chi tiết 7 tab (ẩn tab không quyền) + tab Tổng quan + lịch sử theo học, trong `apps/web/app/(app)/hoc-sinh/[id]/layout.tsx` và `apps/web/app/(app)/hoc-sinh/[id]/page.tsx` (FR-083a); `warnings[]` trên Tổng quan và danh sách việc QL: trẻ "Đang học" thiếu quan hệ "Hiệu lực" có thẩm quyền đồng ý (FR-014); nhóm cảnh báo khác do T064 (FR-024) và T108 (FR-043a) bổ sung vào cùng `warnings[]`
- [X] T056 [US1] Nháp offline IndexedDB (chỉ S0–S2, không tệp, xóa khi đăng xuất/7 ngày/mất quyền) + route `GET /me/student-access`, trong `apps/web/lib/offline/drafts.ts` và `apps/api/src/modules/students/api/students-routes.ts`; test `apps/web/tests/unit/offline-drafts.test.ts` (TC-18, FR-073)
- [X] T057 [US1] E2E tạo trẻ trên 360 px (≤ 3 bước, trạng thái "Đã lưu trên máy / Đã đồng bộ"), trong `apps/web/tests/e2e/stub-students-create.spec.ts`
- [X] T183 [P] [US1] Ảnh chụp giao diện thực tế nhóm "tao-va-quan-ly-tre" (danh sách/quản lý, tạo trẻ 3 bước, nháp, chi tiết Tổng quan) ở 360 px và 1280 px, dữ liệu giả lập có nhãn GIẢ LẬP, chụp bằng `apps/web/tests/e2e/screenshots/002-tao-va-quan-ly-tre.spec.ts`, lưu `docs/screenshots/002/<nhóm>/` — sau T057 (DoD 10)

**Checkpoint**: US1 demo được với seed giả lập → bắt đầu buổi prototype đầu (T168).

---

## Phase 4: User Story 2 — Phân công và quyền theo từng trẻ (P1) · Lane A

**Goal**: phân công là nguồn quyền; giáo viên thấy thẻ trẻ; mất quyền ngay.
**Independent Test**: spec US2 Independent Test.

### Tests trước

- [X] T058 [P] [US2] Test phân công: người không có vai trò → `422 role_required`; một `lead_specialist`/`lead_teacher` hiệu lực; phân công chuyên môn cần M1; lịch sử không xóa, trong `apps/api/tests/integration/students/assignments.test.ts` (FR-021 → FR-023); danh sách việc "Trẻ chưa có người phụ trách" khi trẻ "Đang học" thiếu giáo viên hoặc chuyên gia, kể cả sau khi phân công tự kết thúc do vô hiệu hóa thành viên (FR-024, Edge Cases)
- [X] T059 [P] [US2] Test mất quyền ở request kế tiếp: kết thúc phân công, thu hồi vai trò, vô hiệu hóa membership, trẻ `withdrawn` (cả API và truy vấn DB), trong `apps/api/tests/isolation/student-access-loss.test.ts` (TC-02, SC-004)
- [X] T060 [P] [US2] Test giáo viên: chỉ trẻ được phân công; S1 chỉ tên liên hệ chính + cảnh báo "Hạn chế"; không thấy S2F/S3M/S3, trong `apps/api/tests/integration/students/teacher-visibility.test.ts` (TC-01, TC-27, FR-025a)
- [X] T061 [P] [US2] Test chuyên gia phạm vi chi nhánh không phân công chỉ thấy S0, trong `apps/api/tests/integration/students/specialist-scope.test.ts`

### Triển khai

- [X] T062 [US2] Dịch vụ phân công (`data-model.md student_assignments.care_role`, `.ends_on`, `.end_reason_code`), `onAssignmentChanged`, job `students.end_invalid_assignments` (gọi `students_job_end_invalid_assignments`, data-model.md §3.3), trong `apps/api/src/modules/students/core/assignment-service.ts`; phát sự kiện thêm/kết thúc phân công (FR-046)
- [X] T063 [US2] Truy vấn thẻ trẻ (FR-083: lưu ý an toàn, 3 sở thích, 3 điểm mạnh, nhu cầu hỗ trợ, tối đa 3 cách hỗ trợ đã hiệu quả, giáo viên + chuyên gia đang phụ trách, khuyến nghị đã chia sẻ rút gọn) + `listMyAssignedStudents`, trong `apps/api/src/modules/students/core/teacher-card.ts`
- [X] T064 [US2] Routes `/students/{id}/assignments`, `/student-assignments/{aid}/end`, `/me/students`, `/students/{id}/teacher-card`, trong `apps/api/src/modules/students/api/assignment-routes.ts` và `packages/contracts/src/v1/students/assignments.ts`; cảnh báo/danh sách việc "Trẻ chưa có người phụ trách" (FR-024)
- [X] T065 [P] [US2] Web quản lý phân công (chọn người có vai trò phù hợp, kết thúc có xác nhận hậu quả FR-085), trong `apps/web/components/students/assignments/`
- [X] T066 [P] [US2] Web "Học sinh" của giáo viên + `TeacherCard` một màn hình đủ 6 nội dung (thích gì, điểm mạnh, cần hỗ trợ gì, điều cần lưu ý, cách hỗ trợ đã hiệu quả, người phụ trách — không phải mở tab; ≤ 3 lưu ý an toàn không cuộn, ≤ 2 chạm), trong `apps/web/components/students/teacher-card.tsx`
- [X] T067 [US2] E2E giáo viên mở thẻ trẻ ≤ 2 chạm trên 360 px, trẻ không phân công → "không tìm thấy", trong `apps/web/tests/e2e/stub-teacher-card.spec.ts`
- [X] T184 [P] [US2] Ảnh chụp giao diện thực tế nhóm "tong-quan-giao-vien" (danh sách của giáo viên, thẻ trẻ một màn hình, phân công) ở 360 px và 1280 px, dữ liệu giả lập có nhãn GIẢ LẬP, chụp bằng `apps/web/tests/e2e/screenshots/002-tong-quan-giao-vien.spec.ts`, lưu `docs/screenshots/002/<nhóm>/` — sau T067 (DoD 10)

---

## Phase 5: User Story 3 — Đồng ý theo mục đích, sổ yêu cầu dữ liệu (P1) · Lane B

**Goal**: xác minh quan hệ V1 + ghi đồng ý cùng buổi; gate chặn đúng; rút đồng ý; sổ yêu cầu; runbook.
**Independent Test**: spec US3 Independent Test.

### Tests trước

- [X] T068 [P] [US3] Test ghi đồng ý: chỉ quan hệ `active` + thẩm quyền + `verified` (khác → `422 relationship_not_verified`, cả ở trigger DB); từng mục đích riêng; bản ghi bất biến; xác minh + ghi đồng ý một transaction, trong `apps/api/tests/integration/consent/record-consent.test.ts` (TC-28, FR-016, FR-016a)
- [X] T069 [P] [US3] Test chặn theo mục đích ở tầng nghiệp vụ: thiếu M1 (S2, mốc, phân công chuyên môn, `active`), M2 (hồ sơ khám, tài liệu y tế, lưu ý an toàn sức khỏe), M3 (ảnh); hai người giám hộ khác ý kiến → chặn, trong `apps/api/tests/integration/consent/purpose-guards.test.ts` (TC-07, FR-017, FR-020) (SC-009)
- [X] T070 [P] [US3] Test rút đồng ý: chặn ngay; dữ liệu M1/M2 ẩn trừ owner và người xử lý; tạo mục `withdrawal_followup` có hạn; khuyến nghị chia sẻ tự thu hồi; phân loại 5 nhóm FR-018c: rút M1 hoặc M2 → mục `essential_safety` chuyển `consent_review_status = needs_review` + `consent_review_owner_id`, ẩn tới khi `basis_confirmed`; `safety_note` không thiết yếu ẩn như nhóm của nó; dữ liệu nhóm 5 (audit, bản ghi đồng ý, sổ yêu cầu) giữ nguyên; không xóa dòng nào (FR-018c, FQ-4/6), trong `apps/api/tests/integration/consent/withdrawal.test.ts` (FR-018)
- [X] T071 [P] [US3] Test sổ yêu cầu dữ liệu: 4 loại + follow-up, người yêu cầu chưa xác minh, giao người xử lý, ≤ 7 ngày/quá hạn trong danh sách việc, chỉ owner/QL đóng, audit đủ, trong `apps/api/tests/integration/consent/data-requests.test.ts` (TC-22, SC-015) (FR-018a)
- [X] T072 [P] [US3] Test phiên bản văn bản đồng ý và lọc trẻ theo phiên bản cũ, trong `apps/api/tests/integration/consent/form-versions.test.ts` (FR-019)
- [X] T073 [P] [US3] Test khóa nền tảng: chỉ QT SaaS đổi (MFA, xác thực lại, lý do, audit); `app_user` không ghi được; V2 bị khóa → `422 method_locked`, trong `apps/api/tests/integration/consent/data-controls.test.ts` (FR-027b, FR-069)

### Triển khai

- [X] T074 [US3] Xác minh quan hệ V1 (`data-model.md guardian_relationships.verification_method`, `.evidence_types` chỉ mã loại, `.verified_by`), khóa V2/hàng loạt theo `org_data_controls.guardian_v2_enabled`, `.bulk_verification_enabled`, trong `apps/api/src/modules/students/guardians/verification.ts`
- [X] T075 [US3] Cài đặt `ConsentSubjectDirectory` (`relationshipCanConsent`, `studentExistsInScope`, `onPurposeWithdrawn` — thu hồi khuyến nghị, đặt `needs_review` cho mục `essential_safety` qua interface `students` của lane C, FR-018c) và đăng ký lúc khởi động, trong `apps/api/src/modules/students/guardians/consent-directory.ts`
- [X] T076 [US3] Dịch vụ ghi đồng ý (`consent_records.guardian_relationship_id`, `.method`, `consent_record_items.decision`, `.purpose_version`), trong `apps/api/src/modules/consent/application/consent-service.ts`; phát sự kiện ghi nhận đồng ý S1 (FR-046)
- [X] T077 [US3] Dịch vụ rút đồng ý + tạo `withdrawal_followup` (`data_subject_requests.request_type`, `.due_on` từ `consent_org_settings.dsr_due_days`), trong `apps/api/src/modules/consent/application/withdrawal.ts`; phát sự kiện rút đồng ý S1 (FR-018, FR-046)
- [X] T078 [US3] Sổ yêu cầu dữ liệu (`data_subject_requests.status`, `.requester_verified`, `.assignee_user_id`, `.runbook_step`) + job `consent.dsr_due_reminders`, trong `apps/api/src/modules/consent/application/data-requests.ts` và `apps/api/src/modules/consent/jobs.ts` (FR-018a; job đọc qua `consent_job_due_requests`, data-model.md §3.3)
- [X] T079 [P] [US3] Phiên bản văn bản đồng ý (`consent_form_versions.is_sample`), cài đặt hạn yêu cầu, khóa nền tảng (`platform_set_data_controls`), trong `apps/api/src/modules/consent/application/forms.ts`, `settings.ts`, `data-controls.ts`
- [X] T080 [US3] Routes consent + `POST /students/{id}/intake/verify-and-consent` + `POST /guardian-relationships/{rid}/verify` + endpoint nền tảng data-controls + schema Zod, trong `apps/api/src/modules/consent/api/routes.ts` và `packages/contracts/src/v1/consent/`
- [X] T081 [P] [US3] Web tab Người giám hộ — phần đồng ý: huy hiệu theo mục đích (có chữ), ghi đồng ý, rút đồng ý có xác nhận hậu quả, nhãn "MẪU — CHƯA DUYỆT PHÁP LÝ", trong `apps/web/components/students/consent/`
- [X] T082 [P] [US3] Web luồng tiếp nhận liền mạch "Xác minh quan hệ → Ghi đồng ý" (FR-016a), trong `apps/web/components/students/intake-flow.tsx`
- [X] T083 [P] [US3] Web sổ yêu cầu dữ liệu (danh sách việc ≤ 7 ngày/quá hạn, giao, đóng), trong `apps/web/app/(app)/yeu-cau-du-lieu/page.tsx`
- [X] T084 [US3] Viết 6 runbook R1–R6 (ai thực hiện, bước, bằng chứng tối thiểu, sự kiện audit, hạn; phần pháp lý "chờ xác nhận trước G3 (NB-03)"), trong `infra/runbooks/002-r1-access-export.md` … `infra/runbooks/002-r6-split-merged.md` (FR-018b)
- [X] T185 [P] [US3] Ảnh chụp giao diện thực tế nhóm "dong-y-va-yeu-cau-du-lieu" (luồng xác minh + đồng ý, huy hiệu đồng ý, rút đồng ý, sổ yêu cầu dữ liệu) ở 360 px và 1280 px, dữ liệu giả lập có nhãn GIẢ LẬP, chụp bằng `apps/web/tests/e2e/screenshots/002-dong-y-va-yeu-cau-du-lieu.spec.ts`, lưu `docs/screenshots/002/<nhóm>/` — sau T083 (DoD 10)
- [ ] T085 [HUMAN] [US3] Diễn tập 6 runbook một lần bằng dữ liệu giả lập, ghi người chịu trách nhiệm và kết quả vào `specs/002-student-profile/validation/runbook-drill.md` (DoD 9) — không chặn

---

## Phase 6: User Story 4 — Hồ sơ khám, mở có lý do, khuyến nghị chia sẻ (P1) · Lane C

**Goal**: lưu nguyên văn, xác minh người thứ hai, bất biến, S3 hai lớp, mở có lý do 30 phút, chia sẻ khuyến nghị cho GV.
**Independent Test**: spec US4 Independent Test.

### Tests trước

- [X] T086 [P] [US4] Test tạo hồ sơ khám cần M2; `unverified`; loại `diagnosis` với nguồn `facility_direct` bị từ chối (Hiến chương I); Chủ TT/QL tạo được khi chưa mở có lý do nhưng không đọc lại nội dung (data-model.md §3.2); nhãn nguồn "Cơ sở bên ngoài"; không có trường/endpoint nào sinh/sửa/suy diễn kết quả (quét schema contracts), trong `apps/api/tests/integration/students/external-assessments.test.ts` (TC-09, FR-031, FR-032) (SC-007)
- [X] T087 [P] [US4] Test xác minh người thứ hai, không xác minh được, bất biến sau xác minh (UPDATE bị trigger chặn), đính chính, thay thế, tóm tắt chỉ từ bản đã xác minh, trong `apps/api/tests/integration/students/external-assessment-integrity.test.ts` (TC-04, TC-08, FR-034 → FR-037)
- [X] T088 [P] [US4] Test mở có lý do: owner/QL/CG tư vấn không lý do → chỉ siêu dữ liệu; có lý do → nội dung + audit lý do; hết 30 phút; mở trẻ khác kết thúc phiên cũ; lý do 2 cần mã yêu cầu dữ liệu; CG phụ trách xem không cần lý do; GV không thấy cả siêu dữ liệu, trong `apps/api/tests/integration/students/sensitive-access.test.ts` (TC-21, TC-27, FR-033, FR-033a)
- [X] T177 [P] [US4] Test âm FQ-2 "lý do không tạo quyền": Giáo viên được phân công, Chuyên gia không phân công/phân công đã kết thúc, QL chi nhánh khác, Hành chính, Phụ huynh gửi `POST /students/{id}/sensitive-access` với lý do hợp lệ → từ chối (404 + audit `access.denied`), không tạo phiên; INSERT trực tiếp `sensitive_access_sessions` bằng `app_user` với ngữ cảnh đó → `WITH CHECK` chặn; dòng phiên được chèn sẵn (fixture owner DB) cho người không có grant → `app_student_levels` không có `S3`, đọc `external_assessment_contents` → 0 dòng; kết thúc phân công khi phiên đang mở → mất `S3` ở request kế tiếp, trong `apps/api/tests/isolation/sensitive-access-no-grant.test.ts` (TC-29, FR-033a, FR-033b, SC-014)
- [X] T089 [P] [US4] Test khuyến nghị chia sẻ: chỉ CG phụ trách, chỉ nguồn đã xác minh, GV thấy kèm "Theo [cơ sở], ngày", có lịch sử sửa, tự thu hồi khi đính chính/thay thế/rút M2; thiếu `confirmFaithful` → 422; `sourceVersion` lệch → `409 source_changed`; lưu `source_version` + `source_recommendations_sha256` đúng bản gốc; người có S3M mở được nguồn đúng phiên bản, GV không thấy `source`, trong `apps/api/tests/integration/students/shared-recommendations.test.ts` (TC-27, TC-33, FR-033c)
- [X] T090 [P] [US4] Test tài liệu S3: liên kết ≤ 5 phút, mỗi lần tải có audit, tệp khác `clean` (`pending`/`failed`/`infected`) → `409 file_not_ready`, xóa mềm bị chặn khi là căn cứ hồ sơ hiệu lực, trong `apps/api/tests/integration/students/student-documents.test.ts` (TC-12, FR-050 → FR-053)

### Triển khai

- [X] T091 [US4] Dịch vụ hồ sơ khám (`data-model.md external_assessments.record_type`, `.verification_status`, `.verified_by`, `.corrects_id`, `.superseded_by_id`; `external_assessment_contents.verbatim_result`, `.classification_code`, `.center_specialist_note`), trong `apps/api/src/modules/students/records/external-assessments.ts` + chặn `diagnosis` không do phụ huynh cung cấp; ghi nội dung không dùng `RETURNING` (data-model.md §3.2)
- [X] T092 [US4] Dịch vụ mở có lý do (`sensitive_access_sessions.reason_code`, `.note`, `.expires_at`, `.dsr_id`), trong `apps/api/src/modules/students/access/sensitive-access.ts`
- [X] T093 [US4] Dịch vụ khuyến nghị chia sẻ (`shared_recommendations.text`, `.revoked_reason`, `.facility_name`, `.examined_on` sao chép từ hồ sơ gốc; `.source_version`, `.source_recommendations_sha256`, `.confirmed_faithful_at` — FQ-7) + thu hồi tự động gọi từ đính chính/thay thế/`onPurposeWithdrawn`, trong `apps/api/src/modules/students/records/shared-recommendations.ts`
- [X] T094 [US4] Dịch vụ tài liệu + mục đích tệp `student_document`/`student_photo` với `canRead` theo `student_documents.sensitivity`, ảnh đại diện cần M3 (`data-model.md students.photo_file_id` chỉ đặt khi M3 `granted`), chụp từ camera, tài liệu S3 ghi theo policy INSERT tách (data-model.md §3.2), trong `apps/api/src/modules/students/documents/document-service.ts`
- [X] T095 [US4] Routes hồ sơ khám, mở có lý do, khuyến nghị, tài liệu, ảnh + schema Zod, trong `apps/api/src/modules/students/api/records-routes.ts` và `packages/contracts/src/v1/students/records.ts`
- [X] T096 [US4] Phát sự kiện dòng thời gian (loại đã đăng ký ở T033) `student.assessment.*` (mức S3M, tóm tắt không nội dung), `student.document.added`, trong `apps/api/src/modules/students/timeline/types-002.ts`
- [X] T097 [P] [US4] Web tab Hồ sơ khám: danh sách siêu dữ liệu, hộp thoại mở có lý do (5 lý do + ghi chú, đồng hồ 30 phút), xem nội dung "Theo [cơ sở], ngày …", xác minh, đính chính, chia sẻ khuyến nghị (ô xác nhận "không làm sai lệch nội dung chuyên môn", liên kết tới bản nguồn đúng phiên bản), trong `apps/web/app/(app)/hoc-sinh/[id]/ho-so-kham/page.tsx`
- [X] T098 [P] [US4] Web tab Tài liệu: tải lên theo loại, chụp từ camera (FR-054), trạng thái "Đang kiểm tra an toàn tệp" / "Chưa xác nhận an toàn — đang thử lại" (không mã kỹ thuật), xóa mềm, trong `apps/web/app/(app)/hoc-sinh/[id]/tai-lieu/page.tsx`
- [X] T186 [P] [US4] Ảnh chụp giao diện thực tế nhóm "ho-so-kham" (siêu dữ liệu, mở có lý do, xem nội dung, chia sẻ khuyến nghị, tài liệu đang kiểm tra) ở 360 px và 1280 px, dữ liệu giả lập có nhãn GIẢ LẬP, chụp bằng `apps/web/tests/e2e/screenshots/002-ho-so-kham.spec.ts`, lưu `docs/screenshots/002/<nhóm>/` — sau T097, T098 (DoD 10)

---

## Phase 7: User Story 5 — Hồ sơ phát triển, điểm mạnh, sở thích, nhu cầu hỗ trợ (P2) · Lane C

**Goal**: 9 lĩnh vực + mục có cấu trúc, phiên bản, nguồn bắt buộc, trạng thái tường minh, trạng thái đầy đủ.
**Independent Test**: spec US5 Independent Test.

### Tests trước

- [X] T099 [P] [US5] Test lĩnh vực: phiên bản mới mỗi lần lưu, nguồn bắt buộc, không chọn N1/N6, chỉ CG phụ trách sửa, khóa lạc quan 409, trong `apps/api/tests/integration/students/development-profile.test.ts` (TC-26, FR-038, FR-041, FR-042, FR-044)
- [X] T100 [P] [US5] Test mục có cấu trúc theo `kind`: kiểm tra `details`, `sensitivity` sinh đúng (S2F cho yếu tố gia đình, mong muốn chưa chia sẻ), GV thêm nhanh 1 trường với N3 mặc định, trạng thái nhóm gồm "Không có lưu ý", không xóa cứng, trong `apps/api/tests/integration/students/profile-items.test.ts` (FR-039 → FR-040b, FR-043, FR-025a)
- [X] T101 [P] [US5] Test lịch sử phiên bản và so sánh thêm/bớt/sửa, trong `apps/api/tests/integration/students/revisions.test.ts` (FR-041)
- [X] T102 [P] [US5] Test trạng thái đầy đủ 8 nhóm theo quyền người xem, cảnh báo trẻ "Đang học" thiếu nhóm, trong `apps/api/tests/unit/students/completeness.test.ts` (FR-043a)
- [X] T178 [P] [US5] Test lưu ý an toàn thiết yếu (FR-018c): chỉ `safety_note` đặt được `essential_safety` (lý do bắt buộc, audit); sau rút M1 hoặc M2: `needs_review` + người chịu trách nhiệm, GV không thấy tới khi `confirm_basis` (ghi chú 10–300), sau đó GV thấy tối thiểu (`content` + "Cần rà soát", không `details`); `hide` → ẩn, không xóa; mục không thiết yếu không được `confirm_basis`; parity với `app_student_levels`, trong `apps/api/tests/integration/students/essential-safety.test.ts` (TC-30, FR-018c)
- [X] T103 [P] [US5] Test data contract cho feature sau: `getPlanningProfile` không trả hồ sơ chưa xác minh; `getAiMinimalView` trả `allowed:false` khi gate chặn và không có tên/ngày sinh/S1/S2F/S3 khi cho phép; `listMyAssignedStudents`, `getStudentChip`, `queryTimeline`, trong `apps/api/tests/integration/students/data-contracts.test.ts` (FR-017a, Điểm mở rộng)

### Triển khai

- [X] T104 [US5] Dịch vụ hồ sơ phát triển (`data-model.md development_profile_domains.data_state`, `.source_code`, `.version`), trong `apps/api/src/modules/students/records/development-profile.ts`; phát sự kiện cập nhật hồ sơ phát triển (FR-046)
- [X] T105 [US5] Dịch vụ mục có cấu trúc (`student_profile_items.kind`, `.category`, `.details`, `.shared_with_teachers`, `.source_code`, `.status`, `.occurred_on`) + trạng thái nhóm (`student_profile_section_states.state`), trong `apps/api/src/modules/students/records/profile-items.ts`
- [X] T106 [P] [US5] Phiên bản dùng chung (`record_revisions.revision_no`, `.sensitivity`, `.snapshot`) + diff, trong `apps/api/src/modules/students/records/revisions.ts`
- [X] T107 [P] [US5] Kết quả đánh giá giáo dục đã có (`prior_educational_assessments.source_code`, `.corrects_id`, `.correction_reason`), trong `apps/api/src/modules/students/records/prior-assessments.ts` (FR-038a)
- [X] T108 [P] [US5] Tính trạng thái đầy đủ (FR-043a) và cảnh báo "thiếu nhóm cần thiết" vào `warnings[]` (FR-043a), trong `apps/api/src/modules/students/core/completeness.ts`
- [X] T179 [US5] Dịch vụ + route `POST /profile-items/{pid}/essential-safety`, `POST /profile-items/{pid}/consent-review` (`data-model.md student_profile_items.essential_safety`, `.consent_review_status`, `.consent_review_owner_id`, `.safety_basis_note`), interface cho `onPurposeWithdrawn`, mục "Cần rà soát" đứng đầu danh sách việc QL, trong `apps/api/src/modules/students/records/consent-review.ts` và `apps/api/src/modules/students/api/profile-routes.ts` (FR-018c)
- [X] T109 [US5] Interface công khai `getPlanningProfile`, `getAiMinimalView`, `getPseudonymLabel`, `getStudentChip` trong `apps/api/src/modules/students/index.ts`
- [X] T110 [US5] Routes hồ sơ phát triển, mục, trạng thái nhóm, phiên bản, đánh giá giáo dục + schema Zod, trong `apps/api/src/modules/students/api/profile-routes.ts` và `packages/contracts/src/v1/students/profile.ts`
- [X] T111 [P] [US5] Web tab Đánh giá phát triển (9 lĩnh vực, "Chưa có thông tin", đánh giá giáo dục đã có, chỗ dành cho 004), trong `apps/web/app/(app)/hoc-sinh/[id]/danh-gia/page.tsx`
- [X] T180 [P] [US5] Web: bật/tắt "Lưu ý an toàn thiết yếu" (có lý do), huy hiệu "Cần rà soát", màn hình rà soát của người chịu trách nhiệm (xác nhận căn cứ / ẩn), trong `apps/web/components/students/safety-review/` (FR-018c, FR-081a)
- [X] T181 [US5] Góc nhìn chuyên gia một màn hình (FR-083b): route `GET /students/{id}/specialist-overview` (dùng `getPlanningProfile`, không quyền mới) trong `apps/api/src/modules/students/api/profile-routes.ts` + thành phần web `apps/web/components/students/specialist-overview/` gắn vào tab Tổng quan (T055) theo vai trò đang chọn — không thêm tab; test `apps/api/tests/integration/students/specialist-overview.test.ts` (GV/HC không truy cập; S3 chỉ siêu dữ liệu khi chưa có S3)
- [X] T112 [P] [US5] Web tab Điểm mạnh và nhu cầu hỗ trợ + "Thêm ghi nhận nhanh" (≤ 30 giây), trong `apps/web/app/(app)/hoc-sinh/[id]/diem-manh/page.tsx` và `apps/web/components/students/quick-add-sheet.tsx`
- [X] T187 [P] [US5] Ảnh chụp giao diện thực tế nhóm "goc-nhin-chuyen-gia" (góc nhìn chuyên gia, đánh giá phát triển, điểm mạnh và nhu cầu hỗ trợ, rà soát lưu ý an toàn) ở 360 px và 1280 px, dữ liệu giả lập có nhãn GIẢ LẬP, chụp bằng `apps/web/tests/e2e/screenshots/002-goc-nhin-chuyen-gia.spec.ts`, lưu `docs/screenshots/002/<nhóm>/` — sau T111, T112, T180, T181 (DoD 10)

---

## Phase 8: User Story 6 — Liên kết tài khoản phụ huynh (P2) · Lane A

**Goal**: liên kết → xác minh → "Con của tôi"; thu hồi; không tự cấp quyền vì trùng.
**Independent Test**: spec US6 Independent Test.

### Tests trước

- [X] T113 [P] [US6] Test vòng đời liên kết `pending/verified/rejected/revoked`, tự xác minh bị từ chối, "Hạn chế" thu hồi ngay, đổi loại quan hệ → `pending`, trẻ `withdrawn`/`merged` thu hồi, trùng email/SĐT/tên không tạo liên kết, trong `apps/api/tests/integration/students/guardian-links.test.ts` (TC-03, TC-23, FR-026 → FR-028)
- [X] T114 [P] [US6] Test phụ huynh chỉ thấy P0 của con đã xác minh; vai trò Phụ huynh không bao phủ CN của trẻ → không thấy; người nhiều vai trò ở vai trò Phụ huynh không đọc được S3 (DB), trong `apps/api/tests/isolation/parent-access.test.ts` (TC-03)
- [X] T115 [P] [US6] Test `listInfoRecipients` chỉ quan hệ đã xác minh, hiệu lực, được liên hệ, trong `apps/api/tests/integration/students/info-recipients.test.ts` (TC-28, FR-013a)

### Triển khai

- [X] T116 [US6] Dịch vụ liên kết (`data-model.md guardian_account_links.status`, `.verified_by`, `.revoke_reason_code`) + thông báo trong ứng dụng (FR-030), trong `apps/api/src/modules/students/guardians/account-links.ts`; phát sự kiện liên kết (FR-046)
- [X] T117 [US6] Chuyển "Hạn chế"/kết thúc quan hệ (`guardian_relationships.status`, `.restriction_reason_code`), cảnh báo "Không cung cấp thông tin cho người này", trong `apps/api/src/modules/students/guardians/relationship-lifecycle.ts` (FR-013)
- [X] T118 [US6] `GET /me/children`, `listInfoRecipients`, `listVerifiedChildrenOfCurrentParent` + routes liên kết, trong `apps/api/src/modules/students/api/guardian-routes.ts` và `packages/contracts/src/v1/students/guardians.ts` (FR-029)
- [X] T119 [P] [US6] Web tab Người giám hộ: liên kết tài khoản, xác minh, từ chối, thu hồi, cảnh báo "Hạn chế", trong `apps/web/components/students/guardians/`
- [X] T120 [P] [US6] Web "Con của tôi" (P0, "Đang chờ trung tâm xác minh"), trong `apps/web/app/(app)/con-cua-toi/page.tsx` (FR-029)

---

## Phase 9: User Story 7 — Nhập dữ liệu Excel/CSV (P2) · Lane D

**Goal**: nhập an toàn, xem trước, sửa ô, chống trùng, idempotent, hoàn tác.
**Independent Test**: spec US7 Independent Test (150 dòng, 10 lỗi, 6 trùng, 3 cặp trùng, cột khác mẫu).

### Tests trước

- [X] T121 [P] [US7] Test an toàn tệp: `.xlsm/.xls/.xlsb`, `vbaProject.bin`, `macroEnabled`, `externalLinks`, > 2.000 mục ZIP, > 50 MB sau giải nén, tỉ lệ nén > 100, > 10 MB, > 5.000 dòng, EICAR, trong `apps/api/tests/unit/imports/file-safety.test.ts` (TC-24, FR-056a)
- [X] T122 [P] [US7] Test CSV: BOM, UTF-8 nghiêm ngặt → windows-1258, `,` `;` tab, ngoặc kép/xuống dòng trong ô, trong `apps/api/tests/unit/imports/csv.test.ts` (FR-056)
- [X] T123 [P] [US7] Test gợi ý ánh xạ (tên không dấu/viết tắt), gộp "Họ"+"Tên", tách "Họ tên mẹ – SĐT", ngày `dd/mm/yyyy`/`yyyy-mm-dd`/số Excel/mơ hồ, trong `apps/api/tests/unit/imports/mapping.test.ts` (FR-057)
- [X] T124 [P] [US7] Test lô đầy đủ với 3 tệp giả lập: lỗi đúng số dòng/cột/lý do; trùng trong tệp + với hồ sơ có sẵn + người giám hộ; quyết định `skip/fill_empty/create_new`; không ghi đè, không tự gộp; CN ngoài phạm vi = lỗi; cột chẩn đoán bị bỏ; khóa dữ liệu thật; quan hệ nhập luôn `unverified`, trong `apps/api/tests/integration/imports/batch-flow.test.ts` (TC-10, TC-11, SC-002) (FR-059)
- [X] T125 [P] [US7] Test idempotent và vòng đời: chạy lại sau gián đoạn, nhập lại cùng tệp (nhận diện `file_sha256`), khóa chi nhánh, hủy ở từng trạng thái, sửa ô → kiểm tra lại, hoàn tác ≤ 48 giờ và > 48 giờ, hồ sơ có dữ liệu phát sinh liệt kê xử lý tay, trong `apps/api/tests/integration/imports/idempotency-undo.test.ts` (TC-10, TC-24, FR-060, FR-063, FR-063a)
- [X] T126 [P] [US7] Test cột S2 (FQ-3): chỉ áp cho trẻ có M1 tại lúc áp dụng; trẻ chưa có M1/mới → trường bị từ chối hiện ở `GET /imports/{bid}/rows` (`rejectedFields`) và `GET /imports/{bid}/result`, dòng "Cảnh báo"; giá trị bị từ chối **không** có trong `import_rows.raw`/`.normalized`/`.filled_fields`, log kỹ thuật, audit, báo cáo lỗi (quét chuỗi giả lập); M1 bị rút giữa validate và apply → `consent_withdrawn`; nhập lại sau khi có M1 hai lần → không mục trùng, trong `apps/api/tests/integration/imports/s2-consent.test.ts` (TC-31, FR-056, FR-058, FR-060, SC-016)
- [X] T127 [P] [US7] Test báo cáo lỗi chống formula injection, hết hạn 24 giờ; xóa tệp nguồn + staging sau 7 ngày/khi hủy, trong `apps/api/tests/integration/imports/retention.test.ts` (FR-058, FR-061)

### Triển khai

- [X] T128 [P] [US7] Tiền kiểm ZIP bằng `yauzl` (giới hạn R2-11), trong `apps/api/src/modules/imports/infra/zip-inspect.ts`
- [X] T129 [P] [US7] `SpreadsheetReader`: XLSX (exceljs streaming, giá trị đã lưu, bộ đếm byte) và CSV tự phân tích, trong `apps/api/src/modules/imports/infra/xlsx-reader.ts` và `apps/api/src/modules/imports/infra/csv.ts`
- [X] T130 [US7] Ánh xạ, chuẩn hóa, kiểm tra từng dòng (`data-model.md import_rows.status`, `.issues`, `.has_formula`, `.duplicate_candidates`, `.decision`, `.rejected_fields` — loại trường S2 thiếu M1 trước khi ghi staging), trong `apps/api/src/modules/imports/domain/`
- [X] T131 [US7] Lô và máy trạng thái (`import_batches.status`, `.file_sha256`, `.row_count` ≤ 5.000, `.undo_deadline`, `.purge_after`; `import_branch_locks.branch_id`), trong `apps/api/src/modules/imports/application/batch-service.ts` (FR-062: ghi nhật ký lô, tham chiếu lô trên hồ sơ)
- [X] T132 [US7] Job `imports.inspect`/`validate`/`apply` (khối 100 dòng, `import_rows.applied_at`, `.result_refs`, `.filled_fields`)/`undo`/`purge`, trong `apps/api/src/modules/imports/jobs.ts`; `notifyUser` khi lô xong (FR-060); `apply` gọi `openConsentCheckpoint` M1 mỗi trẻ trước khi ghi trường S2, bỏ qua mục S2 trùng khi nhập lại (FR-017b, FQ-3); chỉ đọc tệp `clean`; `imports.purge` gọi `imports_job_purge` (data-model.md §3.3)
- [X] T133 [US7] `students.importApi` (`findDuplicates`, `createFromImport` dùng `students.import_row_id` UNIQUE, `fillEmptyFromImport`, `listDependentsOf`, `undoImported`), trong `apps/api/src/modules/students/core/import-api.ts`
- [X] T134 [P] [US7] Mẫu ánh xạ theo tổ chức (`import_mapping_templates.name`) + tệp mẫu XLSX (hướng dẫn tiếng Việt, dòng GIẢ LẬP), trong `apps/api/src/modules/imports/application/templates.ts`
- [X] T135 [US7] Routes nhập + schema Zod, trong `apps/api/src/modules/imports/api/routes.ts` và `packages/contracts/src/v1/imports/`
- [X] T136 [P] [US7] Web luồng nhập 5 bước (tải lên → chọn trang tính → ánh xạ → xem trước có sửa ô/quyết định trùng + trường bị từ chối kèm lý do dễ hiểu → kết quả có số trường bị từ chối và hướng dẫn nhập lại/hoàn tác), trong `apps/web/app/(app)/hoc-sinh/nhap-du-lieu/`
- [X] T137 [US7] E2E nhập tệp giả lập 150 dòng và hoàn tác, trong `apps/web/tests/e2e/stub-students-import.spec.ts`
- [X] T188 [P] [US7] Ảnh chụp giao diện thực tế nhóm "nhap-excel" (5 bước nhập, xem trước có trường bị từ chối, kết quả, hoàn tác) ở 360 px và 1280 px, dữ liệu giả lập có nhãn GIẢ LẬP, chụp bằng `apps/web/tests/e2e/screenshots/002-nhap-excel.spec.ts`, lưu `docs/screenshots/002/<nhóm>/` — sau T137 (DoD 10)

---

## Phase 10: User Story 8 — Dòng thời gian phát triển (P2) · Lane C

**Goal**: sự kiện 002 trên khung chung, lọc, ẩn theo quyền, mốc thủ công.
**Independent Test**: spec US8 Independent Test.

- [X] T138 [P] [US8] Test dòng thời gian: thứ tự theo ngày xảy ra + hiển thị ngày ghi; GV không thấy sự kiện S3M/S2F/S1 (không tiêu đề, không số lượng); mốc GV với nhãn N3, sửa giữ lịch sử, trong `apps/api/tests/integration/students/timeline.test.ts` (FR-045 → FR-049, US8)
- [X] T139 [US8] Phát sự kiện từ dịch vụ của lane C (hồ sơ khám, tài liệu, mục có cấu trúc, mốc — cùng transaction) và kiểm đủ danh mục FR-046 đã đăng ký ở T033; dịch vụ lane A/B tự phát sự kiện trong task của mình (T048, T062, T076, T077, T116, T147), sự kiện chuyển chi nhánh kiểm ở T146 — không sửa thư mục lane khác, trong `apps/api/src/modules/students/records/` và `apps/api/src/modules/students/documents/` (FR-046)
- [X] T140 [US8] Route `GET /students/{id}/timeline` (lọc loại, khoảng thời gian, lĩnh vực), trong `apps/api/src/modules/students/api/timeline-routes.ts`
- [X] T141 [P] [US8] Web tab Lịch sử: dòng thời gian, bộ lọc, thêm mốc nhanh, trong `apps/web/app/(app)/hoc-sinh/[id]/lich-su/page.tsx`

---

## Phase 11: User Story 9 — Truy vết truy cập hồ sơ trẻ (P2) · Lane E

**Goal**: "Lịch sử truy cập" theo trẻ, đủ sự kiện nhạy cảm, không nội dung.
**Independent Test**: spec US9 Independent Test.

- [X] T142 [P] [US9] Test lịch sử truy cập: Chủ TT thấy đủ; QL CN chỉ sự kiện theo chi nhánh **tại thời điểm** sự kiện; có sự kiện bị từ chối; không nội dung trẻ, trong `apps/api/tests/integration/students/access-log.test.ts` (TC-14, FR-077)
- [X] T143 [P] [US9] Test gộp xem S1–S2 trong 15 phút, S3 và tải tệp ghi từng lần; mọi action FR-074 có sự kiện đủ trường, trong `apps/api/tests/integration/students/audit-coverage.test.ts` (TC-14, FR-074, FR-075, SC-005) (FR-062)
- [X] T144 [US9] Dịch vụ + route `GET /students/{id}/access-log`, trong `apps/api/src/modules/students/access/access-log.ts`
- [X] T145 [P] [US9] Web mục "Lịch sử truy cập" (Chủ TT/QL) trong tab Lịch sử, trong `apps/web/components/students/access-log.tsx`

---

## Phase 12: User Story 10 — Chuyển chi nhánh (P3) · Lane A

**Goal**: đề nghị/chấp nhận/chuyển trực tiếp, lịch sử đi theo trẻ, mất quyền chi nhánh cũ.
**Independent Test**: spec US10 Independent Test.

- [X] T146 [P] [US10] Test chuyển: đề nghị/chấp nhận, chuyển trực tiếp, hết hạn 14 ngày, CN đích ngừng hoạt động, giữ 100% lịch sử, GV CN cũ mất quyền trừ người được giữ, quan hệ đã xác minh giữ nguyên, nhắc cấp vai trò PH, trong `apps/api/tests/integration/students/transfers.test.ts` (TC-15, SC-011) (FR-078 → FR-080)
- [X] T147 [US10] Dịch vụ chuyển (`data-model.md branch_transfers.status`, `.expires_at`, `.kept_assignment_ids`; đóng/mở `enrollments.ends_on`; `students.current_branch_id`) + job `students.expire_transfers`, `students.apply_transfer`, trong `apps/api/src/modules/students/core/transfer-service.ts`; gọi `students_job_expire_transfers`/`students_job_apply_transfer` (data-model.md §3.3); phát sự kiện chuyển chi nhánh (FR-046)
- [X] T148 [US10] Routes chuyển chi nhánh + schema Zod, trong `apps/api/src/modules/students/api/transfer-routes.ts` và `packages/contracts/src/v1/students/transfers.ts`
- [X] T149 [P] [US10] Web đề nghị/duyệt chuyển + cảnh báo trẻ ở CN ngừng hoạt động, trong `apps/web/app/(app)/hoc-sinh/chuyen-chi-nhanh/page.tsx`
- [X] T189 [P] [US10] Ảnh chụp giao diện thực tế nhóm "chuyen-chi-nhanh" (đề nghị, duyệt, cảnh báo chi nhánh ngừng hoạt động) ở 360 px và 1280 px, dữ liệu giả lập có nhãn GIẢ LẬP, chụp bằng `apps/web/tests/e2e/screenshots/002-chuyen-chi-nhanh.spec.ts`, lưu `docs/screenshots/002/<nhóm>/` — sau T149 (DoD 10)

---

## Phase 13: User Story 11 — Xuất dữ liệu theo quyền, bí danh hóa (P3) · Lane E

**Goal**: danh sách CSV/XLSX, bí danh hóa, trọn bộ một trẻ.
**Independent Test**: spec US11 Independent Test.

- [X] T150 [P] [US11] Test xuất danh sách: QL chỉ CN mình, xác thực lại + MFA, 24 giờ, chỉ người yêu cầu tải, không S3, S2F theo quyền, GV không có chức năng, chống formula injection, trong `apps/api/tests/integration/students/exports.test.ts` (TC-13, FR-065)
- [X] T151 [P] [US11] Test bí danh hóa: 0 định danh trực tiếp, 0 văn bản tự do, tuổi theo tháng, mã mới mỗi lần, nhóm < 5 → "khác", dòng ghi chú "vẫn là dữ liệu cá nhân", trong `apps/api/tests/unit/students/pseudonymized-export.test.ts` (SC-010, FR-067)
- [X] T152 [P] [US11] Test gói trọn bộ: JSON + CSV + PDF + tệp gốc sạch; S3 chỉ khi có phiên mở có lý do (lý do 5); lý do bắt buộc; audit, trong `apps/api/tests/integration/students/bundle-export.test.ts` (FR-066)
- [X] T153 [US11] Exporter danh sách `students.list|guardians|enrollments|assignments|consents|profile`, trong `apps/api/src/modules/students/export/list-exporters.ts` (FR-065, FR-068)
- [X] T154 [US11] Exporter bí danh hóa `students.pseudonymized`, trong `apps/api/src/modules/students/export/pseudonymized.ts`
- [X] T155 [US11] Exporter gói trọn bộ + PDF tóm tắt (pdfkit, font tự host, nhãn GIẢ LẬP), trong `apps/api/src/modules/students/export/bundle.ts`
- [X] T156 [P] [US11] Web chọn loại xuất và xuất trọn bộ một trẻ (lý do, xác thực lại), trong `apps/web/components/students/export-dialog.tsx`

---

## Phase 14: Polish, kiểm chứng và yêu cầu xuyên suốt

- [X] T157 [P] Mở rộng quét log/audit sau bộ test với họ tên trẻ, ngày sinh, tên tệp, nội dung hồ sơ khám giả lập, giá trị S2 bị từ chối khi nhập (FQ-3), trong `apps/api/tests/security/leak-scan.test.ts` (TC-17, FR-072, FR-076)
- [X] T158 [P] Test URL/thông báo không chứa dữ liệu trẻ (route matrix kiểm query string; mẫu thông báo), trong `apps/api/tests/security/student-pii-surfaces.test.ts` (FR-072)
- [X] T159 [P] Đo hiệu năng danh sách + thẻ trẻ với seed 1.400 trẻ (200/CN) trên 4G mô phỏng, trong `apps/web/tests/perf/student-list-load.spec.ts`; ghi số đo thật (SC-012)
- [X] T160 [P] Kiểm tra accessibility (axe) cho mọi màn hình 002 ở 360 px và 1280 px, trong `apps/web/tests/e2e/a11y-students.spec.ts` (FR-081)
- [X] T182 [P] Test nội dung giao diện (FR-081a): quét `apps/web/messages/vi.ts` và ảnh chụp DOM các màn hình 002 — không có mã kỹ thuật (`S0`–`S3`, `M1`–`M5`, `N1`–`N6`, `pending`, `failed`, mã lỗi API), không thành phần xếp hạng/so sánh trẻ hoặc giáo viên, trong `apps/web/tests/unit/ui-copy-002.test.ts`
- [X] T161 E2E toàn hệ thống TC-19 (tạo trẻ → xác minh + đồng ý → phân công → GV mở thẻ trẻ → thêm sở thích → CG thêm hồ sơ khám, người thứ hai xác minh, chia sẻ khuyến nghị → dòng thời gian) trên 360 px, trong `apps/web/tests/e2e/full-002-student-flow.spec.ts`
- [X] T162 [P] Cập nhật mô hình đe dọa cho bề mặt mới (tệp y tế, nhập liệu, liên kết phụ huynh, mở có lý do, gói xuất), trong `specs/002-student-profile/threat-model.md` (DoD 7)
- [X] T163 Chạy quickstart.md §2–§3 với seed giả lập; ghi kết quả thật (đạt/không đạt/bỏ qua) vào `specs/002-student-profile/acceptance-report.md`
- [X] T164 Chạy `pnpm db:migrate:roundtrip`, `pnpm depcruise`, `pnpm audit --prod`, gitleaks; ghi kết quả vào `specs/002-student-profile/acceptance-report.md`
- [X] T165 [P] Chuẩn bị kịch bản kiểm thử UX 7 chi nhánh (tạo hồ sơ, thẻ trẻ, đồng ý, hồ sơ khám, nhập, xác minh giám hộ), phiếu ghi đo SC-001/SC-006/SC-008, trong `specs/002-student-profile/validation/kich-ban.md` và `specs/002-student-profile/validation/phieu-ghi.md`

### Việc cần người thật — [HUMAN], không chặn phát triển

- [X] T166 [HUMAN] *(Xong 2026-12-03 — founder trả lời FQ-1 → FQ-7, xem spec Clarifications lần 3, D-33)* Founder xác nhận hoặc đổi mặc định FQ-1 (phạm vi giáo viên), FQ-2 (Chuyên gia tư vấn), FQ-3 (cột S2 khi nhập), FQ-4 (lưu ý an toàn khi rút M2), FQ-5 (RAM ClamAV/ngân sách); cập nhật `specs/002-student-profile/spec.md` Clarifications nếu đổi và FQ-6 (lưu ý an toàn khi rút M1), FQ-7 (bước chia sẻ khuyến nghị cho giáo viên) — xem `analysis-report.md`
- [ ] T167 [HUMAN] Thu mẫu bảng tính đã xóa dữ liệu (chỉ tiêu đề cột/định dạng) từ 7 chi nhánh, bổ sung kiểu tệp giả lập tương ứng vào `apps/api/tests/fixtures/imports/` (NB-01, FR-071)
- [ ] T168 [HUMAN] Buổi prototype vòng 1 (sau US1 + US2) với nhân sự 7 chi nhánh bằng dữ liệu giả lập; ghi kết quả vào `specs/002-student-profile/validation/vong-1.md`
- [ ] T169 [HUMAN] Buổi kiểm thử vòng 2 (sau US3, US4, US7) — đo SC-001, SC-002, SC-006, SC-008; ghi số người thử thực tế (mục tiêu ≥ 14) và giới hạn kết quả, trong `specs/002-student-profile/validation/vong-2.md`
- [ ] T170 Tổng hợp phản hồi kiểm chứng thành mục backlog điều chỉnh (không đổi spec khi chưa được founder duyệt), trong `docs/product/product-backlog.md` (mục 002) — sau T168/T169
- [ ] T171 [HUMAN] Chuyên gia pháp lý (NB-03) xác nhận: văn bản/mục đích đồng ý, danh mục bằng chứng xác minh giám hộ, quy trình V2/hàng loạt, hạn yêu cầu dữ liệu, quy tắc hai người giám hộ, phần pháp lý của runbook R1–R6 — trước G3, không chặn phát triển với dữ liệu giả lập
- [ ] T172 [HUMAN] Rà soát bảo mật độc lập (NB-04) cho bề mặt 002, gồm giấy phép `heic-decode` (LGPL-3.0) và cấu hình ClamAV — trước dữ liệu thật
- [ ] T173 [HUMAN] Demo cho founder bằng dữ liệu giả lập; ghi giới hạn còn tồn tại và việc chờ NB-03 vào `specs/002-student-profile/acceptance-report.md` (DoD 8)

## Phase 15: Hoàn thiện theo quyết định founder 2026-12-08 (D-37 → D-41, mục II)

Lane I = `students` (người giám hộ, gộp, tách) · Lane J = `org` + xuất (mã chi nhánh, quyền export, trẻ đã nghỉ) · Lane K = thời gian, hoàn tác nhập, nháp offline, audit xóa · agent chính = CI, dependency, nghiệm thu. Migration: Lane I 0030–0031, Lane J 0032–0034, Lane K 0035–0036.

- [ ] T190 [P] Job CI `e2e-full-002` chạy TC-19 + axe 002 với frontend, API, worker, PostgreSQL, ClamAV thật, dữ liệu giả lập; chỉ `pull_request` (opened/synchronize/reopened/ready_for_review, bỏ PR nháp), `concurrency` hủy lần chạy cũ, cache pnpm + Playwright + build Next; ước tính phút chạy; trong `.github/workflows/ci.yml` (D-37)
- [ ] T191 [Lane J] Migration mã chi nhánh: cột `code` (citext, UNIQUE theo tổ chức, CHECK định dạng), cấp CN001… cho chi nhánh hiện có theo thứ tự tạo, tự sinh khi tạo mới; API tạo/sửa chi nhánh nhận/sửa mã (quyền quản lý chi nhánh, 409 khi trùng, audit `org.branch_code_changed` mã cũ → mới); contract bổ sung tương thích ngược; test 001 hồi quy + isolation (FR-078a, D-38)
- [ ] T192 [P] [Lane J] Web + dữ liệu dùng mã chi nhánh: màn hình chi nhánh hiển thị/sửa mã; chuyển chi nhánh hiện mã + tên (`GET /branches?purpose=transfer_target` trả `code`); tìm/lọc chi nhánh theo mã; nhập Excel nhận mã hoặc tên chi nhánh; xuất danh sách có cột mã chi nhánh; ảnh chụp màn hình thay đổi (FR-078a)
- [ ] T193 [Lane J] Kiểm tra quyền 4 bước cho mọi export (yêu cầu, job, cấp liên kết, tải): lưu dấu phạm vi khi tạo; kiểm lại trong job và khi tải; từ chối "Quyền đã thay đổi — hãy tạo lại bản xuất" (409, audit); áp dụng danh sách, theo chi nhánh, bí danh hóa, trọn bộ một trẻ và export audit của 001; test từng loại × từng thay đổi quyền (mất vai trò, đổi chi nhánh, kết thúc phân công, rút đồng ý) (FR-065a, D-39)
- [ ] T194 [Lane J] Trẻ đã nghỉ: quyền xem/xuất hồ sơ lịch sử theo FR-007a (Chủ TT, QL chi nhánh đoạn cuối, có căn cứ; GV/CG hết phân công bị từ chối; phụ huynh theo quan hệ + liên kết hiện tại; rút đồng ý theo mục đích); test API + tầng dữ liệu + audit (FR-007a, D-39)
- [ ] T195 [Lane I] Gộp có xem trước: API `POST /students/:id/merge-preview` (giống, thiếu, mâu thuẫn, số lượng lịch sử theo loại, quan hệ/đồng ý/phân công cần xem xét, `preview_token` gắn phiên bản hai hồ sơ); `POST …/merge` nhận lựa chọn cho từng trường mâu thuẫn + bổ sung; hàm definer cập nhật theo FR-006a (không ghi đè hồ sơ khám đã xác minh, không hợp nhất đồng ý, không mở rộng quyền, quan hệ trùng giữ xác minh thấp hơn), khóa hai hồ sơ, từ chối khi dữ liệu đổi sau xem trước; test đồng thời, khác tổ chức, thiếu quyền, audit không chứa giá trị (FR-006a, D-40)
- [ ] T196 [P] [Lane I] Web màn hình gộp: chọn hồ sơ giữ lại, bảng xem trước dễ hiểu (giống/thiếu/mâu thuẫn), chọn giá trị cho trường mâu thuẫn, danh sách cần xem xét, xác nhận + xác thực lại; 360 px; axe; ảnh chụp (FR-006a)
- [ ] T197 [Lane I] Tab Người giám hộ đầy đủ: thêm mới, tìm người đã có trong phạm vi và liên kết, loại quan hệ + thẩm quyền đồng ý + liên hệ, xác minh (luồng tiếp nhận có sẵn), sửa (có `version`), Hạn chế, kết thúc quan hệ, lịch sử thay đổi (API đọc audit theo quan hệ, chỉ định danh/loại thay đổi/người/thời điểm); dùng lại component wizard bước 2 + "Sửa quan hệ"; test API + web + e2e stub; ảnh chụp (FR-011a, D-41)
- [ ] T198 [Lane K] Audit `ops.manual_erasure` (FR-064) và `ops.manual_split` (FR-006, runbook R6): đăng ký loại sự kiện, ghi từ hàm database/CLI runbook, chỉ định danh + phạm vi + lý do + người duyệt; test audit không chứa nội dung cá nhân và còn lại sau khi dữ liệu cá nhân bị xóa; cập nhật runbook R3/R6 (FR-074)
- [ ] T199 [Lane K] Hoàn tác nhập Excel kiểm 48 giờ ở service + hàm database theo `now()` của DB: test gọi thẳng service, job, hai yêu cầu đồng thời (một thành công), hết hạn giữa chừng, hồ sơ đã sửa sau nhập, hồ sơ có quan hệ với chức năng khác (giữ, liệt kê) (FR-063b)
- [ ] T200 [Lane K] Rà nguồn thời gian 10 luồng (phiên, khôi phục MFA, hết hạn đồng ý, lưu giữ tệp nhập, hết hạn export, dọn tệp, hết hạn đề nghị chuyển, lịch job, nháp, hạn yêu cầu dữ liệu): bảng luồng → nguồn thời gian → nơi kiểm trong `plan.md`; sửa chỗ so sánh lệch nguồn thực tế; test sát hạn, lệch đồng hồ app–DB, job chậm (FR-086a)
- [ ] T201 [Lane K] Nháp offline: gắn tài khoản (khóa theo user id), xóa khi đăng xuất/đổi tài khoản/hết 7 ngày/mất quyền, không lưu S3/tệp, máy chủ kiểm lại quyền + đồng ý khi đồng bộ, xung đột không ghi đè (hiện để chọn); ghi giới hạn (không xóa từ xa khi mất mạng) + biện pháp giảm thiểu trong `plan.md`; test web unit + e2e stub (FR-073)
- [ ] T202 [P] Lỗ hổng phụ thuộc mức Moderate còn lại: GHSA/CVE, gói + phiên bản, đường phụ thuộc, điều kiện khai thác, bản vá, biện pháp giảm thiểu; vá nếu có bản an toàn; ghi trong `specs/002-student-profile/acceptance-report.md`
- [ ] T203 Nghiệm thu đợt 2026-12-08: `/speckit-analyze`; hồi quy toàn bộ 001 + 002; E2E toàn hệ thống; kiểm tra quyền + đồng ý; nâng cấp migration từ bản trước (dữ liệu giả lập ở `83f6104` → HEAD); CI xanh trên commit cuối; cập nhật ảnh giao diện; chuẩn bị PR Feature 002

---

## Dependencies & Execution Order

### Phase Dependencies

- Phase 1 → Phase 2 (chặn mọi story) → các story → Phase 14.
- Thay đổi contract 001 (T019, T020, T027, T030–T032) phải qua T039 (hồi quy 001) trước khi mở lane.
- T174 (migration 0020) chạy sau T025, trước T026 (registry) và trước khi chạy T007/T008.
- T175 (test kiểm tra lại gate trong job) thuộc nhóm test Phase 2; T176 (benchmark ClamAV) chạy sau T002 + T030, không chặn lane.
- T183–T189 (ảnh chụp giao diện) chạy cuối mỗi nhóm chức năng; T182 ở Phase 14.

### User Story Dependencies

| Story | Phụ thuộc | Ghi chú |
|---|---|---|
| US1 (P1) | Phase 2 | MVP |
| US2 (P1) | US1 (trẻ) | nguồn quyền GV/CG |
| US3 (P1) | Phase 2; dùng trẻ/người giám hộ của US1 khi test (fixture có sẵn từ T035) | song song US1/US2 (lane B) |
| US4 (P1) | US2 (CG phụ trách), US3 (M2) | lane C |
| US5 (P2) | US2, US3 (M1) | lane C |
| US6 (P2) | US1, US3 (xác minh quan hệ T074) | lane A |
| US7 (P2) | T048 (US1), US3 (M1 cho FQ-3) | lane D |
| US8 (P2) | T033 + sự kiện từ US1–US6 | lane C |
| US9 (P2) | T034 + US4 | lane E |
| US10 (P3) | US2, US6 | lane A |
| US11 (P3) | US4, US5, T032 | lane E |

### Within Each User Story

Test trước (phải thất bại) → migration/registry (đã ở Phase 2) → dịch vụ → route + schema → web → E2E.

### Parallel Opportunities

- Phase 1: T002–T006 song song.
- Phase 2: mọi test T007–T018 song song; T031, T032, T034, T036, T038 song song sau T019–T026.
- Sau Phase 2: lane A (US1→US2→US6→US10) ‖ lane B (US3); sau US2: lane C (US4→US5→US8); sau T048: lane D (US7); sau US4+US5: lane E (US9, US11).
- Trong story: các task test [P] song song; web [P] song song với route khi schema Zod đã chốt.
- [HUMAN] T166–T173 chạy bất kỳ lúc nào, không chặn.
- Phase 15: Lane I (T195–T197) ‖ Lane J (T191–T194); Lane K (T198–T201) sau khi một lane xong; T190, T202 do agent chính; T203 cuối cùng.

## Parallel Example: Phase 2 tests

```text
T007 catalog · T008 rls-fail-closed · T009 levels-matrix · T010 parity · T011 policy-matrix
T012 consent-state · T013 consent-gate · T014 real-data-guard · T015 s3-direct-query
T016 context/jobs · T017 student-files · T018 timeline-core · T175 job-recheck
```

## Parallel Example: sau Phase 2 (nhiều agent)

```text
Agent A: T040–T057 (US1) → T058–T067 (US2)
Agent B: T068–T085 (US3)
Agent D: chờ T048 → T121–T137 (US7)
Agent C: chờ US2 → T086–T098 (US4) → T099–T112 (US5) → T138–T141 (US8)
```

## Implementation Strategy

### MVP của feature (demo được)

Phase 1 + Phase 2 + US1 + US2 + US3: tạo trẻ, người giám hộ, xác minh + đồng ý, phân công, thẻ trẻ giáo viên — đủ để
prototype vòng 1 và để 004 bắt đầu contract.

### Tăng dần

US4 (hồ sơ khám) → US5 (hồ sơ phát triển) → US7 (nhập, cần cho onboard 7 chi nhánh) → US6 → US8 → US9 → US10 → US11.
Mỗi story kết thúc bằng test thật + demo dữ liệu giả lập.

## Notes

- Tổng: **203 task** (T001–T203; T190–T203 thêm 2026-12-08 theo D-37 → D-41; T174 thêm sau `/speckit-analyze` lần 1; T175–T189 thêm sau quyết định FQ lần 3), trong đó 8 task [HUMAN] (T166 đã xong).
- Không viết production code cho tới khi founder duyệt spec + plan (CLAUDE.md).
- Phát hiện mâu thuẫn spec khi triển khai → dừng và hỏi; không tự đổi yêu cầu.
- Commit message tiếng Anh, tham chiếu FR/TC (Hiến chương IX).
