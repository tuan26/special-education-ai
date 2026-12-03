---
description: "Task list — 001 foundation auth & tenancy"
---

# Tasks: Nền tảng xác thực, tổ chức và tách biệt tenant (001)

**Input**: `specs/001-foundation-auth-tenancy/` — plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md, threat-model.md

**Prerequisites**: plan.md, spec.md (US1–US7), data-model.md, contracts/

**Tests**: **BẮT BUỘC** theo Hiến chương VII (test-first cho luồng quan trọng) và spec (TC-01 → TC-59). Trong mỗi phase, task test đứng **trước** task triển khai và phải **thất bại trước** khi triển khai.

**Organization**: Theo user story. D-15, D-17c, D-24 đã được founder duyệt (2026-12-02). C3 chưa kích hoạt trong pilot (FR-013c) nên không có task luồng C3.

**Trạng thái**: Chờ founder duyệt cổng G1 (checklist bảo mật) và phê chuẩn Hiến chương v1.2.0 trước khi chạy `/speckit-implement`.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: chạy song song được (khác tệp, không phụ thuộc task chưa xong)
- **[Story]**: US1 … US7 theo spec.md
- Đường dẫn theo cấu trúc trong plan.md (`apps/api`, `apps/web`, `packages/*`, `infra/*`)

---

## Phase 1: Setup (hạ tầng dự án chung)

**Purpose**: Khởi tạo monorepo, công cụ chất lượng, môi trường local.

- [X] T001 Tạo pnpm workspace và cấu trúc thư mục theo plan.md (`package.json`, `pnpm-workspace.yaml`, `apps/api`, `apps/web`, `packages/contracts`, `packages/config`, `infra/compose`, `infra/runbooks`)
- [X] T002 [P] Cấu hình TypeScript 6.0.x dùng chung trong `packages/config/tsconfig.base.json` (strict, noUncheckedIndexedAccess)
- [X] T003 [P] Cấu hình ESLint + Prettier dùng chung trong `packages/config/eslint/` và áp dụng cho `apps/*`, `packages/*`
- [X] T004 [P] Cấu hình dependency-cruiser ép ranh giới module (chỉ import `modules/<x>/index.ts`; module nghiệp vụ không import SDK nhà cung cấp) trong `packages/config/dependency-cruiser.cjs` (R-23)
- [X] T005 [P] Tạo `infra/compose/dev.yml` với PostgreSQL 16, MinIO, Mailpit và `.env.example` chỉ chứa tên biến (R-25)
- [X] T006 [P] Khởi tạo `apps/api` (Fastify 5, Zod 4, fastify-type-provider-zod, pino) với entrypoint `apps/api/src/main.http.ts` và `apps/api/src/main.worker.ts`
- [X] T007 [P] Khởi tạo `apps/web` (Next.js 16 App Router, Tailwind CSS 4, shadcn/ui, font Be Vietnam Pro tự host trong `apps/web/public/fonts/`) (R-19)
- [X] T008 [P] Khởi tạo `packages/contracts` (schema Zod v1, script sinh `packages/contracts/openapi.json`) (R-20)
- [X] T009 [P] Cấu hình Vitest + Testcontainers PostgreSQL trong `apps/api/vitest.config.ts` và helper `apps/api/tests/support/db.ts` (khởi tạo DB với đúng các role)
- [X] T010 [P] Cấu hình Playwright **1.63.0** (khớp Chromium cài sẵn) + `@axe-core/playwright`, khung hình 360 px và 1280 px, trong `apps/web/playwright.config.ts`
- [X] T011 Tạo CI `.github/workflows/ci.yml`: lint, typecheck, depcruise, gitleaks, unit, integration, isolation, security, e2e (`--trace off`), migrate roundtrip, `pnpm audit` (FR-035b, FR-035c)

---

## Phase 2: Foundational (điều kiện tiên quyết cho mọi story)

**Purpose**: Tenant context, RLS, authz, audit, job, phiên cơ bản, lỗi/log. **Không story nào bắt đầu trước khi phase này xong.**

### Tests trước (phải thất bại trước khi triển khai)

- [X] T012 [P] Test kiểm tra danh mục DB (TC-45) theo danh mục phân loại bảng (data-model.md §2a): mọi bảng trong DB đều đã phân loại; mọi bảng tenant/user/platform bật `relrowsecurity` + `relforcerowsecurity` và có policy cho từng role; `app_user`/`app_job`/`app_platform` không `rolbypassrls`, không sở hữu bảng, không thuộc `app_owner`, trong `apps/api/tests/isolation/catalog.test.ts` (FR-022a)
- [X] T013 [P] Test RLS fail-closed: truy vấn không đặt `app.org_id` trả 0 dòng; `WITH CHECK` chặn ghi sang tổ chức khác, trong `apps/api/tests/isolation/rls-fail-closed.test.ts` (TC-05, TC-42 phần DB)
- [X] T014 [P] Test `resolveTenantContext`: phiên thiếu ngữ cảnh → `tenant_context_required`; membership không còn hoạt động / tổ chức bị tạm ngừng / vai trò đã thu hồi → từ chối; `organizationId` do client gửi khác ngữ cảnh → `tenant_context_mismatch` + audit, trong `apps/api/tests/integration/tenant-context.test.ts` (TC-42, TC-43, TC-44 phần API; FR-022b)
- [X] T015 [P] Test `runTenantJob`: job tenant thiếu `organizationId` → thất bại, không retry; tổ chức bị tạm ngừng → bỏ qua + audit; `actorUserId` không còn membership → từ chối; payload bị sửa (kể cả đổi sang tổ chức khác mà actor cũng là thành viên), thiếu actor, chữ ký HMAC sai → từ chối, trong `apps/api/tests/integration/jobs-tenant.test.ts` (TC-42 → TC-44 phần job, TC-58; R-12)
- [X] T016 [P] Test policy sinh tự động từ `contracts/permissions.md` (mọi action × vai trò × phạm vi), trong `apps/api/tests/unit/authz/policy-matrix.test.ts` (TC-03, TC-11)
- [X] T017 [P] Test CSRF: request thay đổi dữ liệu thiếu token CSRF, sai `Origin`, từ trang khác → từ chối, trong `apps/api/tests/security/csrf.test.ts` (TC-57)
- [X] T018 [P] Test audit: ghi trong cùng transaction; ghi tách khi bị từ chối; redaction danh sách trắng; UPDATE/DELETE bị trigger chặn, trong `apps/api/tests/integration/audit-core.test.ts` (FR-026 → FR-029)

