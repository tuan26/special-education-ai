---
description: "Danh sách task triển khai Feature 003 — Thư viện giáo dục"
---

# Tasks: Feature 003 — Thư viện giáo dục (kỹ năng, mục tiêu, hoạt động, đo lường)

**Input**: `specs/003-educational-goal-library/` — spec.md, plan.md, research.md, data-model.md, contracts/, quickstart.md.
**Tests**: BẮT BUỘC (Hiến chương — test trước; DoD mục 1: mọi FR có test, TC-01 → TC-13 chạy thật). Test viết trước và phải
FAIL trước khi triển khai.
**Điều kiện bắt đầu `/speckit-implement`**: founder duyệt spec + plan 003; PR Feature 002 được duyệt; analyze không còn
Critical/High (plan.md mục "Điều kiện trước `/speckit-implement`").

## Format: `[ID] [P?] [Story] Mô tả`

- **[P]**: chạy song song được (khác file, không phụ thuộc task chưa xong).
- **[USn]**: user story trong spec.md. **[HUMAN]**: cần người thật — agent KHÔNG đánh dấu [X] nếu chưa thực hiện.
- Đường dẫn: `apps/api/src/...`, `apps/api/tests/...`, `apps/web/...`, `packages/contracts/...` (plan.md "Project Structure").
- Ràng buộc trường lấy từ `data-model.md` (nguồn chuẩn); task chỉ trích dẫn `Entity.field`, không chép lại.

---

## Phase 1: Setup

- [ ] T001 Tạo khung module `apps/api/src/modules/library/` (`index.ts`, `domain/`, `application/`, `infra/`, `http/`) và đăng ký module trong `apps/api/src/app.ts`; thêm luật depcruise cho `library` trong `packages/config/dependency-cruiser.cjs`
- [ ] T002 [P] Tạo thư mục schema `packages/contracts/src/v1/library/index.ts` và xuất từ `packages/contracts/src/v1/index.ts`
- [ ] T003 [P] Bật extension `pg_trgm` trong bước `db:bootstrap` (`apps/api/src/db/bootstrap.ts`) và ảnh Testcontainers dùng chung (`apps/api/tests/support/`); kiểm chứng không cần thư viện mới
- [ ] T004 [P] Tạo khung route web `apps/web/app/(app)/thu-vien/page.tsx` và `apps/web/app/(platform)/thu-vien-he-thong/page.tsx` (trạng thái tải/rỗng/lỗi), mục điều hướng "Thư viện" theo quyền

---

## Phase 2: Foundational (chặn mọi user story)

**Mục tiêu**: contract #1–#4 (plan.md "Thay đổi contract 001/002"), migration 0040–0042, domain dùng chung. Regression 001 + 002
xanh trước khi mở lane.

### Tests trước (phải FAIL)

- [ ] T005 [P] Isolation test lớp `shared_catalog` trong `apps/api/tests/isolation/library-shared-catalog.test.ts`: tổ chức B không đọc/ghi hàng của A; mục chung chưa Published không đọc được qua `app_user`; tham chiếu chéo tổ chức bị trigger từ chối; registry phủ mọi bảng `library_*` (TC-06, SC-005)
- [ ] T006 [P] Unit test vòng đời trong `apps/api/tests/unit/library/lifecycle.test.ts`: 6 trạng thái, chuyển hợp lệ/không hợp lệ, độc lập tác giả–kiểm định, cần kiểm định chuyên ngành (FR-030, FR-031, FR-018)
- [ ] T007 [P] Unit test kiểm tra tự động trong `apps/api/tests/unit/library/validation.test.ts`: trường bắt buộc theo loại, động từ mơ hồ, nguồn + nhóm giấy phép, an toàn/điều kiện dừng, nội dung cấm (FR-012, FR-015, FR-016, FR-032, TC-11)
- [ ] T008 [P] Unit test chỉ số và tiêu chí trong `apps/api/tests/unit/library/measurement.test.ts`: 11 loại, `%` chỉ hợp lệ với 3 loại, `min_opportunities`, `steps`, đúng một chỉ số chính, giá trị đặc biệt khác 0; mục tiêu giao tiếp mặc định chấp nhận mọi phương thức (FR-013); tham số mặc định của mẫu mục tiêu (FR-011) (FR-020 → FR-024, TC-05)
- [ ] T009 [P] Unit test chuẩn hóa tìm kiếm trong `apps/api/tests/unit/library/search-normalize.test.ts`: bỏ dấu, `đ→d`, chữ thường, gộp khoảng trắng (FR-050)
- [ ] T010 [P] Integration test tầng dữ liệu trong `apps/api/tests/integration/library/db-guards.test.ts`: partial UNIQUE một Published mỗi mục, trigger bất biến từ Approved, `library_transition` từ chối tự duyệt (TC-02 tầng dữ liệu), chu trình DAG bị từ chối (TC-04)

