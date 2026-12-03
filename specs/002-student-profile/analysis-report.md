# Báo cáo `/speckit-analyze` — 002 Hồ sơ trẻ và kết quả đánh giá (2026-12-03)

Phân tích chéo `spec.md`, `plan.md`, `tasks.md`, `data-model.md`, `contracts/`, `research.md`, `quickstart.md`, đối chiếu với
Hiến chương v1.2.0, `CLAUDE.md`, `docs/decisions/decisions-for-approval.md` (D-02, D-27, D-31, D-32), quyết định gốc của
founder ngày 2026-12-03 (Q1–Q3, mục III–VIII) và nền 001 (plan, data-model, migration 0001–0013, cấu trúc module, mẫu RLS
`owner_access` + hàm `SECURITY DEFINER` hẹp, job `actor: system`).

- Lệnh: `.specify/scripts/bash/check-prerequisites.sh --json --require-spec --require-tasks --include-tasks` →
  `FEATURE_DIR = specs/002-student-profile`, có đủ spec/plan/tasks + research, data-model, contracts, quickstart.
- `.specify/extensions.yml`: không có → không có hook trước/sau.
- Lần 1 chỉ đọc. Các sửa đổi được làm **sau** lần 1 theo chỉ đạo (sửa CRITICAL/HIGH và MEDIUM sửa nhanh, không đổi quyết
  định founder, không mở rộng phạm vi). Kết quả lần 2 và lần 3 (sau quyết định FQ) ở cuối báo cáo.

## Lần 1 (trước sửa)

### Specification Analysis Report