### Triển khai nền

- [X] T019 Danh mục phân loại bảng `apps/api/src/db/table-registry.ts` (tenant/user/platform/global theo data-model.md §2a) + policy riêng `TO app_platform` (FR-022a)
- [X] T020 Migration `0001_roles_and_extensions`: citext; role `app_owner` (NOLOGIN), `app_migrator`, `app_user`, `app_job`, `app_platform` theo data-model.md §3, trong `apps/api/src/db/migrations/0001_roles_and_extensions.ts` (+ `down`)
- [X] T021 Migration `0002_identity` tạo `users`, `platform_admins`, `credential_tokens`, `mfa_factors`, `mfa_recovery_codes`, `account_recovery_codes`, `sessions`, `refresh_tokens`, `known_devices`, `auth_throttles`, `recovery_requests`, `recovery_verifications`, `security_notifications` với ràng buộc theo data-model.md (`users.email`, `users.username`, CHECK email/username, `credential_tokens.kind`, `sessions.revoked_reason`, `recovery_requests.status`, `recovery_verifications.verifier_user_id`, `mfa_factors.secret_enc`, `refresh_tokens.token_hash`; khóa và khóa ngoại `users.id`, `users.display_name`, `sessions.id`, `sessions.user_id`, `sessions.active_organization_id`, `sessions.active_role`, `sessions.mfa_verified_at`, `sessions.ip_address`, `recovery_requests.id` — tất cả theo data-model.md §2.3–§2.12), hàm `SECURITY DEFINER` `auth_lookup_credentials` (SET search_path), trong `apps/api/src/db/migrations/0002_identity.ts`
- [X] T022 Migration `0003_tenancy` tạo `organizations`, `branches`, `memberships`, `role_assignments`, `invitations`, `module_settings` với RLS ENABLE + FORCE, policy `USING`/`WITH CHECK`, chủ sở hữu `app_owner`; ràng buộc `branches.name` (unique theo tổ chức, không phân biệt hoa thường), CHECK phạm vi `role_assignments.role`/`role_assignments.branch_id`, `invitations.expires_at`; khóa và khóa ngoại `organizations.id`, `organizations.logo_file_id`, `branches.id`, `branches.organization_id`, `memberships.id`, `memberships.organization_id`, `memberships.user_id`, `memberships.invited_by`, `role_assignments.id`, `role_assignments.organization_id`, `role_assignments.membership_id`, `invitations.id` — theo data-model.md §2.1, §2.2, §2.5–§2.7, §2.13), trong `apps/api/src/db/migrations/0003_tenancy.ts`
- [X] T023 Migration `0004_audit` tạo `audit_events` theo data-model.md §2.14 (cột `audit_events.id`, `audit_events.organization_id`, `audit_events.actor_user_id`, `audit_events.branch_id`, `audit_events.seq`, `audit_events.prev_hash`, `audit_events.row_hash`), `audit_anchors`, hàm ghi audit `SECURITY DEFINER` tính chuỗi hash, trigger chặn UPDATE/DELETE, quyền INSERT/SELECT, trong `apps/api/src/db/migrations/0004_audit.ts` (R-29)
- [X] T024 Migration `0005_platform` tạo theo data-model.md §2.15–§2.17: `file_objects` (`file_objects.purpose`, `file_objects.storage_key`), `data_exports` (`data_exports.status`, `data_exports.expires_at`), `ops_error_events`, view `v_org_admin_stats` (chỉ số lượng), trong `apps/api/src/db/migrations/0005_platform.ts`
- [X] T025 [P] Cấu hình kết nối DB theo role (API dùng `app_user`, worker dùng `app_job`, nền tảng dùng `app_platform`, migration dùng `app_migrator`) và kiểm tra env bằng Zod trong `apps/api/src/config/index.ts`
- [X] T026 Triển khai `withTenantTx` (đặt `set_config('app.org_id'/'app.user_id', $1, true)` bằng tham số bind) và `resolveTenantContext` (chỉ từ phiên phía máy chủ) trong `apps/api/src/db/context.ts` (`withDbContext`) và `apps/api/src/modules/tenancy/application/resolve-context.ts`
- [X] T027 Middleware từ chối `organizationId`/`orgId` do client gửi khác ngữ cảnh (`tenant_context_mismatch`) trong `apps/api/src/shared/http/tenant-guard.ts` (FR-022b)
- [X] T028 [P] Triển khai policy `can`/`assertCan`, `SubjectAccessProvider` registry mặc định từ chối, 6 vai trò + phạm vi + vai trò đang chọn, trong `apps/api/src/modules/authz/` (contracts/internal-interfaces.md §2; FR-006, FR-007, FR-008, FR-008a, FR-009)
- [X] T029 [P] Triển khai module audit (`recordAudit`, `recordAuditDetached`, `registerAuditRedaction`) với đủ trường FR-027, trong `apps/api/src/modules/audit/`
- [X] T030 [P] Triển khai `enqueueTenantJob`/`enqueuePlatformJob`/`runTenantJob` trên pg-boss với danh mục job `tenantScoped`, actor bắt buộc cho job tenant, ký và kiểm tra HMAC (`JOB_SIGNING_KEY_Vn`), idempotency và retry, trong `apps/api/src/modules/platform/jobs/` (R-12, FR-034)
- [X] T031 [P] Triển khai lỗi problem+json (404 thống nhất cho ngoài phạm vi, mã 403 theo contracts/api-v1.md), `Clock` tiêm được, `ids` (UUIDv7) trong `apps/api/src/shared/` (FR-023, FR-024)
- [X] T032 [P] Logger pino với danh sách trắng trường, redact header/body, gắn `requestId`/`organizationId`; `ErrorReporter` mặc định ghi `ops_error_events`, trong `apps/api/src/shared/logger.ts` và `apps/api/src/modules/platform/errors/` (FR-032a, R-17)
- [X] T033 [P] Header bảo mật (`@fastify/helmet`, CSP, `frame-ancestors 'none'`, HSTS) và cấu hình tương ứng cho Next.js trong `apps/api/src/shared/http/security-headers.ts` và `apps/web/next.config.ts` (FR-035c)
- [X] T034 Test (viết trước) + triển khai mật khẩu: kiểm tra data-model.md `users.password_hash` argon2id (R-04), độ dài 10–128, danh sách phổ biến cục bộ, không trùng định danh, trong `apps/api/tests/unit/identity/password.test.ts` và `apps/api/src/modules/identity/domain/password.ts` (FR-012, TC-38)
- [X] T035 Test (viết trước) + triển khai giới hạn tần suất DB-based theo bảng FR-018 (khóa theo cặp, chống rải mật khẩu; `auth_throttles.key_kind`), trong `apps/api/tests/integration/identity/throttle.test.ts` và `apps/api/src/modules/identity/infra/throttle.ts` (R-16, TC-50 phần lõi)
- [X] T036 Triển khai session + access token + refresh token theo data-model.md (`sessions.access_token_hash`, `sessions.access_expires_at`, `sessions.refresh_family_id`, `refresh_tokens.token_hash`, `refresh_tokens.used_at`): cookie `__Host-at` (15 phút) và `__Secure-rt` (dùng một lần, Path chỉ endpoint làm mới), `POST /auth/refresh`, phát hiện reuse, CSRF + kiểm tra Origin, đăng nhập/đăng xuất (đăng nhập **không** trả danh sách tổ chức/vai trò trước khi hoàn tất MFA); fetch wrapper web tự làm mới token; không lưu token ở storage JS, trong `apps/api/src/modules/identity/` và `apps/web/lib/api/` (R-05, FR-017)
- [X] T037 [P] Khung web: layout theo vai trò, `apps/web/lib/navigation.ts` (menu 4 nhóm theo mục 5.2–5.5), `apps/web/messages/vi.ts`, trạng thái tải/rỗng/lỗi dùng chung, manifest PWA tối thiểu (FR-036, FR-037)
- [X] T038 [P] API client sinh từ `packages/contracts` trong `apps/web/lib/api/`

