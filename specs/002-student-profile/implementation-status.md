# Trạng thái triển khai Feature 002

Tệp ngắn để tiếp tục công việc sau khi agent dừng hoặc môi trường khởi động lại. Chi tiết từng task ở `tasks.md`
([X] = xong, test đạt thật). Không ghi lại nội dung đã có trong spec/plan.

## Quy trình checkpoint và khôi phục (founder 2026-12-04)

- **Nhánh tích hợp:** `claude/clever-cray-ox09a3`. Môi trường phiên làm việc gán sẵn nhánh này, nên nó đóng vai
  `feature/002-student-profile`. Chỉ nhận code đã kiểm chứng (test đạt). Không bao giờ đẩy WIP vào `main`; `main` có
  ruleset (PR + 7 check CI).
- **Nhánh agent:** `agent/002-<phạm vi>`, chỉ chứa checkpoint/WIP.
- **Lưu checkpoint:** `infra/scripts/agent-checkpoint.sh agent/002-<phạm vi> "Txxx: xong…; còn…; test…"`.
  - Script chụp cây làm việc (tôn trọng `.gitignore`, chặn tệp giống secret).
  - Không đụng index hay nhánh hiện tại; không force push.
  - Chạy sau mỗi task, trước tác vụ dài; agent chính chạy tự động mỗi 10 phút khi có agent làm việc.
- **Khôi phục:**
  1. `git status`; `git fetch origin`.
  2. `git log origin/agent/002-<phạm vi> -3` (đọc thông điệp checkpoint).
  3. `git checkout origin/agent/002-<phạm vi> -- <tệp thuộc phạm vi>` rồi `git diff --stat`.
  4. Chạy lại test liên quan.
  5. Làm tiếp phần thiếu. Không làm lại từ đầu.
- **Song song:** mỗi agent một git worktree + nhánh `agent/002-*` riêng, danh sách thư mục riêng.
  - Migration, `packages/contracts`, `tenant-routes.ts`, `db/types.ts`, `table-registry.ts` chỉ một agent sửa tại một
    thời điểm (agent chính phân công).
  - Agent chính tích hợp (merge, không rebase/force), xử lý conflict, chạy test 001 + 002.
- **Tối ưu token:** tối đa 2 agent đồng thời; mỗi agent đọc tệp này + phần tasks/plan liên quan, không đọc lại cả repo.

## Tiến độ

