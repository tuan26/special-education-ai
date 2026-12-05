# Báo cáo nghiệm thu — Feature 002 (Hồ sơ trẻ)

Tài liệu ghi kết quả chạy thật. Chỉ có dữ liệu giả lập; không gọi dịch vụ ngoài.

## Hồi quy 001

- **Task:** T039 (Phase 2, đợt 2c).
- **Ngày chạy:** 2026-12-05.
- **Nhánh / commit:** `agent/002-foundation-wiring` @ `f6a671a`. Riêng báo cáo này nằm ở commit kế tiếp.
- **Môi trường:** PostgreSQL 16 qua testcontainers; hàng đợi job trong bộ nhớ cho test API; E2E đầy đủ chạy `main.http.ts` và `main.worker.ts` thật.

### Kết quả từng bộ kiểm

| Bộ kiểm | Lệnh | Kết quả |
| --- | --- | --- |
| Kiểm kiểu | `pnpm typecheck` (api + web) | Đạt |
| Lint | `pnpm lint` | Đạt, 0 lỗi |
| Ranh giới module | `pnpm depcruise` | Không có vi phạm (177 module, 736 phụ thuộc) |
| Định dạng mã | `pnpm format:check` | Đạt |
| API unit | `vitest --project unit` | 153/153 test, 15 tệp |
| API integration | `vitest --project integration` | 211/211 test, 35 tệp |
| Cách ly tenant | `vitest --project isolation` | 80/80 test, 9 tệp |
| Bảo mật | `vitest --project security` | 65/65 test, 13 tệp |
| Web unit | `pnpm --filter @sea/web test:unit` | 43/43 test, 6 tệp |
| E2E giả lập | `pnpm --filter @sea/web test:e2e -- --trace off` | 142/142 test |
| E2E đầy đủ (US1, US2, US4 của 001) | `test:e2e:full -- --trace off` | 16/16 test |

### Kết luận

- Toàn bộ test của 001 vẫn đạt khi có các thay đổi contract chung của 002 (thay đổi #1–#4, khai báo `resource` cho route 002, 3 mã lỗi mới thêm vào cuối `ErrorCode`). Không phát hiện breaking change.
- Các job của 001 giữ hành vi đã nghiệm thu: `runJob` vẫn kiểm phong bì đã ký, tổ chức, người thực hiện và vai trò.
- Mỗi thay đổi contract chung có test hồi quy riêng:
  - `contracts-002.test.ts`: thứ tự `ErrorCode` của 001 giữ nguyên.
  - `route-matrix.test.ts`, `forged-context.test.ts`: route và ngữ cảnh.
  - `migrations-upgrade.test.ts`: nâng cấp từ 001 (bb6e44f) và từ checkpoint d9768e0 lên HEAD, kèm roundtrip.

### Còn mở (không chặn hồi quy 001)

- `apps/web` chưa có thông điệp tiếng Việt cho 3 mã lỗi mới `consent_required`, `real_data_locked`, `file_not_ready`; hiện hiển thị thông điệp chung. Việc này thuộc agent web.
- Ba khoảng trống ghi trong `plan.md` (đợt 2c), cần task hoặc quyết định:
  - dọn dẹp tệp export đã hết hạn;
  - chống zip bomb trong `imports.inspect`;
  - đường xóa dữ liệu cá nhân trong các bảng append-only (FR-064).