**Checkpoint**: T012–T018 chuyển từ đỏ sang xanh; CI xanh.

---

## Phase 3: User Story 1 — Khởi tạo tổ chức và kích hoạt chủ trung tâm (P1) 🎯 MVP

**Goal**: QT SaaS tạo tổ chức, mời Chủ TT; Chủ TT kích hoạt, thiết lập MFA, vào trang Tổng quan.
**Independent Test**: TC-01 trên hệ thống trống.

### Tests trước

- [X] T039 [P] [US1] E2E tạo tổ chức → mời → kích hoạt → MFA → Tổng quan, trong `apps/web/tests/e2e/full-us1-org-bootstrap.spec.ts` (E2E toàn hệ thống) (TC-01)
- [X] T040 [P] [US1] Integration lời mời hết hạn/đã dùng, phản hồi không lộ thông tin, trong `apps/api/tests/integration/tenancy/invitations.test.ts` (TC-19 phần lời mời)
- [X] T041 [P] [US1] Security QT SaaS chỉ thấy dữ liệu quản trị, mọi đường vào dữ liệu tenant bị từ chối ở API **và** DB (role `app_platform`), trong `apps/api/tests/isolation/platform-admin.test.ts` (TC-20, FR-025)
- [X] T042 [P] [US1] Integration MFA: thiết lập, xác minh, chặn dùng lại mã trong cùng bước, mã khôi phục MFA 10 mã một lần, bắt buộc với QT SaaS/Chủ TT, trong `apps/api/tests/integration/identity/mfa.test.ts` (TC-28 phần US1, FR-014)

### Triển khai