| ID | Category | Severity | Location(s) | Summary | Recommendation | Xử lý |
|----|----------|----------|-------------|---------|----------------|-------|
| D1 | Constitution | CRITICAL | spec.md FR-031; data-model.md §2.7 `external_assessments.provided_by` | Cho phép hồ sơ loại **Chẩn đoán** có nguồn "cơ sở gửi trực tiếp". Hiến chương I: "Kết quả chẩn đoán chỉ được ghi nhận từ hồ sơ do người giám hộ cung cấp". | Loại `diagnosis` chỉ nhận `provided_by = guardian` (CHECK + service + test) | ✅ Đã sửa: FR-031, data-model CHECK, permissions `s3.create`, T024, T086, T091 |
| U1 | Underspecification / Security | HIGH | contracts/permissions.md `s3.create` (O/B/PC); data-model §3.1 (owner/QL/CG tư vấn chỉ có S3M khi chưa mở có lý do); spec FR-033 "người tạo thấy nội dung mình đang nhập" | Người được phép tạo hồ sơ khám nhưng không có mức S3 không ghi được vào `external_assessment_contents`/tài liệu S3 dưới RLS `WITH CHECK` S3; chưa có thiết kế → nguy cơ khi triển khai lách RLS (role đặc quyền, hàm mở rộng) hoặc lộ nội dung qua `RETURNING` | Định nghĩa policy INSERT tách SELECT (INSERT theo S3M + người tạo; SELECT cần S3), cấm `RETURNING`; test | ✅ Đã sửa: data-model §3.2, plan "Ghi chú triển khai", permissions, T015, T086, T091, T094 |
| D2 | Constitution (VI) / Coverage | HIGH | data-model §3.1 ("thiếu ngữ cảnh → ∅"); contracts/internal-interfaces.md §5 (job `students.purge_drafts`, `expire_transfers`, `apply_transfer`, `end_invalid_assignments`, `imports.purge`, `consent.dsr_due_reminders`) | Job hệ thống chạy `app_job` không có `app.active_role` → RLS theo trẻ trả 0 dòng, các job này không làm được việc; không có thiết kế thay thế → nguy cơ dùng role đặc quyền/BYPASSRLS (cấm bởi Hiến chương VI) | Mỗi thao tác bảo trì là hàm `SECURITY DEFINER` hẹp chỉ `app_job` gọi (mẫu `record_audit` của 001), không policy mở cho `app_job`; test | ✅ Đã sửa: data-model §3 (quy tắc chung) + §3.3, plan, T008, T025, T050, T062, T078, T132, T147, T174 |
| E1 | Coverage | HIGH | data-model.md §5 (`0020_imports`); plan Phase 1 ("0014–0019"); tasks.md (không task nào tạo 0020) | Không có task tạo migration nhập dữ liệu (4 bảng); T007 (catalog §2a) ở Phase 2 sẽ thất bại; US7 bị chặn | Thêm task migration 0020 vào Phase 2 | ✅ Đã sửa: T174 (Phase 2, sau T025), plan, data-model §5, lane D |
| I1 | Inconsistency / Security | HIGH | spec.md FR-083 ("khuyến nghị chuyên môn đã xác minh" trên thẻ trẻ giáo viên) ↔ FR-033, FR-033c, US4-5, T063 | Thẻ trẻ có thể hiển thị khuyến nghị chưa được Chuyên gia phụ trách chia sẻ → giáo viên đọc nội dung thuộc S3 | Sửa FR-083: chỉ khuyến nghị đã chia sẻ (FR-033c) | ✅ Đã sửa spec FR-083 (T063, API teacher-card vốn đúng) |
| I2 | Inconsistency | HIGH | spec.md FR-018 + Clarifications lần 2 (FQ-4: ngoại lệ lưu ý an toàn **chỉ khi rút M2**) ↔ data-model §3.1 (lưu ý an toàn vẫn hiện cả khi **rút M1**) | data-model mở rộng ngoại lệ an toàn sang M1 mà spec không có; là quyết định an toàn trẻ ↔ quyền riêng tư | Founder quyết (FQ-6); không tự chọn | ⏳ Chưa sửa — ghi chú trong data-model §3.1, chuyển "Cần founder quyết" |
| F1 | Coverage (constrained field) | HIGH | tasks.md T021–T024, T048–T049, T091, T094, T104–T107, T130–T131 ↔ data-model §2 | ~60 trường có ràng buộc (độ dài, enum, NOT NULL, CHECK) không được task triển khai nào trích dẫn `data-model.md Entity.field`, ví dụ `students.full_name` (1–120), `guardians.address` (≤ 300), `external_assessments.facility_name` (1–200), `external_assessment_contents.verbatim_result` (≤ 20.000), `consent_form_versions.body_text` (≤ 20.000), `import_batches.file_format` | Thêm trích dẫn vào task migration/dịch vụ | ✅ Đã sửa: T020–T024, T094, T093, T174 |
| E2 | Coverage | MEDIUM | spec FR-014 | Không có task cho cảnh báo trẻ "Đang học" thiếu quan hệ "Hiệu lực" có thẩm quyền đồng ý | Thêm test + hiển thị | ✅ T043, T055 |
| E3 | Coverage | MEDIUM | spec FR-024, Edge Cases (phân công tự kết thúc, trẻ không còn người phụ trách) | Không có task cho danh sách việc "Trẻ chưa có người phụ trách" | Thêm vào US2 | ✅ T058, T064 |
| E4 | Coverage (truy vết) | MEDIUM | tasks.md | 15 FR (FR-010, 012, 013, 015, 018a, 025, 029, 038a, 059, 062, 068, 078–080, 083a) và 3 SC (SC-003, 007, 009) chỉ được phủ ngầm, không task nào ghi mã (Hiến chương IX "NÊN tham chiếu mã") | Ghi mã vào task tương ứng | ✅ Đã thêm mã |
| I3 | Inconsistency (thứ tự/lane) | MEDIUM | tasks.md T139 (lane C, Phase 10) | T139 sửa dịch vụ của lane A/B và của US10 (Phase 12, sau US8) để phát sự kiện — trái quy tắc "mỗi agent chỉ sửa thư mục được giao" và sai thứ tự | Đăng ký mọi loại sự kiện ở Phase 2; mỗi lane tự phát sự kiện | ✅ T033, T048, T062, T076, T077, T096, T104, T116, T139, T147 |
| I4 | Inconsistency | MEDIUM | contracts/permissions.md `prior_assessment.create` = PC ↔ spec FR-038a ("người có quyền sửa hồ sơ phát triển"), FR-044, ma trận (Chuyên gia phụ trách) | Chuyên gia tư vấn được nhập đánh giá giáo dục đã có, rộng hơn spec | Đổi thành PCL | ✅ Đã sửa permissions |
| U2 | Underspecification | MEDIUM | data-model §2.11 `in_app_notifications` (RLS `user_id = app_current_user()` cho mọi lệnh) | `notifyUser` gửi cho người khác (FR-030 thông báo phụ huynh, nhắc yêu cầu dữ liệu) bị `WITH CHECK` chặn | Tách policy INSERT (người nhận là thành viên tổ chức) / SELECT (chính chủ) | ✅ data-model §2.11, T020 |
| U3 | Underspecification / Security | MEDIUM | data-model §3 (`consent_purpose_state`, `students_teacher_contact`, `students_relationship_can_consent` là `SECURITY DEFINER`) | Không nêu kiểm tra mức của người gọi → có thể dò trạng thái đồng ý/tên liên hệ của trẻ ngoài phạm vi | Trả "không có" khi người gọi không có mức với trẻ | ✅ data-model §3 (quy tắc chung), T022, T023 |
| C1 | Constitution (VI) | MEDIUM | tasks.md T008 | Hiến chương VI yêu cầu test ngữ cảnh thiếu, sai **và giả mạo**; task 002 chỉ nêu thiếu/sai (TC-06 có giả mạo) | Bổ sung giả mạo vào T008 | ✅ T008 |
| G1 | Quyết định founder | MEDIUM | spec Clarifications lần 2 + FR-033c ↔ founder Q2/D-31 ("Giáo viên mặc định chỉ xem khuyến nghị…") | Spec chặt hơn quyết định founder: giáo viên chỉ thấy khuyến nghị **sau khi** Chuyên gia phụ trách chia sẻ và biên tập; không được ghi là mặc định chờ xác nhận như FQ-1/FQ-2 | Founder xác nhận (FQ-7); không tự đổi | ⏳ Chuyển "Cần founder quyết" |
| I5 | Terminology | MEDIUM | spec US3-4 ("người có quyền quản trị dữ liệu") ↔ FR-018 ("Chủ TT và người được giao xử lý") | Tên gọi khác nhau cho cùng nhóm người | Thống nhất theo FR-018 | ✅ spec US3-4 |
| I6 | Inconsistency | MEDIUM | plan.md Phase 1 ("migration 0014–0019") ↔ data-model §5 (0014–0020), quickstart | Lệch số migration nền | Thống nhất 0014–0020 | ✅ plan, tasks Phase 2 |
| I7 | Terminology | MEDIUM | spec "S2-GĐ" ↔ plan/data-model/contracts "S2F", "S3M" | Mã mức truy cập khác nhau giữa spec và thiết kế | Ghi ánh xạ trong plan | ✅ plan Summary |
| E5 | Coverage | LOW | spec FR-060 (thông báo khi lô xong) | Không task nào gọi `notifyUser` cho lô nhập | Thêm vào T132 | ✅ T132 |
| L1 | Style | LOW | spec US4 Acceptance Scenarios | Đánh số 1,2,3,4,5,9,7,8,6 | Đánh số lại | ✅ |
| L2 | Style | LOW | spec FR-033c đứng trước FR-033b; SC-013 sau SC-015; TC-26 sau TC-28 | Thứ tự mã lộn xộn | Sắp xếp lại (không đổi mã) | ✅ |
| L3 | Terminology | LOW | research R2-08 `ea_immutable_after_verify` ↔ data-model/tasks `ea_contents_immutable` | Tên trigger lệch | Thống nhất | ✅ research |
| L4 | Pháp lý | LOW | spec bảng dữ liệu cá nhân "Bằng chứng pháp lý"; FR-012 "người đại diện theo pháp luật" | Diễn đạt khẳng định giá trị pháp lý khi NB-03 chưa xác nhận | Thêm "chờ NB-03" | ✅ |
| L5 | Inconsistency | LOW | spec FR-071 ("prototype … trước khi chốt plan UI") ↔ research R2-22 (prototype = chính UI 002, kiểm chứng song song) | Thứ tự kiểm chứng UX khác chữ của spec; founder đã cho phép không trì hoãn phát triển (mục VIII) | Giữ R2-22; founder có thể xác nhận khi duyệt plan | ⏳ Giữ nguyên |
| L6 | Coverage | LOW | T039, T163, T164, T168, T170 | Task quy trình không gắn FR (hồi quy, quickstart, CI, kiểm chứng) | Chấp nhận (DoD, Hiến chương VII) | ⏳ Giữ nguyên |
| L7 | Lane | LOW | tasks.md lane B sửa `students/guardians/{verification,consent-directory}.ts` trong thư mục lane A | Chồng thư mục nhưng tệp được liệt kê đích danh | Chấp nhận; ghép bằng integration test | ⏳ Giữ nguyên |
| L8 | Thứ tự | LOW | T063 (US2) đọc mục hồ sơ/khuyến nghị do US4/US5 ghi | Bảng có từ Phase 2; test dùng fixture | Chấp nhận | ⏳ Giữ nguyên |
| L9 | Quyết định founder | LOW | FQ-2 (Chuyên gia tư vấn chỉ siêu dữ liệu) ↔ founder Q2 ("Chuyên gia được phân công xem đầy đủ theo nhiệm vụ") | Đã được ghi là mặc định thận trọng chờ founder (FQ-2, T166) | Không cần thêm | ⏳ Đang theo dõi qua FQ-2 |

