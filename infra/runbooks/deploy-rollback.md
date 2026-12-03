# Runbook — Triển khai và quay lui (TC-26)

> Chỉ triển khai production khi founder phê duyệt. Agent không tự triển khai.

## Trước khi triển khai
- CI xanh trên PR, gồm lint, kiểm tra kiểu, ranh giới module, gitleaks, audit, toàn bộ test API, migration up → down → up,
  E2E và quét image.
- Đọc danh sách migration mới (danh mục hiện tại: 13 migration 0001–0013, `specs/001-foundation-auth-tenancy/data-model.md` §5). Migration phải **tương thích ngược** với phiên bản API đang chạy: chỉ thêm, chưa xóa.
  Việc xóa cột/bảng để sang lần phát hành sau.
- Sao lưu full thủ công: `pgbackrest --stanza=sea backup --type=full`.

## Triển khai
1. `docker compose -f infra/compose/prod.yml build`
2. Chạy migration một lần bằng tài khoản `app_migrator`: `docker compose run --rm api pnpm db:migrate`
3. `docker compose -f infra/compose/prod.yml up -d api worker web`
4. Kiểm tra `GET /api/v1/health/ready`, đăng nhập thử bằng tài khoản giả lập dành cho kiểm tra, xem log lỗi 15 phút.

## Quay lui
- **Lỗi ứng dụng, migration tương thích:** dựng lại image của tag trước, rồi `up -d`. Không đụng DB.
- **Migration gây lỗi — chính sách quay lui DB:**
  1. **Trước mỗi lần migrate production:** chạy sao lưu đầy đủ (hoặc xác nhận bản sao lưu + WAL mới nhất) và ghi lại
     thời điểm để PITR.
  2. **Mặc định KHÔNG chạy `db:migrate:down` trên production.** Lệnh down đã kiểm chứng trong CI (up → down → up) chỉ
     để bảo đảm có đường lui khi cần. Nhiều migration down làm mất dữ liệu (xóa cột, bảng, ràng buộc), nên phải đánh
     giá rủi ro mất dữ liệu cho từng bước trước khi dùng.
  3. **Ưu tiên sửa tiến (forward fix):** viết migration mới sửa lỗi, chạy qua CI rồi triển khai.
  4. **Tương thích schema/ứng dụng:** migration phải tương thích ngược ít nhất một phiên bản ứng dụng (thêm trước, xóa
     sau), để có thể quay ứng dụng về tag trước mà không đụng DB.
  5. **Dữ liệu đã hỏng:** khôi phục theo `backup-restore.md` (PITR về trước thời điểm triển khai), sau đó áp lại các
     giao dịch hợp lệ nếu có.
  6. Chỉ chạy migration down trên production khi đã đánh giá là không mất dữ liệu, có bản sao lưu vừa tạo, và người phụ
     trách vận hành phê duyệt.
- Ghi vào nhật ký vận hành: phiên bản, thời điểm, lý do quay lui.