- [X] T043 [P] [US1] Security: chức năng `/platform/*` chỉ dùng được với phiên ở ngữ cảnh nền tảng (thời hạn 1 giờ/8 giờ theo FR-017); phiên ở ngữ cảnh tổ chức bị từ chối, trong `apps/api/tests/isolation/platform-context.test.ts` (TC-59, FR-025a)
- [X] T044 [US1] Quy trình khởi tạo QT SaaS đầu tiên (lệnh CLI một lần, không có tài khoản mặc định) và quản lý `platform_admins.user_id` có audit; ngữ cảnh nền tảng của phiên (`POST /session/context { platform: true }`), trong `apps/api/src/modules/identity/cli/bootstrap-platform-admin.ts` và `apps/api/src/modules/identity/application/switch-context.ts` (SR-2, FR-025a)
- [X] T045 [US1] Use case tạo tổ chức (data-model.md: `organizations.name`, `organizations.status`, `organizations.is_synthetic`) + mời Chủ TT, endpoint `/platform/organizations` theo contracts/api-v1.md §2 (FR-001), trong `apps/api/src/modules/tenancy/application/create-organization.ts`
- [X] T046 [US1] Lời mời email (`invitations.kind`, `invitations.token_hash`, `invitations.expires_at` 7 ngày; thu hồi lời mời cũ) + job `email.send` qua `EmailSender` SMTP, trong `apps/api/src/modules/tenancy/application/invitations.ts` và `apps/api/src/modules/platform/email/`
- [X] T047 [US1] Kích hoạt tài khoản qua liên kết (`POST /auth/activate`), hiển thị thông báo xử lý dữ liệu cá nhân trước khi kích hoạt (nội dung chờ NB-03), trong `apps/api/src/modules/identity/application/activate.ts` (FR-011, FR-036a)
- [X] T048 [US1] MFA TOTP với tối đa 2 thiết bị (data-model.md: `mfa_factors.secret_enc` AES-256-GCM có `mfa_factors.key_version`, `mfa_factors.last_used_step`), mã khôi phục MFA (`mfa_recovery_codes.code_hash`), tên thiết bị `mfa_factors.label` (data-model.md), endpoint `/me/mfa-factors`, cổng "bắt buộc MFA" và "≥ 2 phương thức khôi phục" cho vai trò quản trị/tài khoản nhiều tổ chức theo contracts/permissions.md §4, FR-013c(a), trong `apps/api/src/modules/identity/application/mfa/` (R-06)
- [X] T049 [P] [US1] Màn hình web: đăng nhập, kích hoạt, thiết lập MFA, danh sách tổ chức (QT SaaS), Tổng quan (Chủ TT), trong `apps/web/app/(auth)/`, `apps/web/app/(platform)/`, `apps/web/app/(app)/manager/`
- [X] T050 [US1] Đăng ký sự kiện audit `org.created`, `invitation.sent`, `membership.activated`, `auth.mfa.*` và danh sách trắng redaction trong `apps/api/src/modules/tenancy/audit.ts` và `apps/api/src/modules/identity/audit.ts`

**Checkpoint**: TC-01, TC-19 (một phần), TC-20, TC-28 (một phần), TC-59 xanh.

---

## Phase 4: User Story 2 — Chi nhánh và nhân sự theo vai trò (P1)

**Goal**: Chi nhánh, mời/tạo tài khoản theo vai trò và phạm vi, chuyển vai trò, menu theo vai trò, vai trò Phụ huynh không có quyền xem trẻ.
**Independent Test**: TC-21, TC-22, TC-27 với 2 chi nhánh.

### Tests trước

- [X] T051 [P] [US2] E2E tạo chi nhánh + chỉ định quản lý; ngừng hoạt động chi nhánh, trong `apps/web/tests/e2e/full-us2-management.spec.ts` (toàn hệ thống) + `stub-branches.spec.ts` (TC-21)
- [X] T052 [P] [US2] E2E chuyển vai trò/tổ chức, menu đúng 4 nhóm, trong `apps/web/tests/e2e/full-us2-management.spec.ts` (toàn hệ thống) + `stub-role.spec.ts` (TC-22)
- [X] T053 [P] [US2] E2E tài khoản tên đăng nhập: mã kích hoạt 72 giờ, dùng một lần, bắt buộc đặt mật khẩu, trong `apps/web/tests/e2e/full-us2-management.spec.ts` (toàn hệ thống) + `stub-staff.spec.ts` (TC-27)
- [X] T054 [P] [US2] Integration leo thang quyền: QL CN gán Chủ TT/chi nhánh khác bị từ chối; FR-010a với người có vai trò ở CN khác hoặc tổ chức khác; không vô hiệu hóa Chủ TT cuối cùng, trong `apps/api/tests/integration/tenancy/role-assignment.test.ts` (TC-06, TC-10, TC-18)
- [X] T055 [P] [US2] Unit cơ chế quyền theo đối tượng: vai trò Phụ huynh không truy cập đối tượng nào khi chưa có nguồn quyền xác minh; thu hồi có hiệu lực ngay, trong `apps/api/tests/unit/authz/subject-access.test.ts` (TC-41, TC-46, FR-008a)
- [X] T056 [P] [US2] Integration QL CN bị bắt buộc MFA trước khi dùng quyền quản trị, trong `apps/api/tests/integration/identity/mfa-enforcement.test.ts` (TC-28 phần US2)

### Triển khai

- [X] T057 [US2] CRUD chi nhánh (`branches.name`, `branches.status`, `branches.version` khóa lạc quan) theo contracts/api-v1.md §3, trong `apps/api/src/modules/tenancy/application/branches.ts` (FR-004, FR-005)
- [X] T058 [US2] Thành viên và vai trò (`memberships.status`, `role_assignments.role`, `role_assignments.branch_id`, `role_assignments.revoked_at`), FR-010/FR-010a/FR-020 trong transaction SERIALIZABLE, trong `apps/api/src/modules/tenancy/application/members.ts`
- [X] T059 [US2] Tài khoản tên đăng nhập (`users.username`; mã kích hoạt `invitations.kind = username_activation`, hạn 72 giờ), phiếu kích hoạt hiển thị một lần, trong `apps/api/src/modules/tenancy/application/username-accounts.ts` (FR-011, R-07)
- [X] T060 [US2] `POST /session/context`: chọn tổ chức/vai trò, xoay vòng token, tính lại thời hạn phiên (FR-017), trong `apps/api/src/modules/identity/application/switch-context.ts` (FR-019)
- [X] T061 [P] [US2] Màn hình web: chi nhánh, nhân sự, mời, tạo tài khoản tên đăng nhập + phiếu kích hoạt in được, chọn vai trò, trạng thái "đang chờ trung tâm xác nhận" cho phụ huynh, trong `apps/web/app/(app)/manager/` và `apps/web/app/(app)/parent/`

**Checkpoint**: TC-06, TC-10, TC-18, TC-21, TC-22, TC-27, TC-41, TC-46 xanh.

---

## Phase 5: User Story 3 — Tách biệt dữ liệu tổ chức, chi nhánh, người dùng (P1)

**Goal**: Bộ kiểm thử isolation toàn diện trên mọi kênh của 001.
**Independent Test**: `pnpm test:isolation` xanh với 2 tổ chức × 2 chi nhánh × đủ vai trò.

