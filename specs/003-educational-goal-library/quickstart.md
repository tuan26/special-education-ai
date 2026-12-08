# Quickstart — kiểm chứng Feature 003 (dữ liệu giả lập)

Chỉ là hướng dẫn chạy và kiểm chứng; chi tiết ở [data-model.md](./data-model.md) và [contracts/](./contracts/).

## 1. Chuẩn bị

1. Stack 001/002 chạy được (`pnpm install`, Docker, `pnpm db:bootstrap` — bật `pg_trgm`, `pnpm db:migrate`).
2. `pnpm db:seed:synthetic` (tổ chức giả lập 7 chi nhánh) và `pnpm db:seed:library-sample` (15 mục mẫu **Draft**, cờ mẫu).
3. Gán vai trò: một chuyên gia "Biên soạn thư viện", một chuyên gia khác "Kiểm định thư viện", Chủ TT là quản lý thư viện;
   một tài khoản nền tảng có vai trò thư viện hệ thống.

## 2. Kịch bản kiểm chứng

| # | Kịch bản | Kết quả mong đợi |
|---|---|---|
| Q1 | Giáo viên tìm "yeu cau" trước khi công bố gì | Không thấy mục mẫu (Draft) |
| Q2 | Biên soạn gửi S01 thiếu nguồn | `422 validation_failed` liệt kê trường |
| Q3 | Biên soạn tự duyệt S01 | Không có nút; API `403 self_review_forbidden` |
| Q4 | Kiểm định viên duyệt S01, quản lý công bố | Giáo viên tìm thấy S01 (không dấu), trang hoạt động hiện an toàn trước các bước |
| Q5 | S13 (xin nghỉ bằng thẻ, cờ hành vi) công bố khi chưa có kiểm định viên hành vi | `409 specialist_review_missing` |
| Q6 | Sửa S01 đã công bố → v2 → công bố | v1 Deprecated (`superseded`); `getVersion(S01, 1)` vẫn trả nội dung cũ; có sự kiện phiên bản |
| Q7 | Cạnh kỹ năng nền tạo chu trình | `422 cycle_detected` |
| Q8 | Tổ chức B gọi mục riêng của tổ chức A bằng id | 404; isolation test đạt |
| Q9 | `LibraryQuery.findGoals(purpose: "ai")` khi có mục D | Không có mục D; chỉ Published |
| Q10 | Nhập tệp thư viện riêng có 3 dòng lỗi | Xem trước 3 lỗi; dòng hợp lệ vào Draft |
| Q11 | Tài liệu nội bộ chưa quét xong | `409 file_not_clean` |
| Q12 | 360 px + axe cho tìm kiếm, mục tiêu, hoạt động, biên soạn, kiểm định, lịch sử | 0 lỗi axe |

## 3. Lệnh kiểm chứng

```bash
pnpm typecheck && pnpm lint && pnpm depcruise && pnpm format:check
```

```bash
pnpm test:unit && pnpm test:integration && pnpm test:isolation && pnpm test:security
```

```bash
pnpm --filter @sea/web exec playwright test --config playwright.full-003.config.ts --trace off
```

Ghi kết quả thật vào `acceptance-report.md` của 003 khi triển khai.
