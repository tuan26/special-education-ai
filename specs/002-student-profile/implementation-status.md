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
| 2a — quyền theo trẻ + consent gate | T009–T013, T027–T029 | Đang làm (làm lại sau khi container khởi động lại) | `agent/002-permissions-consent` | — |
| 2b — tệp/ClamAV, thông báo, export, timeline | T017, T018, T030–T033 | Đang làm (làm lại) | `agent/002-files-notifications` | — |
| 2c — audit, route nền, schema chung, seed 140, UI chung, T008 phần route, T175, hồi quy 001, benchmark | T008, T034–T039, T175, T176 | Chờ 2a + 2b | — | — |
| Lane A/B rồi C/D/E | US1 → US11 | Chờ Phase 2 | — | — |

## Sự cố đã ghi nhận

- 2026-12-03: hai agent đợt 2 dừng vì giới hạn sử dụng; container khởi động lại làm mất thay đổi chưa commit.
  Biện pháp: cơ chế checkpoint ở trên.