- [X] T062 [US3] Registry route (`resource`, fixture) cho mọi endpoint tenant + bộ sinh test truy cập chéo tổ chức **và** chi nhánh, trong `apps/api/tests/isolation/route-matrix.test.ts` (TC-04, TC-17, SC-003)
- [X] T063 [P] [US3] Test giả mạo ngữ cảnh trên toàn bộ registry: chèn `organizationId` vào header/body/query; ID của tổ chức khác, trong `apps/api/tests/isolation/forged-context.test.ts` (TC-44)
- [X] T064 [P] [US3] Test kênh tệp, xuất dữ liệu, log, job (FR-021a kênh 3, 4, 8, 10), trong `apps/api/tests/isolation/channels.test.ts` (TC-23, TC-30)
- [X] T065 [US3] Fixture dữ liệu giả lập 2 tổ chức cho test isolation (có cờ `organizations.is_synthetic`), trong `apps/api/tests/support/fixtures/two-orgs.ts`

**Checkpoint**: SC-003, SC-010 đạt.

---

## Phase 6: User Story 4 — Vòng đời tài khoản và phiên (P2)

**Goal**: Quên mật khẩu (email), vô hiệu hóa/kích hoạt lại, danh sách phiên, mô hình phiên, cảnh báo thiết bị mới, thông báo bảo mật, mở khóa.
**Independent Test**: TC-07, TC-08, TC-29, TC-35, TC-49, TC-51.

### Tests trước

- [X] T066 [P] [US4] Integration vô hiệu hóa → thu hồi phiên ở request kế tiếp, trong `apps/api/tests/integration/tenancy/role-assignment.test.ts` (mục deactivation) (TC-07, SC-004)
- [X] T067 [P] [US4] Integration quên mật khẩu qua email: phản hồi giống nhau, liên kết một lần 30 phút, thu hồi phiên, trong `apps/api/tests/integration/identity/account-lifecycle.test.ts` (TC-08)
- [X] T068 [P] [US4] Integration mô hình phiên: bảng FR-017 theo vai trò; "ghi nhớ thiết bị" chỉ cho GV/CG/PH; mức chặt nhất khi nhiều vai trò; access token 15 phút; refresh token dùng một lần + reuse → thu hồi; cửa sổ race 10 giây cùng thiết bị; danh sách nguyên nhân thu hồi; xác thực lại 15 phút; kiểm tra không token nào nằm trong storage JS (đồng hồ tiêm), trong `apps/api/tests/integration/identity/auth-flow.test.ts` + `account-lifecycle.test.ts` và `apps/web/tests/e2e/full-us4-session.spec.ts` (TC-29, TC-51)
- [X] T069 [P] [US4] E2E danh sách phiên, đăng xuất từng phiên/tất cả phiên khác, trong `apps/web/tests/e2e/full-us4-session.spec.ts` + `stub-profile.spec.ts` (TC-35)
- [X] T070 [P] [US4] Integration thông báo bảo mật cho từng sự kiện FR-016b + thiết bị mới FR-016a, trong `apps/api/tests/integration/identity/account-lifecycle.test.ts` (TC-32, TC-49)
- [X] T071 [P] [US4] Integration khóa tài khoản từ nhiều nguồn, chủ tài khoản vẫn vào được từ thiết bị đã biết hoặc mở khóa qua email, trong `apps/api/tests/integration/identity/account-lifecycle.test.ts` + `throttle.test.ts` (TC-09, TC-50)

### Triển khai

- [X] T072 [US4] Quên/đặt lại mật khẩu qua email (`credential_tokens.kind = email_reset`, `credential_tokens.expires_at`), FR-013d, trong `apps/api/src/modules/identity/application/password-reset.ts` (FR-013a(a))
- [X] T073 [US4] Vô hiệu hóa/kích hoạt lại thành viên + thu hồi phiên, trong `apps/api/src/modules/tenancy/application/deactivate.ts` (FR-015)
- [X] T074 [US4] Chính sách phiên: tính `sessions.idle_timeout_seconds`, `sessions.absolute_expires_at`, `sessions.remember_device` (data-model.md) theo bảng FR-017; QT SaaS 1 giờ/8 giờ; ghi đè theo tổ chức (`organizations.session_policy`, chỉ được rút ngắn); tắt "ghi nhớ" theo tổ chức, trong `apps/api/src/modules/identity/domain/session-policy.ts` (FR-017)
- [X] T075 [US4] Xác thực lại (`sessions.last_auth_at`; MFA với vai trò bắt buộc) cho danh sách thao tác nhạy cảm FR-017, trong `apps/api/src/modules/identity/application/reauth.ts`
- [X] T076 [US4] Thiết bị mới (`known_devices.device_id_hash`) + `notifySecurityEvent` (`security_notifications.event_type`) + mẫu email, trong `apps/api/src/modules/identity/application/security-notifications.ts` (FR-016a, FR-016b)
- [X] T077 [US4] Mở khóa qua email (`credential_tokens.kind = email_unlock`), đăng nhập từ thiết bị đã biết khi tài khoản bị khóa, trong `apps/api/src/modules/identity/application/unlock.ts` (FR-018)
- [X] T078 [P] [US4] Màn hình web: quên mật khẩu, đặt lại, trang Cá nhân (phiên, MFA tự bật, email, thông báo bảo mật), ô "Đây là thiết bị cá nhân của tôi", trong `apps/web/app/(auth)/` và `apps/web/app/(app)/profile/`

**Checkpoint**: TC-07, TC-08, TC-09, TC-29, TC-32, TC-35, TC-49, TC-50, TC-51 xanh .

---

## Phase 7: User Story 5 — Nhật ký kiểm toán và xuất dữ liệu (P2)

**Goal**: Xem/lọc/xuất nhật ký, kiểm tra toàn vẹn chuỗi hash, xuất dữ liệu quản trị.
**Independent Test**: TC-24, TC-31, TC-36, TC-54.