Không phát hiện: dữ liệu trẻ thật trong tài liệu/fixture (mọi ví dụ gắn GIẢ LẬP; mẫu bảng tính thật chỉ ở dạng tiêu đề cột — T167);
dịch vụ ngoài có phí (ClamAV, pdfkit, heic-decode chi phí 0; RAM ClamAV đã thành FQ-5); quyền S3 chỉ ẩn ở UI (FR-033b + RLS +
T015); hệ thống chẩn đoán/suy diễn (FR-032, TC-09, T086); mở rộng phạm vi sang 003–010/014 (chỉ interface/khóa tham chiếu;
`in_app_notifications` và `registerBundleExporter` có lý do trong Complexity Tracking); contract 001 bị đổi mà không có hồi quy
(T039 chạy lại toàn bộ test 001; T020/T030 giữ hành vi logo); tuyên bố "tuân thủ pháp luật" (FR-015 cấm; chỉ hai diễn đạt nhẹ ở L4).

### Constitution Alignment Issues (lần 1)

- **I. An toàn của trẻ** — D1 (CRITICAL): nguồn hồ sơ chẩn đoán. Đã sửa.
- **VI. Tách biệt tenant** — D2 (HIGH): job hệ thống không có đường hợp lệ dưới RLS theo trẻ → nguy cơ role đặc quyền. C1 (MEDIUM): thiếu test ngữ cảnh giả mạo cho 002. Đã sửa.
- **II. Privacy by design** — U1, U3 (đường ghi S3, hàm `SECURITY DEFINER` không kiểm mức). Đã sửa.

### Unmapped Tasks (lần 1)

T022, T023, T024, T028, T033 (task nền chỉ trích data-model, không ghi FR) — đã thêm mã. Còn lại T039, T163, T164, T166, T168, T170
(quy trình/[HUMAN]) — chấp nhận (L6).

### Metrics (lần 1)

| Chỉ số | Giá trị |
|---|---|
| Tổng yêu cầu | 121 (106 FR + 15 SC) |
| Tổng task | 173 (8 [HUMAN]) |
| Bao phủ có ≥ 1 task (theo mã ghi trong task) | 101/121 = 83,5% (89/106 FR, 12/15 SC) |
| Bao phủ ngữ nghĩa (kể cả phủ ngầm) | 119/121 = 98,3% (thiếu FR-014, FR-024) |
| Trường có ràng buộc thiếu trích dẫn | ~60 |
| Ambiguity / Duplication | 0 / 0 (không còn placeholder; không FR trùng) |
| CRITICAL / HIGH / MEDIUM / LOW | 1 / 6 / 12 / 10 |

