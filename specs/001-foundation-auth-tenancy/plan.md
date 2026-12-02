# Implementation Plan: Nền tảng xác thực, tổ chức và tách biệt tenant

**Branch**: `001-foundation-auth-tenancy` | **Date**: 2026-12-01, cập nhật 2026-12-02 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/001-foundation-auth-tenancy/spec.md`

**Trạng thái**: Bản plan chờ founder duyệt. **Chưa được chạy `/speckit-implement`** cho tới khi đủ các điều kiện ở mục "Điều kiện trước `/speckit-implement`".

## Summary

Feature 001 xây nền móng cho mọi feature sau, gồm:
- Tổ chức và chi nhánh.
- Tài khoản bằng email hoặc tên đăng nhập do quản lý cấp (D-11).
- MFA bắt buộc theo quyền (D-16).
- Phiên có thời hạn theo vai trò, xoay vòng token, "ghi nhớ thiết bị" (D-17 ✅, D-17c ⏳).
- Khôi phục tài khoản 3 cấp C1/C2/C3, không phụ thuộc duy nhất vào QT SaaS (D-24 ⏳).
- Thông báo bảo mật cho chủ tài khoản; giới hạn tần suất và chống dò cho mọi điểm nhập bí mật.
- Phân quyền 3 phạm vi, chạy theo vai trò đang chọn.
- Tách biệt tenant hai lớp (ứng dụng + Row-Level Security, D-15 ✅) trên 11 kênh; kiểm tra danh mục DB tự động; test ngữ cảnh thiếu/sai/giả mạo.
- Nhật ký kiểm toán append-only, có chuỗi hash phát hiện sửa đổi.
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
- Tệp và xuất dữ liệu: @aws-sdk/client-s3 + s3-request-presigner, exceljs, file-type 22, sharp 0.35.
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

Đối chiếu Hiến chương **bản nháp 1.2.0** (2026-12-02). Kết quả kiểm tra lại sau khi cập nhật thiết kế: **ĐẠT**, với 2 điều kiện: D-17c và D-24 phải được duyệt. Điều kiện về D-15 của lần trước đã được gỡ vì D-15 đã được duyệt.

| # | Nguyên tắc | Cách plan đáp ứng | Kết quả |
|---|---|---|---|
| I | An toàn của trẻ | Feature không xử lý dữ liệu trẻ; cung cấp cơ chế quyền theo từng trẻ (FR-008) cho 002 | Đạt |
| II | Privacy by Design | Đánh giá dữ liệu cá nhân ở `data-model.md` §6; giảm thiểu (không GeoIP, không gọi dịch vụ kiểm tra mật khẩu bên ngoài, email không chứa dữ liệu trẻ); mã hóa khi truyền và khi lưu; secret MFA mã hóa | Đạt |
| III | Con người phê duyệt AI | Không có AI trong 001 | Không áp dụng |
| IV | Bằng chứng | Không có nội dung chuyên môn | Không áp dụng |
| V | Usability first | Mobile-first, menu theo vai trò, phụ huynh không cần email, phiếu kích hoạt in được, phiên 7–14 ngày cho người dùng nghiệp vụ, đủ trạng thái tải/rỗng/lỗi, axe | Đạt |
| VI | Tenant isolation 11 kênh | Các biện pháp:<br>• Bảng tenant RLS `ENABLE` + `FORCE`; chủ sở hữu là `app_owner` (NOLOGIN).<br>• `app_user`/`app_job`/`app_platform` không BYPASSRLS, không sở hữu bảng.<br>• Kiểm tra danh mục tự động (TC-45).<br>• Ngữ cảnh chỉ từ phiên phía máy chủ; thiếu/sai/giả mạo đều bị từ chối (TC-42 → TC-44).<br>• Job: `enqueueTenantJob` lấy ngữ cảnh từ ctx; `runTenantJob` kiểm tra lại khi chạy.<br>• Khóa tệp theo tổ chức; log gắn tổ chức và đã lọc; khôi phục toàn hệ thống, không ghép giữa tổ chức.<br>• Kênh AI/RAG/cache: giao cho feature sử dụng (FR-021a) | Đạt |
| VII | Test-first | Test ma trận quyền, isolation, phiên viết trước khi triển khai (thứ tự tasks); TC-01 → TC-59 | Đạt |
| VIII | Đơn giản | Một DB làm cả hàng đợi; không Redis/Kafka; 3 tiến trình, 1 codebase backend; dependency-cruiser ép ranh giới | Đạt |
| IX | Truy vết | `audit_events` append-only (quyền + trigger), ghi cùng transaction; danh mục action cố định | Đạt |
| X | Chi phí và không khóa nhà cung cấp | Hạ tầng tối thiểu; email, lưu trữ, giám sát lỗi qua interface/adapter; không phụ thuộc dịch vụ trả phí mới. Chưa có chi phí AI (AI Provider Abstraction thiết kế ở `docs/architecture/ai-provider-abstraction.md`, triển khai ở 006) | Đạt |
| XI | Không dữ liệu giả mạo | Seed giả lập có cờ, bị chặn chạy ở production | Đạt |
| XII | Tăng dần | Chỉ tạo bảng của 001; khung xuất dữ liệu và quyền theo đối tượng là điểm mở rộng, không tạo bảng của 002 | Đạt |
| XIII | Xuất dữ liệu | FR-039 + khung `registerExporter` dùng chung (CSV/XLSX), chống chèn công thức | Đạt |
| — | Định hướng và ưu tiên sản phẩm (nháp 1.2.0) | 001 tối ưu UX cho giáo viên và phụ huynh: phụ huynh không cần email, "ghi nhớ thiết bị" 7–14 ngày, khôi phục tự phục vụ C1. Các yêu cầu bảo mật là điều kiện bắt buộc, không bị đánh đổi | Đạt |
| II | (bổ sung) | Mô hình đe dọa `threat-model.md` (FR-035d); biên bản khôi phục không lưu giấy tờ tùy thân | Đạt |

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
├── threat-model.md      # Mô hình đe dọa (FR-035d)
├── contracts/
│   ├── api-v1.md
│   ├── permissions.md
│   └── internal-interfaces.md
├── checklists/
│   ├── requirements.md
│   └── security.md      # /speckit-checklist — 70 mục, đã phân loại; cần founder + NB-04 duyệt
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
│   │   │   ├── table-registry.ts  # phân loại bảng tenant/user/platform/global (FR-022a)
│   │   │   ├── roles.sql           # app_owner, app_migrator, app_user, app_job, app_platform
│   │   │   └── seed/synthetic.ts   # chặn khi APP_ENV=production
│   │   ├── modules/
│   │   │   ├── identity/           # đăng nhập, mật khẩu, MFA, phiên, thiết bị, throttle
│   │   │   ├── tenancy/            # tổ chức, chi nhánh, membership, vai trò, lời mời, module
│   │   │   ├── authz/              # policy, SubjectAccessProvider, assertCan
│   │   │   ├── audit/              # recordAudit, redaction, truy vấn nhật ký
│   │   │   └── platform/           # jobs, files, export, email, error reporting, health
│   │   │   # identity/cli/: lệnh vận hành có audit (khởi tạo QT SaaS, thu hồi phiên)
│   │   │       # mỗi module: api/ application/ domain/ infra/ index.ts (interface công khai)
│   │   └── shared/                 # http errors (problem+json), clock, ids, logger
│   └── tests/
│       ├── unit/
│       ├── integration/
│       ├── isolation/              # bộ test sinh từ registry route + permissions.md
│       ├── security/               # CSRF, quét rò rỉ, giới hạn tần suất
│       └── perf/                   # đo SC-007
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
├── scripts/                        # restore-drill.sh
└── runbooks/                       # backup-restore.md, deploy-rollback.md, incident.md (FR-035a), secrets-rotation.md (FR-035b), account-recovery.md (C2/C3)
.github/workflows/ci.yml            # lint, typecheck, test, isolation, e2e, migrate roundtrip, gitleaks, depcruise
```