### Tests trước

- [X] T079 [P] [US5] Integration xem/lọc nhật ký, QL CN chỉ thấy CN mình, không có chức năng sửa/xóa, trong `apps/api/tests/integration/audit/audit-view.test.ts` (TC-36)
- [X] T080 [P] [US5] Security sửa trực tiếp bản ghi bằng role vận hành → job kiểm tra toàn vẹn phát hiện + cảnh báo, trong `apps/api/tests/integration/audit/audit-integrity.test.ts` (TC-54, FR-028a)
- [X] T081 [P] [US5] Integration xuất dữ liệu quản trị CSV/XLSX: chỉ Chủ TT, xác thực lại, chống chèn công thức, tệp 24 giờ chỉ người yêu cầu tải, liên kết 5 phút, trong `apps/api/tests/integration/platform/export.test.ts` (TC-24, TC-31, TC-52)

### Triển khai

- [X] T082 [US5] Truy vấn nhật ký theo bộ lọc, phân trang cursor, theo data-model.md `audit_events.branch_id` cho QL CN, trong `apps/api/src/modules/audit/application/query.ts`
- [X] T083 [US5] Job kiểm tra chuỗi hash hằng ngày + `audit_anchors` + ghi anchor vào log vận hành, trong `apps/api/src/modules/audit/jobs/verify-chain.ts` (R-29)
- [X] T084 [US5] Khung `registerExporter` + exporter `org_admin`, `audit_events` (CSV UTF-8 BOM, XLSX bằng exceljs, chống chèn công thức; `data_exports.status`, `data_exports.expires_at`), trong `apps/api/src/modules/platform/export/` (FR-039, R-15)
- [X] T085 [US5] Tải tệp qua URL ký ≤ 5 phút sau `assertCan`, tệp xuất chỉ người yêu cầu, trong `apps/api/src/modules/platform/files/download.ts` (FR-031)
- [X] T086 [P] [US5] Màn hình web: nhật ký kiểm toán (lọc), xuất dữ liệu (trạng thái job, tải về), trong `apps/web/app/(app)/manager/settings/`

**Checkpoint**: TC-24, TC-31, TC-36, TC-52, TC-54 xanh.

---

## Phase 8: User Story 7 — Khôi phục tài khoản an toàn (P2)

**Goal**: C1 tự phục vụ (mã khôi phục, thiết bị thứ hai); C2 tổ chức hỗ trợ cho tài khoản thường một tổ chức; phòng ngừa + thay thế tài khoản thay cho C3 (chưa kích hoạt).
**Independent Test**: TC-33, TC-34, TC-47, TC-48.

### Tests trước

- [X] T087 [P] [US7] Integration C1: mã khôi phục tài khoản (5 mã, một lần, nhắc khi ≤ 2), mã khôi phục MFA, thiết bị xác thực thứ hai, giới hạn thử sai không phá mã, trong `apps/api/tests/integration/identity/recovery.test.ts` (TC-47)
- [X] T088 [P] [US7] Integration C2: chỉ tài khoản một tổ chức và không có vai trò bắt buộc MFA; người xác minh ≠ chủ tài khoản; chỉ `in_person`; biên bản không lưu số/ảnh giấy tờ; mã 24 giờ; thu hồi phiên, trong `apps/api/tests/integration/identity/recovery.test.ts` (TC-34, TC-48)
- [X] T089 [P] [US7] Integration phòng ngừa + thay thế tài khoản: tài khoản đặc quyền/nhiều tổ chức thiếu ≥ 2 phương thức bị chặn quyền quản trị; C2 với tài khoản nhiều tổ chức/quản trị bị từ chối; thay thế tài khoản (vô hiệu cũ, cấp mới, chuyển quyền Chủ TT, audit liên kết); không có endpoint C3; QT SaaS không có chức năng đặt lại, trong `apps/api/tests/integration/identity/recovery.test.ts` (TC-33)

### Triển khai

- [X] T090 [US7] Mã khôi phục tài khoản (data-model.md `account_recovery_codes.code_hash`, bộ 5 mã), in trên phiếu kích hoạt, `POST /auth/recovery/account-code`, `POST /me/account-recovery-codes`, trong `apps/api/src/modules/identity/application/recovery/account-codes.ts` (FR-013a)
- [X] T091 [US7] Khôi phục C2 (data-model.md: `recovery_requests.subject_user_id`, `recovery_requests.status`, `recovery_requests.reset_code_hash`, `recovery_requests.expires_at`; `recovery_verifications.verifier_user_id`, `recovery_verifications.method`, `recovery_verifications.id_document_type`), `POST /recovery-requests`, `POST /auth/recovery/complete` (FR-013b, FR-013d), trong `apps/api/src/modules/identity/application/recovery/org-assisted.ts`
- [X] T092 [US7] Thay thế tài khoản (data-model.md `account_replacements.old_membership_id`, `account_replacements.new_membership_id`), `POST /members/{id}/replace`: thu hồi mọi session cũ, tài khoản mới không có vai trò (gán lại sau xác minh; owner chỉ do Chủ TT khác), không chuyển quyền khi tổ chức chỉ có 1 Chủ TT, audit liên kết cũ – mới, trong `apps/api/src/modules/tenancy/application/replace-account.ts` (FR-013c(b), FR-020)
- [X] T093 [US7] Quy tắc phòng ngừa FR-013c(a), FR-013e (tài khoản thứ hai tổ chức cần email xác minh hoặc thiết bị + mã khôi phục; cảnh báo tổ chức chỉ có 1 Chủ TT; cấu hình bắt buộc ≥ 2 Chủ TT chờ D-24a, mặc định tắt) + cờ `recovery_c3` (tắt), trong `apps/api/src/modules/identity/domain/recovery-policy.ts`
- [X] T094 [P] [US7] Màn hình web: khôi phục bằng mã, quản lý thiết bị xác thực và mã khôi phục, C2 (form biên bản xác minh), thay thế tài khoản, cảnh báo thiếu phương thức dự phòng, trong `apps/web/app/(auth)/recovery/`, `apps/web/app/(app)/profile/` và `apps/web/app/(app)/manager/recovery/`
- [X] T095 [US7] Runbook `infra/runbooks/account-recovery.md` (quy trình C2 gặp trực tiếp, thay thế tài khoản; mẫu biên bản chờ luật sư NB-03)

