# Runbook — Triển khai và quay lui (TC-26)

> Chỉ triển khai production khi founder phê duyệt. Agent không tự triển khai.

## Trước khi triển khai
- CI xanh trên PR, gồm lint, kiểm tra kiểu, ranh giới module, gitleaks, audit, toàn bộ test API, migration up → down → up,
  E2E và quét image.
- Đọc danh sách migration mới (danh mục hiện tại: 10 migration 0001–0010, `specs/001-foundation-auth-tenancy/data-model.md` §5). Migration phải **tương thích ngược** với phiên bản API đang chạy: chỉ thêm, chưa xóa.
  Việc xóa cột/bảng để sang lần phát hành sau.
- Sao lưu full thủ công: `pgbackrest --stanza=sea backup --type=full`.

## Triển khai
1. `docker compose -f infra/compose/prod.yml build`
2. Chạy migration một lần bằng tài khoản `app_migrator`: `docker compose run --rm api pnpm db:migrate`
3. `docker compose -f infra/compose/prod.yml up -d api worker web`
4. Kiểm tra `GET /api/v1/health/ready`, đăng nhập thử bằng tài khoản giả lập dành cho kiểm tra, xem log lỗi 15 phút.

## Quay lui
- **Lỗi ứng dụng, migration tương thích:** dựng lại image của tag trước, rồi `up -d`. Không đụng DB.
- **Migration gây lỗi:** `pnpm db:migrate:down` từng bước (đã kiểm chứng trong CI). Nếu dữ liệu đã hỏng, khôi phục theo
  `backup-restore.md` (PITR về trước thời điểm triển khai).
- Ghi vào nhật ký vận hành: phiên bản, thời điểm, lý do quay lui.
