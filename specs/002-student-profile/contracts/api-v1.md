# API Contract v1 — 002 Hồ sơ trẻ

**Ngày:** 2026-12-03. Nguồn thật khi triển khai: schema Zod trong `packages/contracts/src/v1/students/`,
`…/consent/`, `…/imports/` → sinh OpenAPI 3.1 (`packages/contracts/openapi.json`). Bảng dưới là contract mức plan.

## Quy ước (bổ sung cho [001 api-v1](../../001-foundation-auth-tenancy/contracts/api-v1.md) — mọi quy ước 001 giữ nguyên)

- Base `/api/v1`. Mọi route dưới đây đăng ký qua `tenantRoutes` (chạy sau `requireTenantContext`) để bộ route matrix
  liệt kê được. Định danh trong URL luôn là **UUID** (`students.id`); mã học sinh, tên, ngày sinh không bao giờ ở URL/query
  (FR-072). Tìm theo tên dùng `POST /students/search` (body) để tên không nằm trong log truy cập.
- Ngoài phạm vi hoặc không đủ mức → `404` giống không tồn tại (FR-023 của 001) + audit `access.denied`.
- Thiếu đồng ý → `409 consent_required` với `purpose` và `reason` (không lộ dữ liệu); khóa dữ liệu thật → `409 real_data_locked`.
- Mức truy cập: response chỉ chứa trường thuộc mức người gọi có; trường không có quyền **không xuất hiện** (không trả `null` giả).
- Response hồ sơ có `isSynthetic` để UI hiện nhãn "GIẢ LẬP" (FR-069).
- 🔐 xác thực lại ≤ 15 phút; Ⓜ cần phiên đã xác minh MFA (D-16).

## 1. Trẻ, vòng đời, nháp (students/core)