## Cần founder quyết

| Mã | Câu hỏi | Mặc định đang ghi trong tài liệu | Vì sao không tự quyết |
|---|---|---|---|
| **FQ-6** | Khi người giám hộ **rút M1**, lưu ý an toàn (không có nội dung sức khỏe, ví dụ cách trấn an khi quá tải) có tiếp tục hiển thị cho giáo viên được phân công (gắn "cần rà soát", QL quyết theo runbook R4) như ngoại lệ FQ-4 của M2, hay bị ẩn như mọi dữ liệu S2 theo FR-018? | data-model §3.1: vẫn hiển thị (ghi chú "chờ founder FQ-6"); spec FR-018: ẩn | Đánh đổi an toàn của trẻ ↔ tôn trọng rút đồng ý: thuộc an toàn chuyên môn và quyền riêng tư (I2) |
| **FQ-7** | Giáo viên được phân công thấy khuyến nghị từ hồ sơ khám **ngay khi hồ sơ đã xác minh**, hay chỉ **sau khi Chuyên gia phụ trách chia sẻ và biên tập** (FR-033c)? | Chỉ sau khi chia sẻ (chặt hơn D-31) | Quyết định D-31 viết "giáo viên mặc định xem khuyến nghị"; spec chặt hơn mà chưa được founder xác nhận (G1) |
| (ghi nhận) | Nếu muốn nhận hồ sơ **chẩn đoán do cơ sở gửi trực tiếp** cho trung tâm, cần sửa Hiến chương I (quy trình sửa đổi Hiến chương). | Chỉ nhận chẩn đoán do người giám hộ cung cấp | Nguyên tắc Hiến chương, không thể đổi trong `/speckit-analyze` |

Các câu FQ-1 → FQ-5 đã có trong plan/T166, không lặp lại. Thiết kế hàm bảo trì `SECURITY DEFINER` cho job hệ thống (D2) theo
đúng mẫu đã dùng ở 001 nên không cần quyết định kiến trúc mới; vẫn nằm trong phạm vi rà soát bảo mật NB-04 (T172).

## Lần 2 (sau sửa)

Chạy lại kiểm tra bao phủ (đối chiếu mã FR/SC trong từng task, gồm khoảng "FR-a → FR-b"), kiểm tra trích dẫn trường có ràng
buộc và rà lại các điểm đã sửa.

### Metrics (lần 2)

| Chỉ số | Giá trị |
|---|---|
| Tổng yêu cầu | 121 (106 FR + 15 SC) |
| Tổng task | 174 (8 [HUMAN]; thêm T174 — migration 0020 ở Phase 2) |
| Bao phủ có ≥ 1 task | **121/121 = 100%** (106/106 FR, 15/15 SC) |
| Trường có ràng buộc thiếu trích dẫn | 0 với các ràng buộc độ dài/enum/CHECK/NOT NULL ở data-model §2 (còn vài cột không ràng buộc như `student_view_marks.last_logged_at` — không áp dụng) |
| Vi phạm Hiến chương v1.2.0 | 0 |
| CRITICAL / HIGH / MEDIUM / LOW còn mở | **0 / 1 / 1 / 5** |

Còn mở: **I2** (HIGH → FQ-6) và **G1** (MEDIUM → FQ-7) chờ founder; **L5–L9** (LOW) chấp nhận có ghi chú.

### Tệp đã sửa

- `spec.md`: FR-031 (chẩn đoán chỉ từ người giám hộ), FR-083 (khuyến nghị đã chia sẻ), US3-4, đánh số US4, thứ tự FR-033b/c,
  SC-013, TC-26, diễn đạt pháp lý (bảng dữ liệu cá nhân, FR-012), dòng trạng thái.
- `data-model.md`: CHECK `external_assessments.provided_by`; policy `in_app_notifications`; quy tắc chung hàm `SECURITY DEFINER`;
  §3.2 ghi S3 khi chỉ có S3M; §3.3 job hệ thống; ghi chú FQ-6 ở §3.1; bảng hàm và migration 0019/0020.
- `plan.md`: trạng thái (FQ-6, FQ-7), ánh xạ S2F/S3M, migration 0014–0020, 4 ghi chú triển khai mới.
- `contracts/permissions.md`: `prior_assessment.create` → PCL; ghi chú `s3.create`.
- `research.md`: tên trigger `ea_contents_immutable`.
- `tasks.md`: thêm T174; bổ sung T008, T015, T020–T025, T028, T033, T035, T042, T043, T048–T050, T055, T058, T062, T064, T069,
  T071, T076–T078, T086, T091, T093, T094, T096, T102, T104, T107, T108, T116–T118, T120, T124, T131, T132, T139, T143, T146,
  T147, T153, T166; cập nhật lane D, phụ thuộc, tổng số task.

### Next Actions

