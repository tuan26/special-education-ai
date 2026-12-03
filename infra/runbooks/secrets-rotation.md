# Runbook — Xoay vòng bí mật (FR-035b)

Bí mật chỉ nằm trong `/opt/sea/.env.production` trên máy chủ (quyền 600), không bao giờ trong repo, image hay log.

| Bí mật | Cách xoay vòng | Ảnh hưởng |
|---|---|---|
| `MFA_ENC_KEY_V1` (mã hóa khóa TOTP) | Đặt `MFA_ENC_KEY_V2` và `MFA_ENC_KEY_CURRENT=2` (giữ khóa 1 để đọc), triển khai. Chạy `pnpm --filter @sea/api ops:reencrypt-mfa --check` để xem số bản ghi theo phiên bản khóa, rồi chạy `ops:reencrypt-mfa` (ghi audit `ops.mfa_keys_reencrypted`). Chạy lại `--check`; chỉ gỡ khóa 1 khi còn 0 bản ghi dùng khóa 1. Đã diễn tập bằng khóa giả lập: `tests/security/key-rotation.test.ts` (dữ liệu cũ, dữ liệu mới, giai đoạn chuyển tiếp, quay lui, không lộ khóa trong log). Tương tự cho `JOB_SIGNING_KEY_V2` và `JOB_SIGNING_KEY_CURRENT` | Không; người dùng không phải thiết lập lại |
| `JOB_SIGNING_KEY_V1` (ký job) | Thêm `V2`, đặt current = v2, giữ v1 cho tới khi hàng đợi hết job cũ (job ký bằng khóa đã gỡ sẽ bị từ chối an toàn) | Job đang chờ có thể phải tạo lại |
| `FILE_SIGNING_KEY_V1` (liên kết tải 5 phút) | Thay giá trị và khởi động lại | Liên kết đang mở hết hiệu lực (tối đa 5 phút) |
| Mật khẩu role DB (`app_user`, `app_job`, `app_platform`, `app_migrator`) | `ALTER ROLE … PASSWORD …` bằng quản trị DB, cập nhật `.env.production`, khởi động lại api/worker | Gián đoạn vài giây |
| Mật khẩu SMTP, khóa kho sao lưu | Theo nhà cung cấp; cập nhật env/cấu hình pgBackRest | Không |

Sau mỗi lần xoay vòng: ghi nhật ký vận hành (ai, khi nào, khóa nào; **không** ghi giá trị) và chạy kiểm tra
`GET /api/v1/health/ready` cùng một lượt đăng nhập thử.