**Checkpoint**: TC-33, TC-34, TC-47, TC-48 xanh; SC-009 đo trong pilot.

---

## Phase 9: User Story 6 — Thông tin tổ chức và module (P3)

**Goal**: Chủ TT sửa thông tin và logo; QT SaaS bật/tắt module.
**Independent Test**: TC-16, TC-37, TC-53.

- [X] T096 [P] [US6] Tests trước: cập nhật tổ chức (audit trước/sau), module tắt → API từ chối và menu ẩn, tải logo giả mạo/SVG/quá cỡ/có metadata, trong `apps/api/tests/integration/tenancy/org-settings.test.ts` (TC-16, TC-37, TC-53)
- [X] T097 [US6] `PATCH /org` (`organizations.version`) và `PUT /platform/organizations/{id}/modules/{key}` (`module_settings.module_key`) + kiểm tra module ở mọi route thuộc module, trong `apps/api/src/modules/tenancy/application/org-settings.ts` (FR-002, FR-003)
- [X] T098 [US6] Kiểm tra tệp tải lên (magic bytes `file-type`, danh sách trắng theo `file_objects.purpose`, giới hạn kích thước, mã hóa lại bằng `sharp`) trong `apps/api/src/modules/platform/files/upload.ts` (FR-031a, R-30)
- [X] T099 [P] [US6] Màn hình web: thông tin tổ chức, logo, danh sách module (chỉ xem với Chủ TT; bật/tắt với QT SaaS), trong `apps/web/app/(app)/manager/settings/` và `apps/web/app/(platform)/`

---

## Phase 10: Polish, vận hành và các yêu cầu xuyên suốt

- [X] T100 [P] Seed dữ liệu giả lập 2 tổ chức (cờ `organizations.is_synthetic`), từ chối chạy khi `APP_ENV=production`, trong `apps/api/src/db/seed/synthetic.ts` + test `apps/api/tests/integration/seed.test.ts` (FR-038, TC-40)
- [X] T101 [P] Test bảo mật tổng hợp: quét log/audit tìm bí mật và dữ liệu nhạy cảm sau bộ test; ID không tuần tự; URL/báo lỗi không chứa dữ liệu nhạy cảm, trong `apps/api/tests/security/leak-scan.test.ts` (TC-12, TC-39)
- [X] T102 [P] E2E accessibility + trạng thái tải/rỗng/lỗi mọi màn hình 001 (axe), trong axe trong mọi `apps/web/tests/e2e/stub-*.spec.ts` và `full-*.spec.ts` (TC-15, TC-02)
- [X] T103 [P] Compose production (`infra/compose/prod.yml`: caddy, web, api, worker, postgres, pgbackrest) + pgBackRest mã hóa, WAL `archive_timeout=60s`, giữ 35 ngày; TLS qua Caddy, mã hóa đĩa/DB/object storage (FR-030, FR-033, R-18)
- [X] T104 Runbook + diễn tập khôi phục đo RTO ≤ 4 giờ, RPO ≤ 15 phút, trong `infra/runbooks/backup-restore.md` và script `infra/scripts/restore-drill.sh` (TC-13, TC-55, SC-008)
- [X] T105 [P] Runbook triển khai/rollback + CI migration up → down → up, trong `infra/runbooks/deploy-rollback.md` (TC-26)
- [X] T106 [P] Runbook sự cố (thông báo founder ≤ 1 giờ; các bước cô lập) + lệnh CLI có audit để thu hồi toàn bộ phiên của một tổ chức/tài khoản, trong `infra/runbooks/incident.md` và `apps/api/src/modules/identity/cli/revoke-sessions.ts` (FR-035a)
- [X] T107 [P] Runbook xoay vòng bí mật (khóa MFA có phiên bản, mật khẩu DB), trong `infra/runbooks/secrets-rotation.md` (FR-035b)
- [X] T108 [P] Job cảnh báo lỗi (tỷ lệ lỗi > ngưỡng → email founder) trong `apps/api/src/modules/platform/jobs/error-alert.ts` + test (FR-035, TC-25)
- [ ] T109 Diễn tập phản ứng sự cố (tabletop) và lưu biên bản ở `docs/operations/incident-tabletop-001.md` (TC-55)
- [X] T110 [P] Quét bí mật trong image Docker, quét lỗ hổng, kiểm tra header bảo mật trong CI, trong `.github/workflows/ci.yml` (TC-56)
- [X] T111 Cập nhật `threat-model.md`, `docs/architecture/architecture-proposal.md`, `quickstart.md` theo thực tế triển khai (FR-035d); ghi giới hạn còn tồn tại (DoD 8, 9)
- [X] T112 [P] Đo hiệu năng trang đăng nhập và trang chủ vai trò trên khung hình Android tầm trung, giả lập mạng 4G và CPU chậm, mục tiêu < 3 giây, trong `apps/web/tests/perf/home-load.spec.ts` (SC-007)
- [X] T113 [P] Test danh mục hành động audit: mọi hành động trong FR-026 đều có ít nhất một test xác nhận được ghi nhật ký, trong `apps/api/tests/integration/audit/action-catalog.test.ts` (SC-005)
- [ ] T114 Buổi kiểm thử UX có kịch bản với dữ liệu giả lập (Chủ TT kích hoạt, thiết lập 7 chi nhánh, giáo viên/phụ huynh đăng nhập lần đầu), ghi kết quả ở `docs/operations/ux-test-001.md` (SC-001, SC-002, SC-006)
- [ ] T115 Chạy toàn bộ quickstart.md, báo cáo kết quả test **thực tế** (kể cả thất bại), demo US1–US3 cho founder bằng dữ liệu giả lập (DoD 3, 10)

