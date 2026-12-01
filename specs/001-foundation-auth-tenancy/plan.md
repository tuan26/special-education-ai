# Implementation Plan: Nền tảng xác thực, tổ chức và tách biệt tenant

**Branch**: `001-foundation-auth-tenancy` | **Date**: 2026-12-01 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/001-foundation-auth-tenancy/spec.md`

**Trạng thái**: Bản plan chờ founder duyệt. **Chưa được chạy `/speckit-implement`** cho tới khi founder duyệt plan này và checklist bảo mật (`checklists/security.md`).

## Summary

Feature 001 xây nền móng cho mọi feature sau, gồm:
- Tổ chức và chi nhánh.
- Tài khoản bằng email hoặc tên đăng nhập do quản lý cấp (D-11).
- MFA bắt buộc theo quyền (D-16).
- Phiên có thời hạn theo vai trò (D-17).
- Phân quyền 3 phạm vi, chạy theo vai trò đang chọn.
- Tách biệt tenant hai lớp (ứng dụng + Row-Level Security) trên mọi kênh.
- Nhật ký kiểm toán append-only.
- Hạ tầng tác vụ nền, tệp, xuất dữ liệu, sao lưu/khôi phục.
- Khung giao diện PWA tiếng Việt theo vai trò.

Hướng kỹ thuật: TypeScript monorepo (Next.js + Fastify), PostgreSQL với RLS, pg-boss, object storage S3. Xác thực tự xây mỏng trên primitive đã kiểm chứng (research R-03). Feature **không xử lý dữ liệu trẻ** và **không dùng AI**.

## Technical Context

**Language/Version**: TypeScript 6.0.x trên Node.js 22 LTS (R-02)

**Primary Dependencies**:
- Web: Next.js 16, React 19, Tailwind CSS 4, shadcn/ui (Radix).
- API: Fastify 5 + Zod 4 + fastify-type-provider-zod, @fastify/cookie, @fastify/csrf-protection, @fastify/rate-limit, @fastify/helmet.
- Dữ liệu và hạ tầng nền: Kysely 0.29 + pg 8, pg-boss 12.
- Bảo mật: @node-rs/argon2, otplib.
- Tệp và xuất dữ liệu: @aws-sdk/client-s3 + s3-request-presigner, exceljs.
- Khác: pino, uuidv7.

**Storage**: PostgreSQL 16+ (RLS, role tách biệt — R-08); object storage tương thích S3 (MinIO ở local); backup bằng pgBackRest lên object storage khác vùng hoặc khác nhà cung cấp.

**Testing**:
- Vitest (unit).
- Vitest + Testcontainers PostgreSQL (integration, tenant isolation).
- Playwright 1.63.0 + @axe-core/playwright (E2E, accessibility).
- dependency-cruiser (ranh giới module), gitleaks (bí mật).

**Target Platform**:
- Server: Linux, Docker Compose; production ưu tiên cloud tại Việt Nam (D-05, có điều kiện).
- Client: trình duyệt di động (Android tầm trung, iOS Safari) và máy tính; PWA cài được lên màn hình chính.

**Project Type**: Web application (PWA frontend + HTTP API + worker) trong monorepo.

**Performance Goals**:
- Trang đăng nhập và trang chủ vai trò dùng được trong < 3 giây trên 4G, điện thoại tầm trung (SC-007).
- API p95 < 300 ms cho thao tác thường ở quy mô pilot.
- Thu hồi phiên có hiệu lực ngay ở request kế tiếp (SC-004).

**Constraints**:
- Không có dữ liệu trẻ, không gọi AI.
- Không gửi dữ liệu người dùng tới dịch vụ ngoài, trừ email giao dịch đã giảm thiểu (sau khi chọn nhà cung cấp).
- Hạ tầng pilot ≤ 3,5 triệu đồng/tháng.
- RPO ≤ 15 phút.
- Chỉ dùng dữ liệu giả lập.

**Scale/Scope**:
- Pilot: 1 tổ chức (Q-11), 7 chi nhánh, khoảng 100–300 người dùng.
- Thiết kế đủ cho vài chục tổ chức trên một VM.
- Khoảng 25 màn hình giao diện cho 001 (đăng nhập, kích hoạt, MFA, phiên, tổ chức, chi nhánh, nhân sự, nhật ký, xuất dữ liệu, khung 4 nhóm điều hướng, trang nền tảng QT SaaS).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Đối chiếu Hiến chương v1.1.0. Kết quả trước Phase 0: **ĐẠT**, với 1 điều kiện. Kết quả sau Phase 1: **ĐẠT**, với cùng điều kiện.

| # | Nguyên tắc | Cách plan đáp ứng | Kết quả |
|---|---|---|---|
| I | An toàn của trẻ | Feature không xử lý dữ liệu trẻ; cung cấp cơ chế quyền theo từng trẻ (FR-008) cho 002 | Đạt |
| II | Privacy by Design | Đánh giá dữ liệu cá nhân ở `data-model.md` §6; giảm thiểu (không GeoIP, không gọi dịch vụ kiểm tra mật khẩu bên ngoài, email không chứa dữ liệu trẻ); mã hóa khi truyền và khi lưu; secret MFA mã hóa | Đạt |
| III | Con người phê duyệt AI | Không có AI trong 001 | Không áp dụng |
| IV | Bằng chứng | Không có nội dung chuyên môn | Không áp dụng |
| V | Usability first | Mobile-first, menu theo vai trò, phụ huynh không cần email, phiếu kích hoạt in được, phiên 7–14 ngày cho người dùng nghiệp vụ, đủ trạng thái tải/rỗng/lỗi, axe | Đạt |
| VI | Tenant isolation mọi kênh | RLS FORCE + role `app_user` NOBYPASSRLS; ngữ cảnh fail-closed; `app_platform` không có quyền trên bảng tenant; job qua `runTenantJob`; khóa tệp theo tổ chức; log gắn tổ chức và đã lọc; test isolation sinh tự động. **Điều kiện: D-15 phải được duyệt** (plan dùng phương án A) | Đạt, có điều kiện |
| VII | Test-first | Test ma trận quyền, isolation, phiên viết trước khi triển khai (thứ tự tasks); TC-01 → TC-41 | Đạt |
| VIII | Đơn giản | Một DB làm cả hàng đợi; không Redis/Kafka; 3 tiến trình, 1 codebase backend; dependency-cruiser ép ranh giới | Đạt |
| IX | Truy vết | `audit_events` append-only (quyền + trigger), ghi cùng transaction; danh mục action cố định | Đạt |
| X | Chi phí và không khóa nhà cung cấp | Hạ tầng tối thiểu; email, lưu trữ, giám sát lỗi qua interface/adapter; không phụ thuộc dịch vụ trả phí mới. Chưa có chi phí AI | Đạt |
| XI | Không dữ liệu giả mạo | Seed giả lập có cờ, bị chặn chạy ở production | Đạt |
| XII | Tăng dần | Chỉ tạo bảng của 001; khung xuất dữ liệu và quyền theo đối tượng là điểm mở rộng, không tạo bảng của 002 | Đạt |
| XIII | Xuất dữ liệu | FR-039 + khung `registerExporter` dùng chung (CSV/XLSX) | Đạt |

Ràng buộc kỹ thuật và pháp lý: tài liệu tiếng Việt, code tiếng Anh; TLS; không commit secret (gitleaks); migration up/down; job idempotent — đều được đáp ứng.

## Project Structure

### Documentation (this feature)

```text
specs/001-foundation-auth-tenancy/
├── spec.md
├── plan.md              # File này
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   ├── api-v1.md
│   ├── permissions.md
│   └── internal-interfaces.md
├── checklists/
│   ├── requirements.md
│   └── security.md      # /speckit-checklist — cần founder duyệt
└── tasks.md             # /speckit-tasks — CHƯA tạo
```

### Source Code (repository root)

```text
apps/
├── api/
│   ├── src/
│   │   ├── main.http.ts            # entrypoint HTTP (Fastify)
│   │   ├── main.worker.ts          # entrypoint worker (pg-boss)
│   │   ├── config/                 # đọc env + kiểm tra bằng Zod, không log secret
│   │   ├── db/
│   │   │   ├── migrations/         # 0001…0005 (up/down)
│   │   │   ├── roles.sql           # app_migrator, app_user, app_platform, app_job
│   │   │   └── seed/synthetic.ts   # chặn khi APP_ENV=production
│   │   ├── modules/
│   │   │   ├── identity/           # đăng nhập, mật khẩu, MFA, phiên, thiết bị, throttle
│   │   │   ├── tenancy/            # tổ chức, chi nhánh, membership, vai trò, lời mời, module
│   │   │   ├── authz/              # policy, SubjectAccessProvider, assertCan
│   │   │   ├── audit/              # recordAudit, redaction, truy vấn nhật ký
│   │   │   └── platform/           # jobs, files, export, email, error reporting, health
│   │   │       # mỗi module: api/ application/ domain/ infra/ index.ts (interface công khai)
│   │   └── shared/                 # http errors (problem+json), clock, ids, logger
│   └── tests/
│       ├── unit/
│       ├── integration/
│       └── isolation/              # bộ test sinh từ registry route + permissions.md
├── web/
│   ├── app/
│   │   ├── (auth)/                 # đăng nhập, kích hoạt, quên mật khẩu, MFA
│   │   ├── (app)/                  # khung theo vai trò: teacher, specialist, parent, manager
│   │   └── (platform)/             # trang QT SaaS
│   ├── components/                 # shadcn/ui + thành phần dùng chung
│   ├── lib/                        # api client sinh từ contracts, navigation.ts
│   ├── messages/vi.ts              # chuỗi giao diện tiếng Việt
│   ├── public/                     # manifest PWA, font tự host
│   └── tests/e2e/                  # Playwright
packages/
├── contracts/                      # schema Zod v1 → OpenAPI 3.1
└── config/                         # tsconfig, eslint, dependency-cruiser
infra/
├── compose/                        # dev.yml (postgres, minio, mailpit), prod.yml (caddy, web, api, worker, pgbackrest)
└── runbooks/                       # backup-restore.md, deploy-rollback.md, incident.md
.github/workflows/ci.yml            # lint, typecheck, test, isolation, e2e, migrate roundtrip, gitleaks, depcruise
```

**Structure Decision**: Web application trong pnpm monorepo. Backend là Modular Monolith (`apps/api/src/modules/*`, mỗi module có `index.ts` công khai). Frontend Next.js tách riêng. Contract dùng chung ở `packages/contracts`. Thư mục module của các feature sau (`students`, `library`…) chưa được tạo (Hiến chương XII).

## Kế hoạch triển khai theo giai đoạn (đầu vào cho `/speckit-tasks`)

Thứ tự đảm bảo test-first cho luồng quan trọng (Hiến chương VII):

1. **Khung dự án:** monorepo, CI (lint/typecheck/depcruise/gitleaks), compose dev, config có kiểm tra.
2. **DB nền:** role, migration 0001–0005, RLS. **Viết test isolation và test RLS fail-closed trước** (TC-04, TC-05).
3. **Authz:** policy từ `permissions.md`. **Viết test ma trận trước** (TC-03, TC-11, TC-41).
4. **Identity:** mật khẩu, đăng nhập, throttle, phiên theo vai trò, MFA, kích hoạt email/tên đăng nhập, đặt lại, thiết bị mới. **Viết test phiên/MFA trước** (TC-28, TC-29).
5. **Tenancy:** tổ chức, chi nhánh, nhân sự, vai trò, FR-010a, FR-020, module.
6. **Audit:** ghi, redaction, xem, lọc (TC-36, TC-12).
7. **Platform:** job, tệp, xuất dữ liệu, email, error reporter, health.
8. **Web:** khung PWA, điều hướng 4 nhóm vai trò, các màn hình 001, accessibility.
9. **Vận hành:** prod compose, pgBackRest, runbook backup/restore + deploy/rollback, diễn tập (TC-13, TC-26).
10. **Seed giả lập, quickstart, demo, báo cáo test thực tế** (DoD).

## Rủi ro và cách giảm thiểu

| Rủi ro | Mức | Giảm thiểu |
|---|---|---|
| Sai cấu hình RLS làm lộ dữ liệu giữa tổ chức | Cao | FORCE RLS, fail-closed, role không BYPASSRLS, test isolation tự động trong CI, rà soát NB-04 |
| Tự xây xác thực có lỗ hổng | Cao | Chỉ ghép primitive chuẩn; checklist bảo mật (ASVS L2); rà soát độc lập; không tự viết thuật toán mật mã |
| Founder chọn D-15 khác phương án A | Trung bình | Chặn implement tới khi D-15 được duyệt |
| Phụ huynh, giáo viên quên mật khẩu, quản lý phải hỗ trợ nhiều | Trung bình | Phiếu kích hoạt rõ ràng; cho bổ sung email; mã đặt lại do quản lý cấp |
| Phiên 7–14 ngày trên điện thoại dùng chung | Trung bình | Thu hồi từ xa; cảnh báo thiết bị mới; thời hạn tuyệt đối có trần |
| Rate limit nằm trong bộ nhớ, mất khi restart hoặc khi chạy nhiều instance | Thấp | Khóa theo định danh lưu DB; đổi sang lưu trữ chung khi có > 1 instance |

## Điều kiện trước `/speckit-implement`

1. Founder duyệt plan này.
2. Founder duyệt `checklists/security.md`.
3. **D-15** (mô hình tách biệt tenant) được duyệt.
4. Chạy `/speckit-tasks`, rồi `/speckit-analyze` không còn lỗi CRITICAL.

## Complexity Tracking

Không có vi phạm Hiến chương cần biện minh. Ghi chú về độ phức tạp đã chấp nhận:

| Thành phần | Vì sao cần | Phương án đơn giản hơn bị loại vì |
|---|---|---|
| 4 role PostgreSQL (`app_migrator`, `app_user`, `app_platform`, `app_job`) | Thực thi FR-025 (QT SaaS không đọc dữ liệu trẻ) và lớp bảo vệ thứ hai ở DB | Một role duy nhất không chặn được truy cập ở tầng DB |
| Xác thực tự xây (mỏng) | Yêu cầu D-11, D-16, D-17 và RLS ngữ cảnh đặc thù | Thư viện có sẵn phải tùy biến sâu, dễ sai hơn; dịch vụ ngoài trái ưu tiên D-05 |