| Method & Path | Body / Query | Response | Quyền | Audit |
|---|---|---|---|---|
| `POST /students/search` | `{ q?: ≥2 ký tự, branchId?, status?[], careMembershipId?, flags?: ("no_assignee"\|"no_consent"\|"s3_unverified"\|"incomplete"\|"guardian_unverified"\|"open_dsr")[], cursor?, limit? }` | `{ items: StudentListItem(S0 + cờ theo quyền), nextCursor }` | `student.read_minimal` | gộp `student.list.viewed` |
| `POST /students` | `{ fullName, dateOfBirth, dobPrecision, branchId, startsOn, preferredName?, gender?, homeLanguage?, groupLabel?, adminNote?, guardian?: {…3 trường bắt buộc…, guardianId?}, duplicateAcknowledged?: boolean, draftId? }` | `201 Student` hoặc `409 possible_duplicate { candidates: [{ studentId?, studentCode, branchName, inScope }] }` | `student.create` | `student.created` |
| `GET /students/{id}` | — | `StudentDetail` (theo mức: S0 luôn; S1/S2… nếu có) + `tabs[]` được phép + `completeness` (FR-043a) + `warnings[]` | `student.read_minimal` | `student.viewed` (gộp 15') |
| `PATCH /students/{id}` | trường S0/S1 + `version` | `200` / `409 version_conflict` | `student.update_basic` | `student.updated` |
| `POST /students/{id}/status` | `{ status, effectiveOn, reasonCode, reasonNote? }` | `200` (hồ sơ; khi chính việc chuyển "Đã nghỉ" làm người gọi mất quyền xem — Hành chính, FR-007a — chỉ `{ id, enrollmentStatus, version, accessEnded: true }`) | `student.set_status` (+ M1 khi `active`) | `student.status_changed` |
| `GET /students/{id}/enrollments` | — | đoạn theo học | S1 | — |
| `POST /students/{id}/merge-preview` Ⓜ | `{ mergeIntoId }` | `200` xem trước + `previewToken` (T195) | `student.merge` | — |
| `POST /students/{id}/merge` 🔐Ⓜ | `{ mergeIntoId, reason, previewToken, choices, skipFill? }` | `200` | `student.merge` | `student.merged` |
| `DELETE /students/{id}` 🔐Ⓜ | `{ reason }` | `204` / `409 has_dependent_data` | `student.delete_mistaken` | `student.deleted` |
| `GET /students/{id}/completeness` | — | `{ done, total: 8, missing: [{ group, actionHint }] }` (chỉ nhóm người xem có quyền) | S0 | — |
| `GET /me/students` | — | trẻ được phân công + vai trò chăm sóc | PC | — |
| `GET /me/student-access` | `?since=` | `{ accessibleStudentIds[], revokedSince[] }` (để xóa nháp offline, FR-073) | đăng nhập | — |
| `GET/POST /student-drafts`, `PUT/DELETE /student-drafts/{id}` | payload nháp | nháp của chính mình | `student.draft.manage` | — |
| `GET/PUT /settings/students` | `{ codePrefix, codePadding, secondVerifierRequired, version }` | | `student_settings.manage` | `student.settings_updated` |

### 1a. Bổ sung khi triển khai US1 (Lane A, 2026-12-06) — chỉ thêm, không đổi nghĩa

Schema Zod: `packages/contracts/src/v1/students/students.ts` (đã sinh vào `openapi.json`).

- **Mã lỗi mới** (thêm vào cuối `ErrorCode`, mã 001 giữ nguyên thứ tự): `possible_duplicate` (409, body có thêm
  `candidates[]`), `version_conflict` (409), `invalid_transition` (409 — chuyển trạng thái không hợp lệ; sửa/mở lại hồ sơ
  "Đã nghỉ" bởi người không phải Chủ TT/QL; hồ sơ "Đã gộp"), `guardian_required` (422 — chuyển "Đang học" khi chưa có
  người giám hộ "Hiệu lực", FR-010), `role_required` và `lead_exists` (US2, đã có trong bảng §2). `ProblemDetail` giữ
  các trường mở rộng (`candidates`) để client đọc được.
- `POST /students` trả `201 StudentDetail` (như `GET /students/{id}`). Người giám hộ tạo cùng trẻ: quan hệ `unverified`,
  `isPrimaryContact = true`, `hasConsentAuthority = false` (đặt sau ở tab Người giám hộ, chờ NB-03).
- `POST /students/{id}/status`: `reasonCode` ∈ `intake_done|family_request|health|moved|finished_program|returning|
  admin_correction|other`. Đoạn theo học: `intake → active` cập nhật đoạn hiện hành; các chuyển khác đóng đoạn
  (`ends_on = effectiveOn − 1`, lý do `paused|withdrawn|reopened`) và mở đoạn mới. `withdrawn`: phân công kết thúc và
  liên kết phụ huynh bị thu hồi bằng trigger DB (migration 0021) cho mọi người ghi.
- `GET /students/{id}/enrollments` → `{ items: [{ id, branchId, branchName, status, startsOn, endsOn?, endReasonCode? }] }`.
- `GET /students/{id}/guardians`: S1 → mảng `GuardianRelationship`; giáo viên được phân công →
  `{ primaryContactName, hasRestrictedGuardian }`. Tab "Người giám hộ" chỉ hiện với S1.
- `POST /student-drafts`, `PUT /student-drafts/{id}`: body `{ payload }`; payload chỉ gồm trường của luồng tạo (schema
  strict, giá trị rỗng bị client bỏ). `GET /student-drafts` → `{ items }`.
- `POST /students/search`: `cursor` là chuỗi số (offset); `flags` chỉ có tác dụng với Chủ TT/QL/HC; mỗi dòng có
  `completeness { done, total }` và (với vai trò quản lý) `flags[]` tính sẵn.
- Resource route mới cho ma trận route: `draft` (`/student-drafts/{id}`), `assignment` (`/student-assignments/{id}`).
- Phân công (US2): `GET /students/{id}/assignments` → mảng `StudentAssignment { id, membershipId, displayName, careRole,
  startsOn, endsOn?, endReasonCode?, assignedByName? }`; mặc định chỉ phân công còn hiệu lực, `?includeEnded=true` trả
  lịch sử đầy đủ (chỉ Chủ TT/QL; vai trò khác vẫn chỉ thấy phân công hiệu lực). `POST .../assignments` → `201
  StudentAssignment`. `POST /student-assignments/{aid}/end` body `{ endsOn, reasonCode: "manual" }` → `200 { id, endsOn }`.
  `GET /me/students` → `{ items: [{ id, studentCode, fullName, preferredName?, birthMonth, status, isSynthetic,
  careRoles[] }] }`.

**Bổ sung từ prototype web (chỉ thêm trường/route, triển khai ở story tương ứng):**

- `GET /students/{id}/teacher-card` (US2, T063): thêm `motivators[]` (FR-039a) và `appliedApproaches[]` (FR-040a) —
  `ProfileItem`, theo cùng mức như các mục khác của thẻ (S2).
- `GET /students/{id}/specialist-overview` (US5): thêm `appliedApproaches[]` và `recentUpdates[]`
  (`{ id, at, actorName, target, summary, sourceCode? }` — `summary` là câu cố định sinh từ `summary_key`, không bao giờ
  là nội dung S3).
- `GET /students/{id}/assignable-members?careRole=` (US2, T065): người ở chi nhánh hiện tại của trẻ có vai trò
  `teacher`/`specialist` tương ứng `careRole` → `[{ membershipId, displayName, role, activeStudentCount }]`; quyền
  `assignment.manage` + S1 với trẻ; không mở rộng `member.read`.
- `GET /branches?purpose=transfer_target` (US10, founder D-36 2026-12-06): người có quyền tạo đề nghị chuyển nhận
  `[{ id, code, name }]` của **các chi nhánh đang hoạt động** trong tổ chức (kể cả ngoài phạm vi), chỉ cho mục đích chọn
  chi nhánh đích; không trả trạng thái khác, số trẻ, nhân viên. Không có tham số `purpose` → hành vi cũ (`branch.read`
  theo phạm vi). Triển khai cùng US10 (Lane A).

### 1b. Bổ sung khi triển khai Lane A2 (2026-12-07, D-35/D-36) — chỉ thêm

Schema Zod: `packages/contracts/src/v1/students/transfers.ts`.

- `POST /students/{id}/merge` 🔐Ⓜ body `{ mergeIntoId, reason: "duplicate_profile"|"duplicate_import"|"other" }` →
  `200 { mergedId, mergedIntoId, moved: Record<kind, count> }`; hồ sơ đã gộp / cùng một trẻ → `409 invalid_transition`.
- *(2026-12-08, T195, FR-006a, D-40)* `POST /students/{id}/merge-preview` Ⓜ body `{ mergeIntoId }` → `200 { kept, merged,
  fields: [{ field, state: same|kept|fill|conflict, keptValue, mergedValue }], history: Record<kind, count>,
  guardians: [{ relationshipId, guardianName, outcome: move|merge, verificationLowered, restrictionKept }],
  consentRecords, assignments: [{ assignmentId, memberName, careRole, outcome: move|duplicate|second_lead|no_role_in_branch }],
  previewToken, expiresAt }`. Trường: `full_name`, `preferred_name`, `date_of_birth`, `gender`, `home_language`,
  `group_label`, `admin_note`, `domain.<mã lĩnh vực>`. `previewToken` = HMAC(tổ chức, người dùng, hai hồ sơ, dấu vân tay
  dữ liệu, trường mâu thuẫn/bổ sung), hết hạn 15 phút.
  `POST …/merge` bắt buộc `previewToken` (thiếu → `409 merge_preview_required`; token sai/hết hạn/người khác hoặc dữ liệu
  đã đổi sau xem trước → `409 merge_preview_stale`); `choices: Record<field, kept|merged>` phải có mọi trường mâu thuẫn
  (thiếu → `400 validation_failed`, `errors[].path = choices.<field>`); `skipFill: field[]` = đề xuất bổ sung bị bỏ chọn.
  Phản hồi thêm `takenFromMerged: field[]`. Audit: định danh, số lượng, mã lý do, **tên** trường (`takenFromMerged`,
  `keptOwn`, `skippedFill`) — không ghi giá trị.
- `DELETE /students/{id}` 🔐Ⓜ body `{ reason: "created_by_mistake"|"duplicate_entry"|"test_entry" }` → `204`;
  `409 has_dependent_data` (mã mới, `errors[].message` = mã loại dữ liệu chặn); quá 7 ngày → `409 invalid_transition`.
- `DELETE /import-mapping-templates/{id}` → `204` (người tạo hoặc Chủ TT; khác → 404).
- Chuyển chi nhánh: `CreateTransferRequest.reasonCode` ∈ `family_moved|closer_to_home|schedule|branch_closing|other`;
  response `BranchTransfer` (tên trẻ chỉ có khi người gọi thấy trẻ ở S0; `canDecide`, `canCancel`,
  `parentRoleReminder`). `POST /branch-transfers/{tid}/accept` body `{ keepAssignmentIds? }`. Thêm
  `GET /students/{id}/transfers` (lịch sử, S1 — FR-080). Resource route mới: `transfer` (`/branch-transfers/{id}`).
- `GET /branches?purpose=transfer_target` → mảng `{ id, code, name }` (`code` có từ T191, D-38 — xem §1c).

### 1c. Mã chi nhánh (T191–T192, FR-078a, D-38, 2026-12-08) — chỉ thêm, tương thích ngược

- Cột `branches.code` (migration 0032): duy nhất trong tổ chức không phân biệt hoa thường, 2–20 ký tự `[A-Za-z0-9-]`,
  chi nhánh cũ được cấp `CN001…` theo thứ tự tạo; tạo mới không có mã → hệ thống tự sinh `CNnnn` kế tiếp.
- Mọi phản hồi chi nhánh thêm trường `code` (không bỏ trường cũ). `POST /branches` nhận `code?`; `PATCH /branches/{id}`
  nhận `code?` (quyền `branch.update`); trùng → `409 branch_code_taken`; sai định dạng → `400 validation_failed`
  (`errors[].path = "code"`). Đổi mã ghi audit `org.branch_code_changed` (`before/after.branchCode`; mã chi nhánh không
  là dữ liệu cá nhân). `GET /branches?q=` tìm theo mã hoặc tên.
- Mã không là khóa chính/khóa ngoại; đổi mã không ảnh hưởng dữ liệu liên quan.

## 2. Phân công (students/core)

| Method & Path | Body | Response | Quyền | Audit |
|---|---|---|---|---|
| `GET /students/{id}/assignments` | `?includeEnded` | lịch sử phân công | S0 (người phụ trách); lịch sử đầy đủ: owner/QL | — |
| `POST /students/{id}/assignments` | `{ membershipId, careRole, startsOn, endsOn? }` | `201` / `422 role_required` (hướng dẫn gán vai trò) / `409 lead_exists` | `assignment.manage` (+ M1 với vai trò chuyên môn) | `student.assignment.started` |
| `POST /student-assignments/{aid}/end` | `{ endsOn, reasonCode }` | `200` | `assignment.manage` | `student.assignment.ended` |

## 3. Người giám hộ, xác minh, liên kết phụ huynh (students/guardians)

| Method & Path | Body | Response | Quyền | Audit |
|---|---|---|---|---|
| `GET /students/{id}/guardians` | — | quan hệ + người giám hộ (S1); GV: `{ primaryContactName, hasRestrictedGuardian }` | S1 / GV PC | gộp `student.section.viewed` |
| `POST /guardians/lookup` | `{ phone?, email?, name? }` (T197: `name` chỉ tìm trong phạm vi) | `{ inScope: Guardian[] , existsOutOfScope: boolean }` | `guardian.manage` | — |
| `GET /guardian-relationships/{rid}/history` | — | `{ items: [{ id, occurredAt, change, actorName }] }` (T197, FR-011a: chỉ loại thay đổi, người, thời điểm) | `guardian.manage` | — |
| `POST /students/{id}/guardians` | `{ guardianId? \| guardian{…}, relationType, hasConsentAuthority, mayBeContacted, isPrimaryContact }` | `201 Relationship (unverified)` | `guardian.manage` | `guardian.relationship.created` |
| `PATCH /guardians/{gid}` | liên hệ + `version` | | `guardian.manage` | `guardian.updated` |
| `PATCH /guardian-relationships/{rid}` | cờ, loại quan hệ + `version` | đổi loại/thẩm quyền → `unverified` | `guardian.manage` | `guardian.relationship.updated` (+ `…unverified`) |
| `POST /guardian-relationships/{rid}/verify` Ⓜ | `{ method: "V1_IN_PERSON_ORIGINALS", evidenceTypes[], note? }` | `200`; V2 → `422 method_locked` | `guardian.verify_relationship` | `guardian.relationship.verified` |
| `POST /guardian-relationships/{rid}/restrict` | `{ reasonCode, note? }` | thu hồi liên kết ngay | `guardian.manage` | `guardian.relationship.restricted` |
| `POST /guardian-relationships/{rid}/end` | `{ endsOn, reasonCode }` | | `guardian.manage` | `guardian.relationship.ended` |
| `POST /guardian-relationships/{rid}/account-links` | `{ membershipId }` | `201 pending` | `guardian_link.create` | `guardian.link.created` |
| `POST /guardian-account-links/{lid}/verify` Ⓜ | `{ evidenceTypes[], note? }` | `200`; tự xác minh → `403 self_verification` | `guardian_link.decide` | `guardian.link.verified` |
| `POST /guardian-account-links/{lid}/reject` · `/revoke` | `{ reasonCode, note? }` | | `guardian_link.decide` | `guardian.link.rejected` / `.revoked` |
| `GET /me/children` | — | `[{ studentId, displayName, preferredName, branchName, status, assignees[], consentStates }]` hoặc `{ pendingLinks: n }` | `guardian.read_my_children` (P0) | `student.viewed` |

## 4. Đồng ý, yêu cầu dữ liệu, khóa nền tảng (consent)

| Method & Path | Body | Response | Quyền | Audit |
|---|---|---|---|---|
| `GET /consent/purposes` | — | danh mục + phiên bản + `legalStatus` | đăng nhập | — |
| `GET/POST /consent/form-versions` | `{ versionLabel, bodyText, purposeVersions }` | | đọc: quản lý; ghi: `consent.form.manage` | `consent.form_version.created` |
| `GET /students/{id}/consents` | — | `{ states: Record<Purpose, State>, history: ConsentRecord[] }` | `consent.read_state` | gộp |
| `POST /students/{id}/consents` | `{ relationshipId, formVersionId, method, signedOn, items: [{ purpose, decision: granted\|refused }], scanDocumentId?, note? }` | `201`; quan hệ chưa xác minh → `422 relationship_not_verified` | `consent.record` | `consent.recorded` |
| `POST /students/{id}/consent-withdrawals` | `{ relationshipId, purposes[], method, signedOn, note? }` | `201 { followupRequestId }` | `consent.record` | `consent.withdrawn` + `dsr.created` |
| `POST /students/{id}/intake/verify-and-consent` Ⓜ | `{ relationshipId, verification: {…V1…}, consent: {…như trên…} }` | một transaction (FR-016a) | `guardian.verify_relationship` + `consent.record` | cả hai sự kiện |
| `GET /consent/outdated` | `?formVersionId=` | trẻ có đồng ý theo phiên bản cũ (FR-019) | owner/QL | — |
| `GET /data-requests` | `?status&dueWithinDays&assignee&studentId` | danh sách việc | `dsr.record` | — |
| `POST /data-requests` | `{ studentId, type, requesterRelationshipId, channel, receivedOn, requesterVerified }` | `201` | `dsr.record` | `dsr.created` |
| `PATCH /data-requests/{id}` | `{ assigneeUserId?, status?, runbookStep?, version }` | | `dsr.process` | `dsr.updated` |
| `POST /data-requests/{id}/close` | `{ outcome: completed\|rejected, resolutionNote }` | | `dsr.process` | `dsr.closed` |
| `GET/PUT /settings/data-requests` | `{ dsrDueDays, dsrWarningDays }` | | owner | `consent.settings_updated` |
| `GET /platform/organizations/{orgId}/data-controls` | — | | QT SaaS | — |
| `PUT /platform/organizations/{orgId}/data-controls` 🔐Ⓜ | `{ realDataEnabled?, guardianV2Enabled?, bulkVerificationEnabled?, reason, confirmText }` | | QT SaaS (founder) | `platform.data_controls.changed` (nền tảng + tổ chức) |

## 5. Hồ sơ khám, mở có lý do, khuyến nghị chia sẻ (students/records)

| Method & Path | Body | Response | Quyền | Audit |
|---|---|---|---|---|
| `GET /students/{id}/external-assessments` | — | siêu dữ liệu (S3M) | `s3.read_meta` | `student.s3.meta_viewed` (gộp) |
| `POST /students/{id}/external-assessments` | `{ recordType, specialty?, facilityName, facilityType, examinedOn, providedBy, content: { verbatimResult, isPartialTranscription, recommendationsOriginal, toolName?, classificationCode?, centerSpecialistNote? }, documentIds[] }` | `201 (unverified)`; thiếu M2 → `409 consent_required` | `s3.create` | `student.s3.created` |
| `GET /external-assessments/{eid}` | — | meta + `content` chỉ khi có S3 (nếu không: `contentLocked: "reason_required"`) | S3M / S3 | `student.s3.content_viewed` (mỗi lần) |
| `POST /external-assessments/{eid}/verify` | `{ documentType, note? }` | tự xác minh khi bật người thứ hai → `403 second_verifier_required` | `s3.verify` | `student.s3.verified` |
| `POST /external-assessments/{eid}/unverifiable` | `{ note }` | | `s3.verify` | `student.s3.unverifiable` |
| `POST /external-assessments/{eid}/corrections` | `{ reason, content… }` | bản đính chính `unverified`; khuyến nghị chia sẻ tự thu hồi | `s3.create` + S3 | `student.s3.corrected` |
| `POST /students/{id}/external-assessments` với `supersedesId` | | bản cũ → `superseded` | `s3.create` | `student.s3.superseded` |
| `POST /students/{id}/sensitive-access` | `{ reasonCode, note(10–200), dataRequestId? }` | `{ sessionId, expiresAt }`; phiên cũ kết thúc. Người không có grant phù hợp với trẻ (FQ-2) → `404` như ngoài phạm vi, dù gửi lý do hợp lệ; DB `WITH CHECK` cũng chặn | `sensitive_access.open` + `S3M` với trẻ | `student.s3.access_opened`; từ chối → `access.denied` |
| `DELETE /sensitive-access/current` | — | `204` | đăng nhập | `student.s3.access_closed` |
| `GET /sensitive-access` | `?from&to&userId&studentId` | các lần mở toàn tổ chức | `sensitive_access.list_all` | — |
| `POST /external-assessments/{eid}/shared-recommendation` | `{ text(≤1000), sourceVersion, confirmFaithful: true }` | `201`; nguồn chưa xác minh → `422`; thiếu xác nhận → `422 confirmation_required`; `sourceVersion` lệch → `409 source_changed` (FQ-7) | `s3.share_recommendation` | `student.recommendation.shared` |
| `PATCH /shared-recommendations/{sid}` · `POST …/{sid}/revoke` | `{ text, version, confirmFaithful: true }` · `{ reason }` | có lịch sử | `s3.share_recommendation` | `.updated` / `.revoked` |
| `GET /students/{id}/shared-recommendations` | — | `[{ text, facilityName, examinedOn, source?: { assessmentId, sourceVersion } }]` — `source` chỉ trả cho người có `S3M` | `shared_recommendation.read` | gộp |

## 6. Hồ sơ phát triển và mục có cấu trúc (students/records)

| Method & Path | Body | Response | Quyền | Audit |
|---|---|---|---|---|
| `GET /students/{id}/development-profile` | — | 9 lĩnh vực + trạng thái | `profile.read` | gộp |
| `PUT /students/{id}/development-profile/{domainCode}` | `{ dataState, currentDescription?, doesWell?, difficulties?, sourceCode, recordedOn, version }` | phiên bản mới | `profile.edit_domains` + M1 | `student.profile.domain_updated` |
| `GET /students/{id}/profile-items` | `?kind&status` | mục theo mức (GV không thấy S2F) | `profile.read` | gộp |
| `POST /students/{id}/profile-items` | `{ kind, content, category?, domainCode?, details?, sourceCode, recordedOn?, occurredOn? }` | `201`; GV chỉ `kind` nhanh + nguồn `N3_TEACHER_OBSERVATION` mặc định | `profile.add_quick_items` / `profile.edit_items` + M1 (+M2 sức khỏe) | `student.profile.item_added` |
| `PATCH /profile-items/{pid}` · `POST /profile-items/{pid}/end` | `{ …, version }` | phiên bản mới | như trên | `.item_updated` / `.item_ended` |
| `POST /profile-items/{pid}/share-with-teachers` | `{ shared: boolean }` | chỉ `family_priority` | `profile.share_family_priority` | `student.profile.family_priority_shared` |
| `POST /profile-items/{pid}/essential-safety` | `{ essential: boolean, reasonNote(10–300), version }` | chỉ `safety_note` (FR-018c) | `profile.mark_essential_safety` | `student.profile.essential_safety_set` |
| `POST /profile-items/{pid}/consent-review` | `{ decision: "confirm_basis" \| "hide", basisNote?(10–300), version }` | chỉ mục `needs_review`; `confirm_basis` chỉ khi `essential_safety` | `consent_review.decide` | `student.profile.consent_review_decided` |
| `GET /students/{id}/specialist-overview` | — | một màn hình tổng hợp (FR-083b) từ `getPlanningProfile` + siêu dữ liệu S3 + mong muốn gia đình + phương pháp đã áp dụng | `profile.read` (CG được phân công, QL, Chủ TT) | gộp |
| `PUT /students/{id}/profile-sections/{sectionCode}` | `{ state }` | FR-043 | `profile.edit_items` | `student.profile.section_state_set` |
| `GET /students/{id}/revisions` | `?targetType&targetId` | lịch sử + diff | mức của đối tượng | — |
| `GET/POST /students/{id}/prior-assessments`, `POST /prior-assessments/{pid}/corrections` | FR-038a | | `profile.read` / `prior_assessment.create` + M1 | `student.prior_assessment.created` |
| `GET /students/{id}/teacher-card` | — | thẻ trẻ một màn hình (FR-083) | S0 + S2 | gộp |

## 7. Dòng thời gian, tài liệu, chuyển chi nhánh, lịch sử truy cập

| Method & Path | Body | Response | Quyền | Audit |
|---|---|---|---|---|
| `GET /students/{id}/timeline` | `?types&from&to&domainCode&cursor` | sự kiện người xem có quyền; ẩn hoàn toàn phần không quyền (không đếm) | `timeline.read` | — |
| `POST /students/{id}/documents` (multipart ≤ 10 tệp, ≤ 20 MB) | `docType`, tệp | `201 [{ id, scanStatus: "pending" }]` | `document.upload` + gate theo loại | `student.document.uploaded` |
| `GET /students/{id}/documents` | `?docType` | danh sách theo mức | `document.read` | gộp |
| `GET /student-documents/{did}/download` | — | `302` liên kết ≤ 5 phút; khác `clean` (`pending`/`failed`/`infected`) → `409 file_not_ready` (FR-051a) | `document.read` | `student.document.downloaded` (mỗi lần) |
| `DELETE /student-documents/{did}` | `{ reason }` | xóa mềm; căn cứ hồ sơ khám hiệu lực → `409` | `document.delete` | `student.document.deleted` |
| `PUT /students/{id}/photo` (multipart) | ảnh | M3 bắt buộc | `student.update_basic` + M3 | `student.photo_set` |
| `POST /students/{id}/transfers` | `{ toBranchId, effectiveOn, reasonCode, reasonNote?, keepAssignmentIds? }` | `201 pending` hoặc áp dụng trực tiếp (owner/QL cả hai CN) | `transfer.request` | `transfer.requested` / `.applied` |
| `POST /branch-transfers/{tid}/accept` · `/reject` · `/cancel` | `{ newAssignments?[] }` | | `transfer.decide` / người đề nghị | `transfer.accepted` / … |
| `GET /branch-transfers` | `?status` | đề nghị chờ duyệt | owner/QL | — |
| `GET /students/{id}/access-log` | `?from&to&action&cursor` | sự kiện audit theo trẻ (không nội dung) | `access_log.read` | — |
| `GET /me/notifications` · `POST /me/notifications/{nid}/read` | | | đăng nhập | — |

## 8. Nhập dữ liệu (imports)

| Method & Path | Body | Response | Quyền | Audit |
|---|---|---|---|---|
| `GET /imports/template` | — | XLSX mẫu (hướng dẫn tiếng Việt, dòng ví dụ GIẢ LẬP) | `import.run` | — |
| `POST /imports` (multipart, ≤ 10 MB) | tệp | `201 { batchId, status: "checking" }`; macro/định dạng sai → `422 file_rejected` | `import.run` | `import.batch_created` |
| `GET /imports` · `GET /imports/{bid}` | | lô của mình (owner: tất cả) + `counts` + `status` | `import.run` | — |
| `GET /imports/{bid}/sheets` · `POST /imports/{bid}/sheet` | `{ sheetName, csvEncoding?, csvDelimiter? }` | | `import.run` | — |
| `GET /imports/{bid}/mapping-suggestion` · `POST /imports/{bid}/mapping` | `{ mapping, dateFormat, s2SourceCodes, templateId?, saveAsTemplate? }` | `202` (job validate) | `import.run` | `import.mapping_confirmed` |
| `GET /imports/{bid}/rows` | `?status&cursor` | dòng staging + lỗi tiếng Việt + `rejectedFields: [{ column, field, reason }]` (không giá trị, FQ-3) | `import.run` | — |
| `GET /imports/{bid}/result` | — | báo cáo kết quả: số dòng tạo/bổ sung/bỏ qua/lỗi + số trường bị từ chối và vị trí dòng/cột để nhập lại | `import.run` | — |
| `PATCH /imports/{bid}/rows/{rowNumber}` | `{ values }` | kiểm tra lại dòng | `import.run` | `import.row_edited` |
| `POST /imports/{bid}/rows/{rowNumber}/decision` | `{ decision: skip\|fill_empty\|create_new, targetStudentId? }` | | `import.run` | — |
| `POST /imports/{bid}/replace-file` | tệp | kiểm tra lại cả lô | `import.run` | `import.file_replaced` |
| `POST /imports/{bid}/confirm` | `{ version }` | `202 importing`; chi nhánh đang có lô khác → `409 branch_locked` | `import.run` | `import.confirmed` |
| `POST /imports/{bid}/cancel` | — | trước `importing`: không tạo dữ liệu, xóa tệp; khi `importing`: dừng sau dòng hiện tại | `import.run` | `import.cancelled` |
| `POST /imports/{bid}/undo` 🔐 | — | `202`; > 48 giờ → `409 undo_expired` | `import.undo` | `import.undone` |
| `GET /imports/{bid}/error-report` | — | CSV 24 giờ, chống formula injection; trường bị từ chối do thiếu căn cứ xử lý chỉ có dòng/cột/mã lý do | `import.run` | `import.error_report_downloaded` |
| `GET/POST/DELETE /import-mapping-templates` | | mẫu ánh xạ theo tổ chức | `import.run` | — |

## 9. Xuất dữ liệu (dùng khung `/exports` của 001)

| Method & Path | Body | Ghi chú | Quyền | Audit |
|---|---|---|---|---|
| `POST /exports` 🔐Ⓜ | `{ exportKey: "students.list"\|"students.guardians"\|"students.enrollments"\|"students.assignments"\|"students.consents"\|"students.profile"\|"students.pseudonymized", format, branchId? }` | QL: chỉ CN mình; S3 không bao giờ có | `export.students_list` / `export.students_pseudonymized` | `export.requested` |
| `POST /students/{id}/full-export` 🔐Ⓜ | `{ reasonCode, dataRequestId? }` | ZIP: JSON + CSV + PDF + tệp gốc; S3 chỉ khi có phiên mở có lý do (lý do 5) | `export.student_bundle` | `export.student_bundle_requested` |

**Kiểm lại quyền 4 bước (FR-065a, T193, bổ sung tương thích ngược).** Mỗi bản xuất (001 và 002) lưu `scope_stamp` lúc
yêu cầu; cùng một kiểm tra chạy ở: yêu cầu, job, cấp link (`GET /exports/{id}/download?mode=link` → `{ url }`; không có
`mode` thì chuyển hướng 302 như cũ), tải thật (`/files/blob`). Quyền/phạm vi hiện tại không còn bao trùm dấu → `409
export_scope_changed` "Quyền đã thay đổi — hãy tạo lại bản xuất", audit `export.scope_changed` (lý do `<bước>:<mã>`),
không bao giờ cắt bớt tệp; job bị từ chối → `status: "failed"`, `errorCode: "export_scope_changed"` (trường mới, tùy chọn
trong `GET /exports`).

## 10. Danh mục action audit mới

`access.denied`, `student.{created,updated,status_changed,merged,deleted,viewed,section.viewed,settings_updated,photo_set}`,
`student.assignment.{started,ended}`, `guardian.{updated,relationship.created,relationship.updated,relationship.unverified,relationship.verified,relationship.restricted,relationship.ended,link.created,link.verified,link.rejected,link.revoked}`,
`consent.{recorded,withdrawn,form_version_created,gate.denied,settings_updated}`, `dsr.{created,updated,closed}`,
`student.s3.{meta_viewed,content_viewed,created,verified,unverifiable,corrected,superseded,access_opened,access_closed}`,
`student.recommendation.{shared,updated,revoked}`, `student.profile.{domain_updated,item_added,item_updated,item_ended,family_priority_shared,section_state_set,essential_safety_set,consent_review_decided,consent_review_opened}`,
`student.prior_assessment.created`, `student.document.{uploaded,downloaded,deleted}`, `file.malware_detected`,
`import.{batch_created,mapping_confirmed,row_edited,file_replaced,confirmed,cancelled,completed,undone,error_report_downloaded}`,
`transfer.{requested,accepted,rejected,cancelled,expired,applied}`, `export.student_bundle_requested`,
`platform.data_controls.changed`, `ops.{manual_erasure,manual_split}` (bổ sung 2026-12-08, FR-074: chỉ ghi qua CLI
runbook R3/R6 — phần sau thay đổi gồm phạm vi bảng → id, số phiếu duyệt, id người duyệt, người vận hành, SHA-256
script; lý do là mã). Trường `before/after` chỉ ID, trạng thái, mã lý do (danh sách trắng, FR-076).