**Structure Decision**: Web application trong pnpm monorepo. Backend là Modular Monolith (`apps/api/src/modules/*`, mỗi module có `index.ts` công khai). Frontend Next.js tách riêng. Contract dùng chung ở `packages/contracts`. Thư mục module của các feature sau (`students`, `library`…) chưa được tạo (Hiến chương XII).

## Kế hoạch triển khai theo giai đoạn (đầu vào cho `/speckit-tasks`)

Thứ tự đảm bảo test-first cho luồng quan trọng (Hiến chương VII):

1. **Khung dự án:** monorepo, CI (lint/typecheck/depcruise/gitleaks), compose dev, config có kiểm tra.
2. **DB nền:** role (`app_owner`, `app_migrator`, `app_user`, `app_job`, `app_platform`), migration 0001–0005, RLS FORCE. **Viết trước** test isolation, RLS fail-closed, kiểm tra danh mục và ngữ cảnh thiếu/sai/giả mạo (TC-04, TC-05, TC-42 → TC-45).
3. **Authz:** policy từ `permissions.md`. **Viết test ma trận trước** (TC-03, TC-11, TC-41).
4. **Identity:**
   - Các phần: mật khẩu, đăng nhập, throttle (R-16), phiên + xoay vòng + "ghi nhớ thiết bị" (R-05, ⏳ D-17c), MFA, kích hoạt email/tên đăng nhập, khôi phục C1/C2/C3 (R-28, ⏳ D-24), thông báo bảo mật, thiết bị mới.
   - **Viết trước** các test: TC-28, TC-29, TC-33, TC-47 → TC-51.