### Triển khai

- [ ] T011 Thêm lớp registry `shared_catalog` vào `apps/api/src/db/table-registry.ts` + kiểm tra RLS ENABLE/FORCE cho lớp này trong `apps/api/tests/security/registry-shared-catalog.test.ts` (contract #1, R3-01)
- [ ] T012 Migration `apps/api/src/db/migrations/0040_library_core.ts` theo data-model.md §2 và §4: `library_skill_groups` (`code`, `status`), `library_items` (`kind`, `code` UNIQUE theo phạm vi, `share_scope`, `skill_group_id` bắt buộc khi `kind = skill`), `library_item_branches`, `library_item_versions` (`status`, `change_kind`, `evidence_level` CHECK D chỉ khi `organization_id IS NOT NULL`, `specialist_required`, `deprecated_reason`, `row_version`), bảng con §2.4 (`library_version_tags.tag_type`, `library_version_tags.polarity`, `library_skill_prerequisites.kind`), `library_sources.license_group`, `library_sources.source_type`, `library_reviews` (`review_type`, `decision`, `comment_vi` bắt buộc khi `request_changes`, append-only), danh mục §2.8 (`library_catalog_entries.catalog`, `library_terms.synonyms_norm`), bảng tổ chức §2.9 (`library_feedback.kind`, `library_import_batches.row_errors`), `platform_library_roles.role` §2.10; RLS + chính sách data-model §1; trigger `library_same_scope_ref`, `library_versions_immutable`; seed `library_support_scale` (D-18 + 3 giá trị đặc biệt)
- [ ] T013 Migration `apps/api/src/db/migrations/0041_library_search.ts`: `library_item_versions.search_text` + index GIN `gin_trgm_ops`, index `(tag_type, tag_code)`, hàm tìm kiếm phân trang (R3-04)
- [ ] T014 Migration `apps/api/src/db/migrations/0042_library_query.ts`: `library_version_events` (`event`, append-only), hàm `library_transition`, `library_check_cycle`, `library_query_goals`, `library_query_activities`, `library_query_version`, `library_query_events_since` (SECURITY DEFINER, guard `session_user`/`app_current_org()`), quyền EXECUTE (data-model §4)
- [ ] T015 [P] Thêm action `library.read|author|review|publish|manage|import|export` và vai trò bổ sung "Biên soạn thư viện", "Kiểm định thư viện" vào ma trận quyền `apps/api/src/modules/authz/` + seed vai trò; vai trò nền tảng `platform_library_roles` (MFA, audit) trong `apps/api/src/modules/platform/` (contract #2, #3)
- [ ] T016 [P] Đăng ký mục đích tệp `library_document` (`canRead` theo `library_items.share_scope`; chỉ tệp `clean`) qua `registerFilePurpose` trong `apps/api/src/modules/library/infra/file-purpose.ts` (gọi qua `platform/index.ts`) (contract #4)
- [ ] T017 [P] Schema Zod `packages/contracts/src/v1/library/`: `content` theo loại (data-model §3), loại chỉ số + tiêu chí (discriminated union), DTO danh sách/chi tiết, mã lỗi mới (contracts/api-v1.md §5); sinh OpenAPI
- [ ] T018 [P] Domain `apps/api/src/modules/library/domain/lifecycle.ts`, `validation.ts`, `measurement.ts`, `search-normalize.ts`, `dag.ts` làm T006–T009 xanh
- [ ] T019 Repo Kysely `apps/api/src/modules/library/infra/library-repo.ts` (đọc/ghi qua tenant context; hàng chung qua `app_platform`) và audit event `library.*` vào danh mục audit
- [ ] T020 Chạy regression đầy đủ 001 + 002 + T005/T010 xanh; ghi kết quả thật vào `specs/003-educational-goal-library/implementation-status.md`

**Checkpoint**: nền xong — mở lane A (US3, US4, US7) và lane B (US1, US2) song song.

---

## Phase 3: User Story 3 — Biên soạn và kiểm định độc lập, có phiên bản (P1) 🎯 MVP (lane A)

**Mục tiêu**: Draft → Review Requested → Approved → Published → Deprecated/Archived, độc lập, phiên bản bất biến.
**Independent Test**: đưa mục mẫu qua đủ vòng đời trong tổ chức giả lập; người biên soạn không tự duyệt được (UI, API, DB).

- [ ] T021 [P] [US3] Integration test `apps/api/tests/integration/library/authoring-review.test.ts`: tạo/sửa Draft (khóa lạc quan), validate, submit (`independence_ack`), review (`403 self_review_forbidden`), publish (`409 specialist_review_missing`), new-version → công bố → bản cũ `deprecated` lý do `superseded`, deprecate khẩn cấp, archive, so sánh hai phiên bản (`versions/compare`), mục Published có nguồn + nhóm giấy phép + mức bằng chứng + giới hạn + kiểm định viên ≠ người biên soạn (SC-006), audit đầy đủ (TC-02, TC-03, TC-10, TC-11)
- [ ] T022 [US3] Service `apps/api/src/modules/library/application/authoring.ts` (tạo mục, sửa Draft, phiên bản mới với `library_item_versions.change_kind`, validate) và `review.ts` (hàng đợi, quyết định + checklist 8 điểm theo `library_reviews.checklist`, publish/deprecate/archive qua `library_transition`)
- [ ] T023 [US3] Nguồn và giấy phép: service + route quản lý nguồn (data-model.md `library_sources.source_type`, `library_sources.license_group`, `library_sources.checked_on`) và liên kết `library_version_sources` trong `apps/api/src/modules/library/application/sources.ts`; chọn nguồn trong form biên soạn (FR-057, FR-058, SC-006)
- [ ] T024 [US3] Routes `apps/api/src/modules/library/http/authoring-routes.ts` theo contracts/api-v1.md §2 (🔐 cho publish)
- [ ] T025 [US3] Sự kiện phiên bản: ghi `library_version_events` khi publish/deprecate; thông báo cho người biên soạn khi cần sửa (khung thông báo 001)
- [ ] T026 [P] [US3] Web biên soạn `apps/web/app/(app)/thu-vien/bien-soan/` (form theo loại, kiểm tra tự động hiện lỗi theo trường, cam kết độc lập, gắn thẻ phương pháp/thực hành/chương trình/công cụ FR-059, cảnh báo không nhập dữ liệu trẻ FR-072)
- [ ] T027 [P] [US3] Web kiểm định `apps/web/app/(app)/thu-vien/kiem-dinh/` (hàng đợi, checklist, yêu cầu sửa có lý do) và lịch sử phiên bản + so sánh `apps/web/app/(app)/thu-vien/[itemId]/lich-su/` (FR-035)
- [ ] T028 [US3] Thư viện hệ thống (D-42, contracts/api-v1.md §4): routes `/platform/library/…` trong `apps/api/src/modules/library/http/platform-routes.ts` (ghi hàng `organization_id IS NULL` qua `app_platform`, Ⓜ, luôn kiểm định độc lập), gán/thu hồi vai trò (data-model.md `platform_library_roles.role`) 🔐, web `apps/web/app/(platform)/thu-vien-he-thong/` (biên soạn, kiểm định, vai trò); integration test `apps/api/tests/integration/library/platform-library.test.ts`
- [ ] T029 [US3] Phản hồi thực địa (FR-036): service + route `POST /library/versions/{id}/feedback`, hiển thị cho người biên soạn

---

## Phase 4: User Story 4 — Đo lường đa dạng theo từng mục tiêu (P1) (lane A)

**Independent Test**: tạo mục tiêu với mỗi loại chỉ số; tiêu chí không tương thích bị từ chối; giá trị đặc biệt không tính là 0.

- [ ] T030 [P] [US4] Integration test `apps/api/tests/integration/library/measurement-api.test.ts`: 11 loại qua API, `422 validation_failed` khi "80%" cho `FREQUENCY`, đúng một chỉ số chính, nhãn thang theo tổ chức (TC-05)
- [ ] T031 [US4] Gắn kiểm tra chỉ số vào validate/submit (T022) và cấu hình nhãn thang `library_support_scale_labels` qua `GET/PUT /library/settings` trong `apps/api/src/modules/library/application/settings.ts`
- [ ] T032 [P] [US4] Thành phần web chọn loại chỉ số + tiêu chí động `apps/web/components/library/measurement-editor.tsx` và hiển thị ở trang mục tiêu

---

## Phase 5: User Story 7 — Phân loại kỹ năng và danh mục dùng chung (P2) (lane A)

**Independent Test**: ngừng dùng một kỹ năng → không xóa, không cấp lại mã, mục tiêu liên quan nhận cảnh báo.

- [ ] T033 [P] [US7] Integration test `apps/api/tests/integration/library/taxonomy.test.ts`: `library_skill_groups.status = retired` giữ mã, không tái cấp; cảnh báo mục tiêu liên quan; danh mục có phiên bản; từ đồng nghĩa (FR-001 → FR-008, FR-071)
- [ ] T034 [US7] Service + routes danh mục `apps/api/src/modules/library/application/catalogs.ts` (`GET /library/catalogs`; quản lý danh mục chung dưới `/platform/library/catalogs|terms`), đọc 9 lĩnh vực / nhóm sở thích / nhóm nhu cầu hỗ trợ qua `students/index.ts`
- [ ] T035 [P] [US7] Web quản lý danh mục `apps/web/app/(platform)/thu-vien-he-thong/danh-muc/` và cây kỹ năng (đồ thị kỹ năng nền REQUIRED/SUPPORTIVE)

---

## Phase 6: User Story 1 — Giáo viên tìm và hiểu hoạt động (P1) (lane B)

**Independent Test**: với nội dung mẫu đã công bố, giáo viên tìm không dấu, lọc, mở hoạt động; an toàn hiện trước các bước; 360 px.

- [ ] T036 [P] [US1] Integration test `apps/api/tests/integration/library/search.test.ts`: tìm không dấu/lỗi gõ, đồng nghĩa, lọc theo thẻ, giáo viên không thấy Draft/Review Requested/Approved/Deprecated/Archived, xếp hạng mã > tên > mô tả, mục chung bị tổ chức ẩn không hiện; người biên soạn/kiểm định lọc thêm theo trạng thái (FR-052) (TC-01, FR-044)
- [ ] T037 [P] [US1] Kiểm tra hiệu năng `apps/api/tests/integration/library/search-perf.test.ts`: 2.000 mục giả lập, trung vị ≤ 1 giây phía server (SC-003)
- [ ] T038 [US1] Service + route `POST /library/search`, `GET /library/items/{id}` (`apps/api/src/modules/library/application/search.ts`, `http/read-routes.ts`) theo contracts/api-v1.md §1
- [ ] T039 [P] [US1] Web tìm kiếm + bộ lọc `apps/web/app/(app)/thu-vien/page.tsx` (tìm tiếng Việt, bộ lọc gọn trên điện thoại, nhãn nguồn + trạng thái kiểm định)
- [ ] T040 [P] [US1] Web trang hoạt động `apps/web/app/(app)/thu-vien/hoat-dong/[itemId]/page.tsx`: an toàn trước các bước, bước đánh số, hỗ trợ theo mức, điều kiện dừng, cách ghi kết quả (FR-053)

---

## Phase 7: User Story 2 — Chuyên gia chọn mục tiêu đủ thông tin (P1) (lane B)

**Independent Test**: đi từ kỹ năng → kỹ năng nền/kế tiếp → mục tiêu → hoạt động liên quan; thấy nguồn, mức bằng chứng, giới hạn.

- [ ] T041 [P] [US2] Integration test `apps/api/tests/integration/library/goal-detail.test.ts`: chi tiết mục tiêu có `prerequisites`/`nextSkills`/`relatedActivities`/`sources`, cảnh báo kỹ năng nền không chặn (FR-005, FR-010, FR-054)
- [ ] T042 [P] [US2] Web trang mục tiêu `apps/web/app/(app)/thu-vien/muc-tieu/[itemId]/page.tsx` và trang kỹ năng `apps/web/app/(app)/thu-vien/ky-nang/[itemId]/page.tsx` (nguồn, `library_item_versions.evidence_level`, giới hạn, liên kết)

---

## Phase 8: User Story 5 — Thư viện riêng của trung tâm (P2) (lane C)

**Independent Test**: tổ chức A tạo mục riêng; tổ chức B không tìm thấy, không truy cập bằng id (API, contract, DB).

- [ ] T043 [P] [US5] Integration test `apps/api/tests/integration/library/private-library.test.ts`: sao chép mục chung thành Draft `ORG-…` + `library_items.derived_from_version_id`; phạm vi `library_items.share_scope` (`org|branches`); ẩn mục chung; 404 chéo tổ chức (TC-06, FR-040 → FR-044)
- [ ] T044 [P] [US5] Integration test `apps/api/tests/integration/library/documents-import-export.test.ts`: tài liệu chưa quét `409 file_not_clean` (TC-08); nhập dòng hợp lệ → Draft, dòng lỗi có lý do, 0 dòng Published; xuất chống chèn công thức + kiểm quyền 4 bước (TC-09)
- [ ] T045 [US5] Service sao chép/ẩn/phạm vi chia sẻ `apps/api/src/modules/library/application/private-library.ts` + routes `copy-to-draft`, `hide/unhide`
- [ ] T046 [US5] Tài liệu nội bộ `apps/api/src/modules/library/application/documents.ts` (tải lên → quét → liên kết ≤ 5 phút khi `clean`)
- [ ] T047 [US5] Nhập `apps/api/src/modules/library/infra/importer.ts` (dùng `spreadsheetReader` qua `imports/index.ts`, bảng `library_import_batches`) và xuất `infra/exporter.ts` (khung xuất 001, contract #5)
- [ ] T048 [P] [US5] Web thư viện riêng: nút "Sao chép thành bản nháp", "Tạo mục riêng", nhập/xuất, tài liệu (`apps/web/app/(app)/thu-vien/rieng/`)

---

## Phase 9: User Story 6 — Data contract cho AI và feature sau (P2) (lane C)

**Independent Test**: gọi contract với bộ lọc giả lập; 100% Published, cùng tenant hoặc chung, A–C khi `purpose = "ai"`.

- [ ] T049 [P] [US6] Contract test `apps/api/tests/integration/library/library-query.contract.test.ts` theo contracts/library-query.md §Quy tắc 1–12 (FR-065 → FR-067): Published-only, loại D khi AI, tenant, ẩn mục chung, loại `unsuitable`, rỗng có `reason`, `getVersion` bất biến, không có tham số định danh trẻ/chẩn đoán, `insufficient_data` ≠ loại `unsuitable`, kết quả kèm điều kiện áp dụng + an toàn, Deprecated không vào đề xuất mới, D loại khi AI nhưng `measurementOf` vẫn đọc được mục D đã tham chiếu (TC-07, SC-004)
- [ ] T050 [P] [US6] Test IEP giả lập `apps/api/tests/integration/library/iep-stability.test.ts`: tham chiếu `(mã, phiên bản)` không đổi khi công bố bản mới; `listVersionEventsSince` trả sự kiện (TC-03, SC-008)
- [ ] T051 [US6] Triển khai `LibraryQuery` trong `apps/api/src/modules/library/application/library-query.ts`, xuất qua `apps/api/src/modules/library/index.ts`

---

## Phase 10: Nội dung mẫu, kiểm định chuyên môn thật, ghép

- [ ] T052 Seed `apps/api/src/db/seed/library-sample.ts` + script `db:seed:library-sample`: 15 mục từ `docs/research/003-sample-content-draft.md`, trạng thái Draft, cờ `library_items.is_sample`, nhãn "Mẫu — chưa kiểm định", chặn production (FR-070); fixture kiểm thử công bố riêng `apps/api/tests/fixtures/library-test-fixtures.ts` (`library_items.is_test_fixture`, mã `TEST-`, "[KIỂM THỬ]") (FR-073)
- [ ] T053 [P] Security test `apps/api/tests/security/library-leak-scan.test.ts`: mở rộng `leak-scan.test.ts` của 002 sang bảng 003; không cột chẩn đoán/độ tuổi chuẩn (FR-006, FR-072)
- [ ] T054 E2E `apps/web/tests/e2e/full-003-library-flow.spec.ts` + `playwright.full-003.config.ts`: Q1–Q11 quickstart.md qua giao diện thật (TC-12)
- [ ] T055 [P] Axe + 360 px `apps/web/tests/e2e/a11y-library.spec.ts` cho tìm kiếm, hoạt động, mục tiêu, biên soạn, kiểm định, lịch sử (TC-13, FR-056)
- [ ] T056 Ảnh giao diện 360/1280 px `docs/screenshots/003/` + gallery (DoD 5)
- [ ] T057 Ghép: isolation đầy đủ + regression 001/002/003 + E2E; CI xanh trên commit cuối; cập nhật `implementation-status.md` và `acceptance-report.md`
- [ ] T058 [HUMAN] Hai chuyên gia thật (biên soạn ≠ kiểm định) đưa 15 mục mẫu Draft → Published trên dữ liệu giả lập, ghi thời gian kiểm định trung bình mỗi mục (SC-007, D-09) — không chặn phát triển
- [ ] T059 [HUMAN] Buổi thử với giáo viên 7 chi nhánh: tìm hoạt động ≤ 60 giây trên điện thoại, nêu đúng bước/hỗ trợ/cách ghi (SC-001, SC-002)
- [ ] T060 [HUMAN] Kiểm định viên chuyên ngành (OT/SLP/hành vi) duyệt các mục mẫu có cờ chuyên ngành (D-44, D-45, FR-018)
- [ ] T061 [HUMAN] Rà soát bản quyền/giấy phép nguồn trước khi thương mại hóa (Q9, Q13 — mở host tra cứu) (FR-057 → FR-060)

---

## Dependencies & Execution Order

- Phase 1 → Phase 2 (chặn tất cả) → lane A (US3 → US4 → US7) ∥ lane B (US1 → US2) → lane C (US5, US6) → Phase 10.
- US1/US2 dùng dữ liệu Published tạo trực tiếp trong fixture test, không chờ UI của US3.
- US5 cần US3 (vòng đời) và US1 (tìm kiếm); US6 cần T014 + US3 (sự kiện phiên bản).
- Task [HUMAN] chạy song song, không chặn task tự động; chỉ đánh dấu khi đã làm thật.
- Tối đa 2 agent cùng lúc (quy trình hiện hành); migration 0040–0042 chỉ do agent nền viết.

## Parallel Examples

- Phase 2: T005–T010 cùng lúc; sau migration: T015, T016, T017, T018 cùng lúc.
- Lane A ∥ Lane B: T021 + T036 + T037 cùng lúc; T026/T027 ∥ T039/T040.
- Lane C: T043 ∥ T044 ∥ T049 ∥ T050.

## Implementation Strategy

1. **MVP**: Phase 1 + 2 + US3 (vòng đời độc lập) + US1 (tìm và đọc hoạt động) — đủ để chuyên gia đưa mục mẫu lên và giáo viên dùng.
2. Tiếp: US4, US2, US7 → US5, US6 → Phase 10.
3. Mỗi lane: test trước, checkpoint 10 phút từ trong worktree, agent chính ghép (merge, không rebase), chạy full suite, đánh dấu [X].