| Đợt | Task | Trạng thái | Commit / checkpoint | Test thật |
|---|---|---|---|---|
| 1 — Setup + nền schema | T001–T007, T014–T016, T019–T026, T174 | Xong | `d9768e0` trên nhánh tích hợp | unit 60, integration 132, isolation 51, security 49; roundtrip OK |
| 2a — quyền theo trẻ + consent gate | T009–T013, T027–T029 | Xong | tích hợp cùng 2b (xem commit tích hợp) | xem dòng 2a+2b |
| 2b — tệp/ClamAV, thông báo, export, timeline | T017, T018, T030–T033 | Xong | checkpoint `agent/002-files-notifications` | — |
| 2a+2b tích hợp | | Xong | nhánh tích hợp | unit 143, integration 162, isolation 77 (parity 26), security 60, web 43; typecheck, lint, depcruise đạt |
| 2c-backend — nối còn treo, audit, route nền, schema chung, seed 140, T008 route, T175, hồi quy 001, test bổ sung founder 12-04 | T008, T034–T037, T039, T175 | Xong, đã tích hợp | merge `6f1755d` | xem dòng 2c tích hợp |
| 2c-web — UI chung + prototype màn hình (dữ liệu giả lập) + ảnh | T038 xong; prototype US1/US2/US7/US10 + ảnh T183–T189 **chưa đánh [X]** vì chưa nối API | Xong phần prototype, đã tích hợp | merge `6f1755d` | web unit 74, e2e stub 166 (theo agent), ảnh 27 màn hình × 2 cỡ |
| 2c tích hợp | | Xong | `6f1755d` | unit 153, integration 211, isolation 80, security 65, web 74; typecheck, lint, depcruise, format đạt |
| Benchmark ClamAV | T176 | Xong, đã tích hợp; `mem_limit 2560m` cho clamav trong `prod.yml` | merge `0835266` | số đo thật ở `validation/clamav-benchmark.md` (máy dev, chỉ mang tính tham khảo) |
| Lane A đợt 1 — US1 backend + nối web US1 với API thật + API phân công US2 | Xong: T040–T042, T044–T049, T052–T055, T058, T062, T064. Chưa: T043 (thiếu test gộp/xóa), T050 (job dọn nháp chưa lên lịch), T051 (chờ founder), T059–T061, T063, T065 (web), T066, T067 | Xong, đã tích hợp; migration mới 0021 (trigger FR-007) | merge `db550f8` | unit 172, integration 260, isolation 80, security 65, web 83; typecheck, lint, depcruise, format đạt |
| Lane A đợt 2 — US2 còn lại + lịch dọn nháp | T050, T059–T061, T063, T065–T067 | Xong, đã tích hợp; migration 0022 | merge `91b175e` | xem dòng tích hợp A2+B |
| Lane B — US3 đồng ý, xác minh, sổ yêu cầu dữ liệu, runbook | T068–T084 (trừ T085 [HUMAN], T185 ảnh) | Xong, đã tích hợp | merge `9d95cb6` | xem dòng tích hợp A2+B |
| Tích hợp A2+B + nối khởi động | `consentPlatformRoutes` trong app.ts, `registerConsentJobs` lúc khởi động, lịch nhắc hạn yêu cầu dữ liệu (migration 0023), menu "Yêu cầu dữ liệu" | Xong | commit sau `9d95cb6` | unit 172, integration 321, isolation 86, security 65, web 91; typecheck, lint, depcruise, format đạt |
| Lane C — US4 hồ sơ khám + mở có lý do + khuyến nghị chia sẻ, US5 hồ sơ phát triển, US8 dòng thời gian, D-35 rút đồng ý, ảnh trẻ | T086–T112, T138–T141, T177–T181 (chưa: ảnh T186/T187) | Xong, đã tích hợp; migration 0024, 0025 | merge `2187dd5` | xem dòng tích hợp C+D |
| Lane D — US7 nhập Excel | T121–T131, T134–T137, T188. Chưa: T132/T133 (hoàn tác chưa gỡ được hồ sơ trẻ mới tạo — cần hàm definer theo D-35) | Xong, đã tích hợp | merge `52771e0` | xem dòng tích hợp C+D |
| Tích hợp C+D | | Xong | `2187dd5` | unit 225, integration 416, isolation 96, security 65, web 101; typecheck, lint, depcruise, format đạt |
| Lane A2 — D-35 (gộp, xóa nhầm, hoàn tác nhập, dọn export hết hạn), US10 chuyển CN + D-36 | T043, T051, T132, T133, T146–T149 (chưa: T056, T057, T189) | Xong, đã tích hợp; migration 0026 (cửa sổ bảo trì theo transaction) | merge `a019baf` | xem dòng tích hợp A2+E |
| Lane E — US6 liên kết phụ huynh + Con của tôi, US9 nhật ký truy cập, US11 xuất dữ liệu | T113–T117, T119, T120, T142–T145, T150–T154, T156. Chưa: T118 (tên người phụ trách trong "Con của tôi" luôn rỗng — cần hàm definer), T155 (tải gói trọn bộ chưa kiểm lại quyền với đúng trẻ — `data_exports` thiếu cột trẻ) | Xong, đã tích hợp | merge `78c7963` | xem dòng tích hợp A2+E |
| Tích hợp A2+E | | Xong | `78c7963` | unit 229, integration 458, isolation 104, security 65, web 114; typecheck, lint, depcruise, format đạt. 1 lần chạy trước đó có 1 test chập chờn (`idempotency-undo` hủy sau kiểm tra, "unreadable"); chạy lại đạt — cần điều tra |
| Lane F — T118, T155, lọc chi nhánh khi xuất, sửa test chập chờn (gốc: `purge_after` theo đồng hồ app, so với `now()` của DB — sẽ hỏng mọi test nhập từ 2026-12-09), T056/T057 nháp offline | Xong | Xong, đã tích hợp; migration 0027–0029 | merge sau `7ff73c9` | unit 229, integration 470, isolation 112, security 65, web 122; typecheck, lint, depcruise, format đạt |
| Lane G — Phase cuối + ảnh | T157–T160, T162–T165, T182, T183–T187, T189. Chưa: T161 (TC-19: 2 bước phải làm qua API vì thiếu giao diện). **Bỏ đánh dấu T082, T097**: luồng tiếp nhận không hoàn tất được qua giao diện (không đặt được thẩm quyền đồng ý), chưa có giao diện thêm hồ sơ khám | Đã tích hợp | merge sau `3096eab` | unit 229, integration 470, isolation 112, security 82, web 131; axe 0 lỗi; TC-19 7/7 (2 bước qua API); SC-012 trung vị < 3 s |
| Lane H — sửa vấn đề Lane G phát hiện (a–i) | T082, T097, T161 (đánh dấu lại sau khi chạy được hết qua giao diện). Menu "Học sinh"/"Yêu cầu dữ liệu" là mục lõi (spec dòng 749: 002 không thêm khóa module); thẩm quyền đồng ý + "Sửa quan hệ" có `version`; form "Thêm hồ sơ khám"; thông báo cần đồng ý; nhãn tiếng Việt thay mã; 409 khi thiếu tệp gốc nhập; bộ lọc 360 px; biến build e2e CI | Xong, đã tích hợp; không có migration | merge `147122d` | unit 229, integration 476, isolation 112, security 82, web 144; typecheck, lint, depcruise, format đạt. Lane H chạy trên cùng mã: stub e2e 174 đạt/2 bỏ qua; TC-19 7/7 hoàn toàn qua giao diện (360 px); axe 0 lỗi |
| Lane J — mã chi nhánh (D-36/FR-078a), kiểm quyền xuất 4 bước (FR-065a), trẻ đã nghỉ (FR-007a) | T191–T194; migration 0032–0034 | Xong, đã tích hợp | merge `7b2d279` | unit 237, integration 495, isolation 112, security 82, web 146; typecheck, lint, depcruise, format đạt; lane chạy thêm stub e2e 178 đạt/2 bỏ qua, full-stack 001 16 đạt, full-002 đạt (desktop chạy lại riêng do phụ thuộc thứ tự spec), roundtrip migration đạt. Còn mở: job gói hồ sơ của người mất hết vai trò kẹt `queued` tới khi hết hạn (không tạo tệp) |
| Lane I — gộp có xem trước (FR-075), màn hình gộp, tab Người giám hộ đầy đủ (FR-007) | T195–T197; migration 0030 | Xong, đã tích hợp | merge `d53a5f6` + sửa `closeAccess` | static đạt; unit 241, integration 508, isolation 115, security 84, web 163; full-002 trên stack thật 23 đạt / 7 bỏ qua (full-flow desktop chỉ chạy mobile theo thiết kế). E2E phát hiện lỗi thật: nút "Đóng nội dung" gọi sai đường dẫn `DELETE /students/{id}/sensitive-access/current` (404) thay vì `DELETE /sensitive-access/current` theo contract — đã sửa client + unit test hồi quy. Ghi chú: lịch sử quan hệ chỉ có từ khi audit ghi `relationshipId` |
| Lane K — audit thao tác thủ công (FR-064, FR-006), hoàn tác nhập 48 giờ theo giờ DB, rà nguồn thời gian 10 luồng (FR-086a), nháp offline gắn tài khoản (FR-073) | T198–T201; migration 0035 | Xong, đã tích hợp | merge `807362f` + `f5ed1ce` + sửa pool | static đạt; unit 241, integration 520 (exit 0), isolation 115, security 92, web 173; full-002 trên stack thật 23 đạt / 7 bỏ qua. Nâng cấp migration từ `83f6104` lên HEAD (29→35) trên dữ liệu giả lập: 141 trẻ giữ nguyên, 12/12 chi nhánh có mã. Sửa khi tích hợp: (1) hàm `ops_manual_record` sinh id audit bằng `gen_random_uuid()` (v4) — test quét rò rỉ phát hiện, không phải chập chờn; nay id v7 do ứng dụng cấp và hàm từ chối id không phải v7; (2) test lịch sử giám hộ dùng ngày cố định nên hỏng khi qua ngày — đổi sang ngày tương đối; (3) pool PostgreSQL không có listener `error`: khi máy chủ ngắt kết nối nhàn rỗi (DROP DATABASE … FORCE, khởi động lại DB) tiến trình chết vì lỗi không xử lý (57P01) — thêm `newPool` cho API, worker, migrator. Câu hỏi mở: "hôm nay" tính theo ngày UTC (00:00–07:00 giờ VN tính là hôm trước); web luôn hiển thị Asia/Ho_Chi_Minh thay vì múi giờ tổ chức; nháp IndexedDB không mã hóa, máy offline mãi không xóa từ xa được; xóa dữ liệu vẫn không cho phép trước G3 (chỉ có công cụ có audit) |