5. **Tenancy:** tổ chức, chi nhánh, nhân sự, vai trò, FR-010a, FR-020, module.
6. **Audit:** ghi, redaction, chuỗi hash + anchor (R-29), xem, lọc (TC-36, TC-12, TC-54).
7. **Platform:** job (`enqueueTenantJob`/`runTenantJob`), tệp (kiểm tra tải lên R-30), xuất dữ liệu, email, error reporter, health.
8. **Web:** khung PWA, điều hướng 4 nhóm vai trò, các màn hình 001, accessibility.
9. **Vận hành:** prod compose, pgBackRest, các runbook (backup/restore, deploy/rollback, sự cố, xoay vòng bí mật, khôi phục tài khoản), diễn tập khôi phục đo RTO và diễn tập sự cố (TC-13, TC-26, TC-55, TC-56).
10. **Seed giả lập, quickstart, demo, báo cáo test thực tế** (DoD).

## Rủi ro và cách giảm thiểu

| Rủi ro | Mức | Giảm thiểu |
|---|---|---|
| Sai cấu hình RLS làm lộ dữ liệu giữa tổ chức | Cao | FORCE RLS, fail-closed, role không BYPASSRLS, test isolation tự động trong CI, rà soát NB-04 |
| Tự xây xác thực có lỗ hổng | Cao | Chỉ ghép primitive chuẩn; checklist bảo mật (ASVS L2); rà soát độc lập; không tự viết thuật toán mật mã |
| D-17c hoặc D-24 bị thay đổi khi founder duyệt | Trung bình | Chặn implement các phần liên quan; thiết kế tách module để thay đổi tham số/luồng không ảnh hưởng phần khác |
| Quy trình khôi phục C2/C3 bị lợi dụng bằng lừa đảo (social engineering) | Cao | Xác minh trực tiếp, hai bên ở C3, thời gian chờ 24 giờ, thông báo mọi kênh, chủ tài khoản hủy được; đào tạo trung tâm; runbook |
| Phụ huynh, giáo viên quên mật khẩu, quản lý phải hỗ trợ nhiều | Trung bình | Phiếu kích hoạt rõ ràng; cho bổ sung email; mã đặt lại do quản lý cấp |
| Phiên 7–14 ngày trên điện thoại dùng chung | Trung bình | Thu hồi từ xa; cảnh báo thiết bị mới; thời hạn tuyệt đối có trần |
| Rate limit nằm trong bộ nhớ, mất khi restart hoặc khi chạy nhiều instance | Thấp | Khóa theo định danh lưu DB; đổi sang lưu trữ chung khi có > 1 instance |

## Điều kiện trước `/speckit-implement`

1. Founder duyệt plan này và kết quả `/speckit-analyze`.
2. Founder duyệt **D-17c** (mô hình phiên) và **D-24** (khôi phục tài khoản).
3. Founder phê chuẩn Hiến chương (D-23), sau khi quyết định M-1 → M-3.
4. `checklists/security.md`: các mục **Blocker** được người duyệt xác nhận. Các mục cần luật sư/chuyên gia được ghi nhận rõ là chưa xong, kèm thời hạn (không chặn code của 001 nhưng chặn cổng FR-116).
5. `/speckit-analyze` không còn vấn đề CRITICAL/HIGH chưa xử lý.

## Complexity Tracking

Không có vi phạm Hiến chương cần biện minh. Ghi chú về độ phức tạp đã chấp nhận:

| Thành phần | Vì sao cần | Phương án đơn giản hơn bị loại vì |
|---|---|---|
| 5 role PostgreSQL (`app_owner`, `app_migrator`, `app_user`, `app_job`, `app_platform`) | Thực thi FR-025 (QT SaaS không đọc dữ liệu trẻ) và lớp bảo vệ thứ hai ở DB | Một role duy nhất không chặn được truy cập ở tầng DB |
| Xác thực tự xây (mỏng) | Yêu cầu D-11, D-16, D-17 và RLS ngữ cảnh đặc thù | Thư viện có sẵn phải tùy biến sâu, dễ sai hơn; dịch vụ ngoài trái ưu tiên D-05 |
| Chuỗi hash cho nhật ký kiểm toán | Phát hiện sửa đổi kể cả bởi người có quyền DB (FR-028a) | Chỉ dùng quyền + trigger thì không phát hiện được người có quyền chủ sở hữu |
| Quy trình khôi phục C3 có thời gian chờ | Không để QT SaaS hay một quản trị viên đơn lẻ là điểm phụ thuộc/điểm tấn công (D-24) | Chỉ QT SaaS đặt lại — founder đã từ chối |
