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
| 2c-backend — nối còn treo, audit, route nền, schema chung, seed 140, T008 route, T175, hồi quy 001 | T008, T034–T037, T039, T175 | Đang làm | worktree `/home/user/wt/foundation`, nhánh `agent/002-foundation-wiring` | — |
| 2c-web — UI chung + prototype màn hình (dữ liệu giả lập) + ảnh | T038, phần web US1/US2, T183–T189 | Đang làm | worktree `/home/user/wt/web`, nhánh `agent/002-web-components` | — |
| Benchmark ClamAV | T176 | Sau 2c-backend | — | — |
| Lane A/B rồi C/D/E | US1 → US11 | Chờ Phase 2 | — | — |

## Việc nối còn treo (làm ở đợt 2c)

- Đăng ký lúc khởi động: `registerStudentAccessProvider(db)`, `ConsentSubjectDirectory` thật (chưa nối → gate từ chối mọi thứ, fail-closed).
- `main.worker.ts`: `registerFileJobs` (ClamdScanner, `CLAMD_*`) và `registerBundleJobs` (chưa nối → tệp ở `pending`).
- `ErrorCode` trong `packages/contracts`: thêm `consent_required`, `real_data_locked`, `file_not_ready` (T036).
- `student_photo` đăng ký `openConsentCheckpoint` M3 (T175 kiểm tra).
- `tenant-routes` `onError`: bỏ qua lỗi có cờ `audited` để không ghi `access.denied` hai lần (T035).
- `students/index.ts` re-export timeline; `queryTimeline` chuyển sang `getStudentLevels`.
- Backoff cho lần quét lại (JobQueue chưa hỗ trợ `startAfter`).
- HEIC chưa thử với ảnh thật (không có bộ mã hóa HEIC trong môi trường); thử trước pilot.
- Subagent bị bộ lọc quyền chặn chạy script checkpoint; agent chính chạy checkpoint thay.

## Sự cố đã ghi nhận

- 2026-12-03: hai agent đợt 2 dừng vì giới hạn sử dụng; container khởi động lại làm mất thay đổi chưa commit.
  Biện pháp: cơ chế checkpoint ở trên.
