# Runbook — Sao lưu và khôi phục (FR-033, R-18, SC-008: RPO ≤ 15 phút, RTO ≤ 4 giờ)

## Cơ chế
- **Production:** pgBackRest. Full hằng tuần, differential hằng ngày, WAL lưu liên tục (`archive_timeout = 60s`).
  Kho sao lưu mã hóa AES-256, đặt ở vùng hoặc nhà cung cấp khác. Giữ 5 bản full, khoảng 35 ngày.
  Cấu hình: `infra/pgbackrest/`, `infra/docker/postgres.Dockerfile`, `infra/compose/prod.yml`.
- **Tệp tải lên và tệp xuất:** volume `files` được đồng bộ sang vùng sao lưu (công cụ chọn khi chốt nhà cung cấp hạ tầng).
- Nhật ký kiểm toán nằm trong DB nên có trong bản sao lưu (FR-028a(d)).

## Diễn tập hằng tháng (TC-13)
```bash
infra/scripts/restore-drill.sh
```
Script chạy hoàn toàn trong container với dữ liệu giả lập: ghi dữ liệu → sao lưu nền → ghi thêm (chỉ có trong WAL)
→ xóa dữ liệu → khôi phục vào ổ trống → phát lại WAL → đối chiếu số dòng → in RTO.

**Kết quả gần nhất (2026-12-02, máy phát triển, dữ liệu nhỏ):** ĐẠT, không mất dòng nào, RTO 2 giây.
**RTO 2 giây chỉ là kết quả kiểm thử local với dữ liệu rất nhỏ, KHÔNG phải SLA production.** Mục tiêu chính thức vẫn
là RTO ≤ 4 giờ, RPO ≤ 15 phút (SC-008). Mục tiêu này chỉ được coi là kiểm chứng sau khi diễn tập trên staging
(CHK060, CHK069 vẫn CHƯA kiểm chứng).
**Giới hạn:** bản diễn tập local dùng `pg_basebackup` + lưu trữ WAL gốc của PostgreSQL, vì môi trường phát triển không
cài được pgBackRest. Diễn tập với pgBackRest, kho mã hóa và kho ở nơi khác **phải chạy lại trên hạ tầng staging**
trước khi dùng dữ liệu thật (điều kiện G3).

## Khôi phục khi có sự cố (production)
1. Báo founder trong vòng 1 giờ (`incident.md`). Dừng `api` và `worker` để không ghi thêm.
2. Xác định thời điểm cần khôi phục: mới nhất, hoặc trước thời điểm lỗi (PITR).
3. Dừng postgres, chuyển thư mục dữ liệu cũ sang chỗ khác (không xóa ngay).
4. `pgbackrest --stanza=sea restore` (thêm `--type=time --target="YYYY-MM-DD HH:MM:SS+07"` nếu cần PITR).
5. Khởi động postgres, đợi hết chế độ recovery, rồi kiểm tra số liệu chính và chạy job `audit.verify_chain`.
6. Khởi động `api` và `worker`. Ghi lại thời gian từ bước 1 đến bước 6 (RTO) và lượng dữ liệu mất (RPO).