**Còn mở sau Lane H:** T085, T167–T169, T171–T173 [HUMAN]; T170 (sau T168/T169). Chưa có job CI chạy `playwright.full-002.config.ts` (cần founder duyệt chi phí). Trẻ tạo mà bỏ qua bước người giám hộ chưa có form thêm người giám hộ sau (API `POST /students/:id/guardians` đã có).

## Việc nối còn treo (làm ở đợt 2c)

- Đã xong ở đợt 2c (commit 70f34f1 → f6a671a, chi tiết trong `plan.md` "Ghi chú triển khai"; bằng chứng ở `acceptance-report.md`):
  - đăng ký provider và directory thật;
  - `registerFileJobs`/`registerBundleJobs` ở API và worker;
  - 3 mã `ErrorCode` mới;
  - checkpoint M3 cho `student_photo`;
  - `audited` trong `onError`;
  - re-export timeline, `queryTimeline` chuyển sang `getStudentLevels`.
- Còn treo:
  - Backoff cho lần quét lại (JobQueue chưa hỗ trợ `startAfter`).
  - HEIC chưa thử với ảnh thật (môi trường không có bộ mã hóa HEIC); thử trước pilot.
  - Sau T176: tự phục hồi + cảnh báo khi clamd chết mà container vẫn chạy; cảnh báo khi số lần quét `failed` tăng; production phải tới được database.clamav.net (cảnh báo khi DB cũ > 7 ngày); đo SC-012 khi có route danh sách.
  - Nhập Excel: lịch dọn `imports.purge` mọi tổ chức (hiện xếp khi mở danh sách lô); chưa có cột `cancel_requested` (dùng `failure_code`); mỗi dòng một mục hồ sơ (UNIQUE `import_row_id`).
  - Rà soát các so sánh khác giữa đồng hồ app và `now()` của DB trước G3.
  - Web: gỡ 4 phương thức nhập cũ trong `lib/students/*` (không còn dùng).
  - Audit `ops.manual_erasure`, `ops.manual_split` (runbook R3, R6) — cần trước G3.
  - Dọn dẹp tệp export hết hạn; zip bomb trong `imports.inspect`; đường xóa dữ liệu trong các bảng append-only (FR-064). Xem `plan.md`.