- Không còn CRITICAL. Còn 1 HIGH (I2) cần founder trả lời FQ-6 trước `/speckit-implement` (plan §"Điều kiện trước
  `/speckit-implement`" mục 4). FQ-7 nên trả lời cùng lúc với FQ-1 → FQ-5 (T166).
- Sau khi founder trả lời: cập nhật spec Clarifications + data-model §3.1 (FQ-6) và FR-033c/ma trận (FQ-7) nếu đổi, rồi chạy
  lại `/speckit-analyze` nhanh.
- Founder duyệt spec + plan (gồm §"Thay đổi contract 001") theo `CLAUDE.md`; chỉ sau đó mới `/speckit-implement`.

## Phụ lục A — Coverage Summary (lần 2)

| Requirement Key | Has Task? | Task IDs | Notes |
|-----------------|-----------|----------|-------|
| FR-001 | ✔ | T021, T040 | |
| FR-002 | ✔ | T021, T040 | |
| FR-003 | ✔ | T021, T043 | |
| FR-004 | ✔ | T021, T043 | |
| FR-005 | ✔ | T041, T043 | |
| FR-006 | ✔ | T043 | |
| FR-007 | ✔ | T043 | |
| FR-008 | ✔ | T043 | |
| FR-009 | ✔ | T053 | |
| FR-010 | ✔ | T022, T043, T049 | Trước sửa: chỉ phủ ngầm, thiếu mã truy vết (E4) |
| FR-011 | ✔ | T022, T045 | |
| FR-012 | ✔ | T022, T049 | Trước sửa: chỉ phủ ngầm, thiếu mã truy vết (E4) |
| FR-013 | ✔ | T022, T117 | Trước sửa: chỉ phủ ngầm, thiếu mã truy vết (E4) |
| FR-013a | ✔ | T115 | |
| FR-014 | ✔ | T043, T055 | Trước sửa: **không có task** (E2/E3) |
| FR-015 | ✔ | T023 | Trước sửa: chỉ phủ ngầm, thiếu mã truy vết (E4) |
| FR-016 | ✔ | T023, T068 | |
| FR-016a | ✔ | T068, T082 | |
| FR-017 | ✔ | T069 | |
| FR-017a | ✔ | T013, T103 | |
| FR-018 | ✔ | T070, T077 | |
| FR-018a | ✔ | T023, T071, T078 | Trước sửa: chỉ phủ ngầm, thiếu mã truy vết (E4) |
| FR-018b | ✔ | T084 | |
| FR-019 | ✔ | T012, T072 | |
| FR-020 | ✔ | T012, T069 | |
| FR-021 | ✔ | T021, T058 | |
| FR-022 | ✔ | T028, T058 | |
| FR-023 | ✔ | T058 | |
| FR-024 | ✔ | T055, T058, T064 | Trước sửa: **không có task** (E2/E3) |
| FR-025 | ✔ | T025, T028 | Trước sửa: chỉ phủ ngầm, thiếu mã truy vết (E4) |
| FR-025a | ✔ | T060, T100 | |
| FR-026 | ✔ | T113 | |
| FR-027 | ✔ | T022, T113 | |
| FR-027a | ✔ | T113 | |
| FR-027b | ✔ | T023, T073, T113 | |
| FR-028 | ✔ | T022, T113 | |
| FR-029 | ✔ | T118, T120 | Trước sửa: chỉ phủ ngầm, thiếu mã truy vết (E4) |
| FR-030 | ✔ | T116 | |
| FR-031 | ✔ | T024, T086 | |
| FR-032 | ✔ | T024, T086 | |
| FR-033 | ✔ | T024, T088 | |
| FR-033a | ✔ | T024, T088 | |
| FR-033b | ✔ | T015, T024, T025 | |
| FR-033c | ✔ | T024, T089 | |
| FR-034 | ✔ | T024, T087 | |
| FR-035 | ✔ | T024, T087 | |
| FR-036 | ✔ | T024, T087 | |
| FR-037 | ✔ | T024, T087 | |
| FR-038 | ✔ | T024, T099 | |
| FR-038a | ✔ | T024, T107 | Trước sửa: chỉ phủ ngầm, thiếu mã truy vết (E4) |
| FR-039 | ✔ | T024, T100 | |
| FR-039a | ✔ | T024, T100 | |
| FR-040 | ✔ | T024, T100 | |
| FR-040a | ✔ | T024, T100 | |
| FR-040b | ✔ | T024, T100 | |
| FR-041 | ✔ | T024, T099, T101 | |
| FR-042 | ✔ | T024, T099 | |
| FR-043 | ✔ | T024, T100 | |
| FR-043a | ✔ | T024, T055, T102, T108 | |
| FR-044 | ✔ | T024, T099 | |
| FR-045 | ✔ | T018, T024, T033, T138 | |
| FR-046 | ✔ | T024, T033, T048, T062, T076, T077, … | |
| FR-047 | ✔ | T024, T138 | |
| FR-048 | ✔ | T138 | |
| FR-049 | ✔ | T018, T138 | |
| FR-050 | ✔ | T024, T090 | |
| FR-051 | ✔ | T017, T090 | |
| FR-052 | ✔ | T090 | |
| FR-053 | ✔ | T090 | |
| FR-054 | ✔ | T098 | |
| FR-055 | ✔ | T017 | |
| FR-056 | ✔ | T122, T174 | |
| FR-056a | ✔ | T121, T174 | |
| FR-057 | ✔ | T123, T174 | |
| FR-058 | ✔ | T127, T174 | |
| FR-059 | ✔ | T124, T174 | Trước sửa: chỉ phủ ngầm, thiếu mã truy vết (E4) |
| FR-060 | ✔ | T125, T132, T174 | |
| FR-061 | ✔ | T127, T174 | |
| FR-062 | ✔ | T131, T143, T174 | Trước sửa: chỉ phủ ngầm, thiếu mã truy vết (E4) |
| FR-063 | ✔ | T125, T174 | |
| FR-063a | ✔ | T125, T174 | |
| FR-064 | ✔ | T043 | |
| FR-065 | ✔ | T150, T153 | |
| FR-066 | ✔ | T152 | |
| FR-067 | ✔ | T151 | |
| FR-068 | ✔ | T153 | Trước sửa: chỉ phủ ngầm, thiếu mã truy vết (E4) |
| FR-069 | ✔ | T014, T023, T073 | |
| FR-070 | ✔ | T006, T037 | |
| FR-071 | ✔ | T167 | |
| FR-072 | ✔ | T157, T158 | |
| FR-073 | ✔ | T056 | |
| FR-074 | ✔ | T143 | |
| FR-075 | ✔ | T034, T143 | |
| FR-076 | ✔ | T034, T157 | |
| FR-077 | ✔ | T142 | |
| FR-078 | ✔ | T146 | Trước sửa: chỉ phủ ngầm, thiếu mã truy vết (E4) |
| FR-079 | ✔ | T146 | Trước sửa: chỉ phủ ngầm, thiếu mã truy vết (E4) |
| FR-080 | ✔ | T146 | Trước sửa: chỉ phủ ngầm, thiếu mã truy vết (E4) |
| FR-081 | ✔ | T160 | |
| FR-082 | ✔ | T040 | |
| FR-082a | ✔ | T044 | |
| FR-083 | ✔ | T063 | |
| FR-083a | ✔ | T055 | Trước sửa: chỉ phủ ngầm, thiếu mã truy vết (E4) |
| FR-084 | ✔ | T038 | |
| FR-085 | ✔ | T065 | |
| FR-086 | ✔ | T038 | |
| SC-001 | ✔ | T165, T169 | |
| SC-002 | ✔ | T124, T169 | |
| SC-003 | ✔ | T035, T042 | Trước sửa: chỉ phủ ngầm, thiếu mã truy vết (E4) |
| SC-004 | ✔ | T059 | |
| SC-005 | ✔ | T143 | |
| SC-006 | ✔ | T169 | |
| SC-007 | ✔ | T086 | Trước sửa: chỉ phủ ngầm, thiếu mã truy vết (E4) |
| SC-008 | ✔ | T169 | |
| SC-009 | ✔ | T043, T069 | Trước sửa: chỉ phủ ngầm, thiếu mã truy vết (E4) |
| SC-010 | ✔ | T151 | |
| SC-011 | ✔ | T146 | |
| SC-012 | ✔ | T159 | |
| SC-013 | ✔ | T037 | |
| SC-014 | ✔ | T015 | |
| SC-015 | ✔ | T071 | |

## Phụ lục B — Constrained-Field Coverage (lần 2, theo bảng)

| Field (`Entity.field`) | Canonical Location | Implementing Task IDs | Coverage / Consistency Notes |
|------------------------|--------------------|-----------------------|------------------------------|
| `development_domains.code`, `.status`; `source_categories.locked`, `.manual_selectable` | data-model §2.1 | T021 | Đủ; `.status` thêm ở lần 2 |
| `consent_purposes.code`, `.legal_status`, `.is_ai_processing` | §2.1 | T023 | Đủ |
| `student_org_settings.code_prefix`, `.code_padding`, `.next_code_seq`, `.second_verifier_required` | §2.2 | T021, T048 | Đủ |
| `students.student_code`, `.full_name`, `.preferred_name`, `.birth_month`, `.current_branch_id`, `.enrollment_status`, `.merged_into_id`, `.pseudonym_label`, `.is_synthetic`, `.import_row_id`, `.photo_file_id` | §2.2 | T021, T048, T051, T094, T133, T174 | `.full_name`, `.preferred_name`, `.current_branch_id`, `.photo_file_id` thêm ở lần 2; giới hạn khớp data-model |
| `student_details.date_of_birth`, `.dob_precision`, `.gender`, `.home_language`, `.group_label`, `.admin_note` | §2.2 | T021, T048 | 4 trường thêm ở lần 2 |
| `student_profile_drafts.payload`, `.expires_at` | §2.2 | T021, T050 | Đủ |
| `enrollments.ends_on`, `.status`, `.end_reason_code`, `.end_reason_note` | §2.2 | T021, T147 | 3 trường thêm ở lần 2 |
| `branch_transfers.status`, `.expires_at`, `.to_branch_id`, `.reason_note`, `.kept_assignment_ids` | §2.2 | T021, T147 | 2 trường thêm ở lần 2 |
| `student_assignments.care_role`, `.ends_on`, `.end_reason_code` | §2.2 | T021, T062 | Đủ |
| `guardians.phone_e164`, `.full_name`, `.email`, `.address`, `.contact_note` | §2.3 | T022 | 4 trường thêm ở lần 2 |
| `guardian_relationships.relation_type`, `.status`, `.verification_status`, `.verification_method`, `.evidence_types`, `.is_primary_contact`, `.has_consent_authority`, `.may_be_contacted`, `.restriction_reason_code`, `.verification_note` | §2.3 | T022, T049, T074, T117 | 4 trường thêm ở lần 2 |
| `guardian_account_links.status`, `.verified_by`, `.revoke_reason_code`, `.decision_note` | §2.3 | T022, T116 | `.decision_note` thêm ở lần 2 |
| `consent_form_versions.version_label`, `.body_text`, `.is_sample`; `consent_records.kind`, `.method`, `.guardian_relationship_id`, `.note`; `consent_record_items.decision`, `.purpose_version` | §2.4 | T023, T076, T079 | 4 trường thêm ở lần 2 |
| `data_subject_requests.request_type`, `.status`, `.due_on`, `.requester_verified`, `.assignee_user_id`, `.runbook_step`, `.channel`, `.requester_relationship_id`, `.resolution_note`; `consent_org_settings.dsr_due_days`, `.dsr_warning_days`; `org_data_controls.*` | §2.4 | T023, T074, T077, T078 | 6 trường thêm ở lần 2 |
| `sensitive_access_sessions.reason_code`, `.note`, `.expires_at`, `.dsr_id`, `.active_role` | §2.5 | T024, T092 | `.active_role` thêm ở lần 2 |
| `development_profile_domains.data_state`, `.source_code`, `.version`, `.current_description`, `.does_well`, `.difficulties` | §2.6 | T024, T104 | 3 trường thêm ở lần 2 |
| `student_profile_items.kind`, `.content`, `.category`, `.details`, `.shared_with_teachers`, `.sensitivity`, `.source_code`, `.status`, `.occurred_on`, `.needs_consent_review` | §2.6 | T024, T105 | `.content` thêm ở lần 2 |
| `student_profile_section_states.state`; `prior_educational_assessments.source_code`, `.corrects_id`, `.correction_reason`, `.assessor`, `.tool_name`, `.summary`; `record_revisions.revision_no`, `.sensitivity`, `.snapshot` | §2.6 | T024, T105, T106, T107 | 3 trường thêm ở lần 2 |
| `external_assessments.record_type`, `.specialty`, `.facility_name`, `.facility_type`, `.examined_on`, `.provided_by`, `.verification_status`, `.verified_by`, `.verification_document_type`, `.verification_note`, `.corrects_id`, `.superseded_by_id` | §2.7 | T024, T091 | 6 trường thêm ở lần 2; `.provided_by` có CHECK mới (D1) |
| `external_assessment_contents.verbatim_result`, `.recommendations_original`, `.tool_name`, `.classification_code`, `.center_specialist_note`, `.is_partial_transcription` | §2.7 | T024, T091 | 3 trường thêm ở lần 2 |
| `shared_recommendations.text`, `.revoked_reason`, `.facility_name`, `.examined_on` | §2.7 | T024, T093 | Đủ |
| `student_documents.doc_type`, `.sensitivity`, `.display_name`, `.delete_reason`; `file_objects.scan_status` | §2.8 | T020, T024, T094 | 2 trường thêm ở lần 2 |
| `timeline_events.sensitivity`, `.event_type`, `.summary_key` | §2.9 | T024, T033 | 2 trường thêm ở lần 2 |
| `import_batches.status`, `.file_format`, `.csv_encoding`, `.csv_delimiter`, `.row_count`, `.failure_code`, `.file_sha256`, `.undo_deadline`, `.purge_after`; `import_rows.row_number`, `.status`, `.issues`, `.has_formula`, `.duplicate_candidates`, `.decision`, `.result`, `.applied_at`, `.result_refs`, `.filled_fields`; `import_mapping_templates.name`; `import_branch_locks.branch_id` | §2.10 | T174, T130, T131, T132, T134 | Migration có task từ lần 2 (E1) |
| `in_app_notifications.kind` | §2.11 | T020, T031 | Thêm ở lần 2 |

Không phát hiện ràng buộc trong task mâu thuẫn với data-model (đã so `shared_recommendations.text` ≤ 1.000,
`sensitive_access_sessions.note` 10–200, `consent_org_settings.dsr_due_days` 1–90, `import_batches.row_count` ≤ 5.000,
mã học sinh `HS` + 5 chữ số, giới hạn ZIP/tệp nhập với R2-11).

## Lần 3 (sau quyết định FQ)

Ngày 2026-12-03, sau khi cập nhật tài liệu theo quyết định founder lần 2 (FQ-1 → FQ-7, contract 001, UX 002 — D-33, D-34).
Lệnh: `.specify/scripts/bash/check-prerequisites.sh --json --require-spec --require-tasks --include-tasks` →
`FEATURE_DIR = specs/002-student-profile`, đủ research, data-model, contracts, quickstart, tasks. Không có `.specify/extensions.yml`.
Bao phủ FR/SC và tham chiếu TC kiểm bằng script (gồm khoảng "FR-a → FR-b"), phần còn lại rà thủ công.

### Trạng thái các mục còn mở từ lần 2

| ID | Mức cũ | Kết quả lần 3 |
|---|---|---|
| I2 | HIGH | ✅ Đóng theo FQ-4/6: một quy tắc cho M1 và M2 — chỉ mục `essential_safety` đã xác nhận căn cứ còn hiển thị tối thiểu, "Cần rà soát", không tự xóa (spec FR-018c, data-model §3.1, T025, T070, T178–T180) |
| G1 | MEDIUM | ✅ Đóng theo FQ-7: chia sẻ sau khi Chuyên gia phụ trách xác nhận; lưu nguồn + phiên bản gốc (FR-033c, data-model §2.7, api-v1 §5, T089, T093, T097) |
| L9 | LOW | ✅ Đóng theo FQ-2 (founder xác nhận; thêm điều kiện "lý do không tạo quyền", TC-29, T177) |
| L5–L8 | LOW | ⏳ Giữ nguyên, chấp nhận như lần 2 |

### Phát hiện mới (lần 3) và xử lý

| ID | Category | Severity | Location(s) | Summary | Xử lý |
|----|----------|----------|-------------|---------|-------|
| N1 | Inconsistency | HIGH | spec FR-017 ("căn cứ duy nhất là đồng ý") ↔ FR-018c (xác nhận căn cứ cho lưu ý thiết yếu) | Hai FR mâu thuẫn về căn cứ xử lý sau khi rút | ✅ FR-017 ghi rõ ngoại lệ duy nhất FR-018c; danh mục căn cứ chờ NB-03 |
| N2 | Inconsistency | MEDIUM | spec FR-018 ("ẩn khỏi mọi người dùng") ↔ FR-018c nhóm 1 | Câu tuyệt đối | ✅ FR-018 tham chiếu ngoại lệ nhóm 1 |
| N3 | Inconsistency | MEDIUM | spec "Ma trận quyền 002" ↔ permissions.md (`profile.mark_essential_safety`, `consent_review.decide`) | Ma trận spec thiếu 2 action mới | ✅ Thêm 2 dòng vào ma trận spec |
| N4 | Inconsistency | MEDIUM | spec FR-083b ↔ FR-083a (7 tab); T181 tạo route trang riêng | Có thể thành tab thứ 8 | ✅ FR-083b = nội dung tab Tổng quan theo vai trò; T181 là thành phần gắn vào T055 |
| N5 | Privacy (FR-076) | MEDIUM | data-model `essential_safety` "lý do (audit)" | Văn bản tự do có thể vào audit | ✅ Cột `essential_safety_note` (10–300), audit chỉ action + ID; T024 |
| N6 | Underspecification | MEDIUM | spec FR-017b, plan, TC-30 ("gói xuất") | Gói xuất không gắn mục đích đồng ý cụ thể | ✅ FR-017b chỉ áp cho job theo mục đích (lô nhập M1, ảnh trẻ M3, AI M5); job khác chịu RLS theo mức ở mỗi truy vấn |
| N7 | Lane | MEDIUM | tasks T183–T189 (một tệp ảnh chụp chung) | Nhiều lane sửa cùng tệp | ✅ Mỗi nhóm một tệp `screenshots/002-<nhóm>.spec.ts` + thư mục con |
| L10 | Security | LOW | data-model §3.1 (hiển thị tối thiểu mục thiết yếu) | RLS mở cả dòng; bỏ `details` chỉ ở service | ⏳ Chấp nhận (mức S2 vẫn hai lớp); đưa vào rà soát NB-04 (T172) |
| L11 | Ambiguity | LOW | plan "Ghi chú triển khai" (timeout quét 60 giây, đồng thời 1) | Giá trị chưa đo | ⏳ Chốt bằng benchmark T176 |
| L12 | Phạm vi | LOW | spec FR-029 "Con của tôi" ↔ UX founder "không xây cổng phụ huynh trong 002" | Có thể hiểu là cổng phụ huynh | ⏳ Spec ghi rõ là trang tối thiểu xác nhận liên kết, không thêm chức năng; nếu founder muốn bỏ hẳn → thu hẹp phạm vi, không chặn |

Không phát hiện: vi phạm Hiến chương v1.2.0 (I: rà soát an toàn do con người, không tự xóa; II: không lưu giá trị S2 bị từ chối,
vùng cách ly; VI: policy INSERT phiên mở có lý do, job vẫn qua RLS/hàm hẹp; X: không phát sinh chi phí trước benchmark + duyệt);
thay đổi contract 001 không tương thích ngược (bảng plan §"Thay đổi contract 001", 7/7 "Có"); placeholder hay FR trùng lặp.

### Metrics (lần 3)

| Chỉ số | Giá trị |
|---|---|
| Tổng yêu cầu | 128 (112 FR + 16 SC); mới: FR-009a, FR-017b, FR-018c, FR-051a, FR-081a, FR-083b, SC-016 |
| Tổng task | 189 (T001–T189; mới T175–T189); 8 [HUMAN], T166 đã đánh dấu [X] |
| Bao phủ có ≥ 1 task | **128/128 = 100%** (112/112 FR, 16/16 SC) |
| Test case spec được task tham chiếu | 33/33 (TC-01 → TC-33) |
| Trường có ràng buộc mới thiếu trích dẫn | 0 (`essential_safety*`, `consent_review_*`, `safety_basis_*`, `shared_recommendations.source_*`, `file_objects.scan_status/scan_attempts/quarantined`, `import_rows.rejected_fields`) |
| Vi phạm Hiến chương | 0 |
| Phát hiện mới trước sửa (CRITICAL / HIGH / MEDIUM / LOW) | 0 / 1 / 6 / 3 |
| **Còn mở sau sửa (CRITICAL / HIGH / MEDIUM / LOW)** | **0 / 0 / 0 / 7** (L5–L8, L10–L12) |

### Kết luận lần 3

- **Không còn Blocker/CRITICAL/HIGH chặn `/speckit-implement`.** 7 mục LOW đã chấp nhận, không chặn.
- Điều kiện plan §"Điều kiện trước `/speckit-implement`": FQ đã trả lời (D-33, D-34); 001 đã merge (`bb6e44f` trên `main`);
  analyze lần 3 sạch CRITICAL/HIGH. Việc còn phải làm trong implement, không chặn bắt đầu: T039 chạy lại toàn bộ test 001 trước
  khi mở lane; T176 benchmark ClamAV trước khi đề xuất chi phí hạ tầng; NB-03 xác nhận quy tắc pháp lý rút đồng ý trước G3.
