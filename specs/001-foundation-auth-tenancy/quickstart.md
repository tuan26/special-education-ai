# Quickstart — kiểm chứng feature 001

**Ngày:** 2026-12-01
Hướng dẫn chạy và kiểm chứng feature 001 **sau khi đã triển khai**. Tài liệu này không chứa code triển
khai. Chi tiết xem [data-model.md](./data-model.md), [contracts/](./contracts/) và [spec.md](./spec.md)
(TC-01 → TC-59).

> Chỉ dùng **dữ liệu giả lập**. Không nhập dữ liệu thật ở bất kỳ môi trường nào trước cổng FR-116.

## 1. Yêu cầu môi trường

- Node.js 22 LTS, pnpm, Docker + Docker Compose.
- Chromium/Playwright 1.63.0 (có sẵn trong môi trường cloud của dự án).

## 2. Khởi động local

```bash
cp .env.example .env
```

Điền giá trị **giả lập** cho mọi biến trong `.env` (mật khẩu role DB ≥ 12 ký tự; các khóa `*_KEY_V1` ≥ 32 ký tự;
`APP_ORIGIN=http://localhost:3000`; `TRUST_PROXY=loopback`; `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025`).
Không dùng giá trị của môi trường thật.

```bash
docker compose --env-file .env -f infra/compose/dev.yml up -d
```

Lệnh trên chạy các dịch vụ: postgres, minio (dành cho adapter S3 sau này), mailpit.

```bash
pnpm install
```

```bash
set -a; . ./.env; set +a
```

```bash
pnpm db:bootstrap
```

Lệnh trên tạo các role DB (chạy một lần, dùng tài khoản quản trị Postgres chỉ cho bước này).

```bash
pnpm db:migrate
```

```bash
pnpm db:seed:synthetic
```

Lệnh seed in ra bảng tài khoản demo (mật khẩu chung, khóa MFA để nhập vào ứng dụng xác thực).

```bash
pnpm --filter @sea/api dev
```

```bash
pnpm --filter @sea/api dev:worker
```

```bash
pnpm --filter @sea/web dev
```

- Web: `http://localhost:3000`.
- Email kiểm thử (Mailpit): `http://localhost:8025`.
- Thêm Quản trị viên hệ thống thật cho môi trường (không có tài khoản mặc định):
  `pnpm --filter @sea/api platform:add-admin -- --email <email> --name "<tên>"` → in liên kết đặt mật khẩu một lần.

## 3. Chạy kiểm thử

```bash
pnpm lint
```

```bash
pnpm typecheck
```

```bash
pnpm depcruise
```

```bash
pnpm --filter @sea/api exec vitest run
```

```bash
pnpm --filter @sea/web test:unit
```

```bash
pnpm --filter @sea/web build
```

```bash
pnpm --filter @sea/web test:e2e -- --trace off
```

```bash
pnpm --filter @sea/web test:e2e:full -- --trace off
```

```bash
pnpm --filter @sea/web test:perf
```

```bash
infra/scripts/restore-drill.sh
```

| Lệnh | Bao phủ |
|---|---|
| `vitest run` (API) | 4 nhóm: `unit` (ma trận quyền sinh từ contract, mật khẩu, phiên, TOTP, chính sách gán vai trò), `integration` (API + PostgreSQL thật qua Testcontainers), `isolation` (danh mục DB, RLS fail-closed, ma trận route sinh tự động, giả mạo ngữ cảnh, kênh, QT SaaS), `security` (CSRF, header, tenant guard, quét rò rỉ). Cần Docker |
| `test:unit` (web) | Client API (làm mới token dùng chung, không dùng storage), định tuyến phiên, menu, định dạng |
| `test:e2e` | **E2E giả lập API** (`page.route`): giao diện 360 px và 1280 px, axe WCAG 2.2 AA, không cuộn ngang |
| `test:e2e:full` | **E2E toàn hệ thống**: web + API + worker + PostgreSQL + Mailpit thật (cần Docker; API chạy cổng 3001) |
| `test:perf` | Trang đăng nhập và trang chủ vai trò < 3 giây trên khung Android tầm trung, 4G, CPU chậm 4× |
| `restore-drill.sh` | Sao lưu nền + WAL → xóa dữ liệu → khôi phục → đối chiếu, đo RTO (dữ liệu giả lập) |
| `pnpm --filter @sea/api db:migrate:roundtrip` | 10 migration (0001–0010) up → down → up (TC-26) |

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
| 7 | Tua đồng hồ (môi trường test) theo bảng FR-017, cả phiên thường lẫn "ghi nhớ thiết bị" | Phải đăng nhập lại đúng ngưỡng |
| 7b | Khôi phục: C1 bằng mã khôi phục tài khoản và bằng thiết bị xác thực thứ hai; C2 cho giáo viên một tổ chức; thay thế tài khoản Chủ TT mất toàn bộ phương thức (Chủ TT còn lại chuyển quyền) | Thu hồi phiên, thông báo bảo mật, audit đầy đủ; QT SaaS không có chức năng đặt lại |
| 8 | Chủ TT xuất dữ liệu quản trị dạng XLSX | Yêu cầu xác thực lại; tệp có tiếng Việt đúng; chỉ dữ liệu tổ chức mình; có audit |
| 9 | Chạy diễn tập backup → restore vào DB trống | Đăng nhập lại được; dữ liệu đầy đủ |
| 10 | Triển khai image mới rồi rollback về image trước | Ứng dụng chạy bình thường |

## 5. Kiểm tra sau khi chạy test

- Quét log và nhật ký: không có mật khẩu, mã, token, cookie (TC-12, TC-39).
- Báo cáo kiểm tra quy tắc ranh giới module (dependency-cruiser) không có vi phạm.