**Bổ sung theo quyết định founder 2026-12-03** (xem `acceptance-report.md`):

- [X] T116 [US2] Tên đăng nhập 6–32 ký tự, hệ thống tự sinh, trùng thì thử lại âm thầm, giới hạn 30/10 phút (CHK005, CHK007; migration 0011) — `tests/integration/tenancy/username.test.ts`
- [X] T117 [US7] Mã khôi phục MFA: nhắc khi còn ≤ 2, hết mã thì tạo bộ mới sau khi xác thực lại (CHK015) — `tests/integration/identity/mfa-recovery-codes.test.ts`
- [X] T118 Audit CLI đặc quyền kèm danh tính người vận hành, kiểm tra đầu vào (CHK037) — `tests/security/privileged-cli.test.ts`
- [X] T119 Vòng khóa MFA/job có phiên bản, CLI `ops:reencrypt-mfa`, diễn tập xoay khóa bằng khóa giả lập (CHK043) — `tests/security/key-rotation.test.ts`
- [X] T120 Sửa các phát hiện của review bảo mật độc lập H1, M1, M2, L1, L2, L4, L5, L7 (migration 0012, 0013) — `tests/security/{throttle-concurrency,mfa-pending-routes,refresh-race,review-hardening}.test.ts`
- [X] T121 Vá advisory dependency (override), gỡ gói không dùng, vá OS và gỡ npm khỏi image runtime (Trivy xanh)
- [ ] T122 [US7] Kiểm lại điều kiện đủ của C2 tại thời điểm dùng mã; vô hiệu mã khi điều kiện khôi phục không còn hợp lệ, gồm khi người dùng tự đổi mật khẩu hoặc MFA (review L3) — ưu tiên đợt hardening gần nhất; bắt buộc trước pilot dữ liệu thật (founder 2026-12-03)
- [ ] T123 Quyền tối thiểu với `users.password_hash`: phân quyền theo cột hoặc cơ chế truy cập thông tin xác thực riêng (review L6) — bắt buộc trước dữ liệu thật (founder 2026-12-03)
- [ ] T124 Vô hiệu hóa tài khoản toàn hệ thống phải thu hồi các phiên hiện tại; kiểm `users.status` khi xác thực và refresh (review L8) — xử lý trước khi chức năng vô hiệu hóa được sử dụng (founder 2026-12-03)
- [X] T125 Giới hạn lượt thử khi đổi mật khẩu và tắt MFA (re-review N1) — `tests/security/throttle-concurrency.test.ts`
- [X] T126 Regression test gửi đồng thời mã C1, C2 và mã kích hoạt theo PoC của reviewer (40 yêu cầu song song: tối đa 5 được kiểm; mã đúng bị từ chối khi đang khóa và vẫn dùng được sau khi hết khóa) — `tests/security/throttle-concurrency.test.ts`

---

## Dependencies & Execution Order

### Phase Dependencies

- Phase 1 (Setup) → Phase 2 (Foundational) → các phase user story → Phase 10.
- **Phase 2 chặn mọi story.** Trong Phase 2: T020–T024 (migration) trước T026–T030; các test T012–T018 viết trước và phải đỏ.

### User Story Dependencies

- **US1** (P1): chỉ cần Phase 2.
- **US2** (P1): cần US1 (đã có tổ chức + Chủ TT).
- **US3** (P1): cần US1 + US2 (đủ endpoint để sinh ma trận); chạy lại mỗi khi thêm endpoint.
- **US4** (P2): cần US1.
- **US5** (P2): cần US1, US2 (có sự kiện để xem/xuất).
- **US7** (P2): cần US2 (tài khoản tên đăng nhập, nhiều tổ chức) + US4 (thông báo bảo mật, thu hồi phiên).
- **US6** (P3): cần US1.

### Within Each User Story

Test trước (đỏ) → domain/model → application/service → endpoint → UI → audit/đăng ký sự kiện → test xanh.

### Parallel Opportunities

- Phase 1: T002–T010 song song.
- Phase 2: T012–T018 song song; sau migration, T028–T033 song song.
- Sau Phase 2: US1 trước. Sau US1: US2, US4, US6 có thể giao cho các agent khác nhau. Mỗi agent chỉ sửa module của mình (`tenancy`, `identity`, `platform`) và **không** đổi contract chung khi chưa có plan duyệt (CLAUDE.md).

## Parallel Example: Phase 2 tests

```bash
# Có thể giao cho 3 agent song song (khác tệp, không phụ thuộc nhau):
# Agent A: T012 + T013 (catalog, RLS fail-closed)
# Agent B: T014 + T015 (tenant context API + jobs)
# Agent C: T016 + T017 + T018 (policy matrix, CSRF, audit core)
```

## Implementation Strategy

### MVP của feature (đủ để demo US1–US3)

1. Phase 1 → Phase 2 → US1 → US2 → US3.
2. **Dừng lại và kiểm chứng:** `test:isolation` xanh, demo US1–US3 bằng dữ liệu giả lập.

### Tăng dần

3. US4, US5.
4. US7.
5. US6.
6. Phase 10 → DoD → báo cáo test thực tế.

## Notes

- Mỗi task xong → commit nhỏ, có mã task/FR/TC trong commit message (tiếng Anh).
- Không đánh dấu task hoàn thành nếu test liên quan chưa thực sự chạy xanh.
- Cấu hình chờ quyết định (D-24a: bắt buộc ≥ 2 Chủ TT) được triển khai dạng cờ, mặc định theo đề xuất.