- Subagent bị bộ lọc quyền chặn chạy script checkpoint; agent chính chạy checkpoint thay.

## Ghi chú

- 2026-12-05: thư viện ảnh 002 đã đăng cho founder xem (artifact riêng tư). CI trên GitHub chỉ chạy cho PR/`main`;
  nhánh tích hợp được kiểm chứng bằng bộ test cục bộ (dòng "2c tích hợp").
- Lane A là agent duy nhất được sửa `packages/contracts`, `tenant-routes.ts` và migration trong đợt này.

## Sự cố đã ghi nhận

- 2026-12-03: hai agent đợt 2 dừng vì giới hạn sử dụng; container khởi động lại làm mất thay đổi chưa commit.
  Biện pháp: cơ chế checkpoint ở trên.

## Phân loại task cần người thật (founder 2026-12-08, mục IV)

Không task nào dưới đây chặn phát triển bằng dữ liệu giả lập hay Feature 003. Agent không đánh dấu [X] khi chưa thực hiện thật.

| Task | Nội dung | Phân loại | Ghi chú |
|---|---|---|---|
| T173 | Demo cho founder bằng dữ liệu giả lập | **Trước merge** | Có thể gộp vào buổi duyệt PR 002 (hướng dẫn demo + trang ảnh) |
| T085 | Diễn tập 6 runbook bằng dữ liệu giả lập | **Trước pilot** | Cần người chịu trách nhiệm vận hành thật |
| T167 | Mẫu bảng tính đã xóa dữ liệu từ 7 chi nhánh | **Trước pilot** | Chạy song song với 003; bổ sung fixture nhập |
| T168 | Buổi prototype vòng 1 | **Trước pilot** | Chạy song song với 003 |
| T169 | Buổi kiểm thử vòng 2 (SC-001/002/006/008) | **Trước pilot** | Chạy song song với 003 |
| T170 | Tổng hợp phản hồi thành backlog | **Trước pilot** | Sau T168/T169 |
| T171 | Chuyên gia pháp lý xác nhận đồng ý, giám hộ, DSR, rút đồng ý | **Trước dữ liệu thật (G3)** | Gồm quy tắc rút đồng ý/căn cứ xử lý (D-39) |
| T172 | Rà soát bảo mật độc lập (gồm `heic-decode` LGPL-3.0, ClamAV) | **Trước dữ liệu thật** | |
