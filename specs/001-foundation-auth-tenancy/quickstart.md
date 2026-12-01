# Quickstart — kiểm chứng feature 001

**Ngày:** 2026-12-01
Hướng dẫn chạy và kiểm chứng feature 001 **sau khi đã triển khai**. Tài liệu này không chứa code triển
khai. Chi tiết xem [data-model.md](./data-model.md), [contracts/](./contracts/) và [spec.md](./spec.md)
(TC-01 → TC-41).

> Chỉ dùng **dữ liệu giả lập**. Không nhập dữ liệu thật ở bất kỳ môi trường nào trước cổng FR-116.

## 1. Yêu cầu môi trường

- Node.js 22 LTS, pnpm, Docker + Docker Compose.
- Chromium/Playwright 1.63.0 (có sẵn trong môi trường cloud của dự án).

## 2. Khởi động local

```bash
cp .env.example .env
```

```bash
docker compose -f infra/compose/dev.yml up -d
```

Lệnh trên chạy các dịch vụ: postgres, minio, mailpit.

```bash
pnpm install
```

```bash
pnpm db:migrate
```

```bash
pnpm db:seed:synthetic
```

```bash
pnpm dev
```

- Web: `http://localhost:3000`.
- Email kiểm thử (Mailpit): `http://localhost:8025`.
- Tài khoản giả lập được in ra sau bước seed (2 tổ chức có cờ `is_synthetic`, đủ vai trò, mỗi tổ chức 2–3 chi nhánh).

## 3. Chạy kiểm thử

```bash
pnpm test:unit
```

```bash
pnpm test:integration
```

```bash
pnpm test:isolation
```

```bash
pnpm test:e2e -- --trace off
```

```bash
pnpm db:migrate:roundtrip
```

| Lệnh | Bao phủ |
|---|---|
| `test:unit` | Policy phân quyền, quy tắc mật khẩu, thời hạn phiên (TC-11, TC-38, TC-41) |
| `test:integration` | API + PostgreSQL thật qua Testcontainers, RLS bật (TC-07 → TC-10, TC-14, TC-16, TC-29 → TC-36, TC-40) |
| `test:isolation` | Ma trận truy cập chéo tổ chức/chi nhánh sinh từ registry route (TC-04, TC-05, TC-17, TC-18, TC-20, TC-23, TC-30) |
| `test:e2e` | Playwright 360 px và 1280 px, kiểm tra accessibility bằng axe (TC-01, TC-02, TC-15, TC-19, TC-21, TC-22, TC-27, TC-35, TC-37) |
| `db:migrate:roundtrip` | Migration up → down → up (TC-26) |

Kết quả được báo cáo đúng như thực tế. Test nào chưa chạy hoặc thất bại phải ghi rõ trong báo cáo hoàn thành.

## 4. Kịch bản kiểm chứng thủ công (demo cho founder — DoD #10)

| # | Kịch bản | Kết quả mong đợi |
|---|---|---|
| 1 | QT SaaS đăng nhập (bắt buộc MFA) → tạo "Trung tâm Demo" → mời Chủ TT | Lời mời trong Mailpit; danh sách tổ chức chỉ có số liệu quản trị |
| 2 | Chủ TT kích hoạt → thiết lập MFA → tạo 2 chi nhánh → mời QL CN1 | Menu "Tổng quan…Cài đặt"; nhật ký có đủ sự kiện |
| 3 | QL CN1 (bắt buộc MFA) tạo tài khoản tên đăng nhập cho một giáo viên và một phụ huynh không có email | Phiếu kích hoạt hiển thị một lần; đăng nhập bằng mã → bắt buộc đặt mật khẩu |
| 4 | Giáo viên đăng nhập trên khung hình điện thoại | Menu 5 mục giáo viên; không có thanh cuộn ngang |
| 5 | QL CN1 thử xem nhân sự CN2 bằng cách sửa ID trong request | 404 + sự kiện bị từ chối trong nhật ký |
| 6 | Chủ TT vô hiệu hóa giáo viên đang đăng nhập | Phiên giáo viên mất quyền ở thao tác kế tiếp (≤ 1 phút) |
| 7 | Tua đồng hồ (môi trường test): giáo viên 7 ngày, phụ huynh 14 ngày, Chủ TT 12 giờ không hoạt động | Phải đăng nhập lại đúng ngưỡng |
| 8 | Chủ TT xuất dữ liệu quản trị dạng XLSX | Yêu cầu xác thực lại; tệp có tiếng Việt đúng; chỉ dữ liệu tổ chức mình; có audit |
| 9 | Chạy diễn tập backup → restore vào DB trống | Đăng nhập lại được; dữ liệu đầy đủ |
| 10 | Triển khai image mới rồi rollback về image trước | Ứng dụng chạy bình thường |

## 5. Kiểm tra sau khi chạy test

- Quét log và nhật ký: không có mật khẩu, mã, token, cookie (TC-12, TC-39).
- Báo cáo kiểm tra quy tắc ranh giới module (dependency-cruiser) không có vi phạm.
