# Data Model — 001 Foundation: Auth, Tenancy

**Ngày:** 2026-12-01, cập nhật 2026-12-02 · Nguồn: [spec.md](./spec.md) (Key Entities, FR), [research.md](./research.md)

Quy ước:
- Tên bảng và cột dùng tiếng Anh, `snake_case`. Khóa chính `id uuid` (UUIDv7, sinh ở ứng dụng).
- Thời gian dùng `timestamptz` (UTC). Mọi bảng có `created_at`; bảng sửa được có `updated_at`.
- **RLS**: các bảng ghi "RLS tenant" bật `ENABLE` + `FORCE ROW LEVEL SECURITY` với policy
  `organization_id = current_setting('app.org_id', true)::uuid` cho cả `USING` và `WITH CHECK`
  (D-15 ✅). Chủ sở hữu bảng là role `app_owner` (NOLOGIN); role ứng dụng không sở hữu bảng (§3).
- Module sở hữu ghi trong ngoặc. Module khác chỉ truy cập qua interface công khai.

---

## 1. Sơ đồ quan hệ

```mermaid
erDiagram
  organizations ||--o{ branches : has
  organizations ||--o{ memberships : has
  organizations ||--o{ module_settings : configures
  organizations ||--o{ invitations : issues
  organizations ||--o{ audit_events : records
  organizations ||--o{ file_objects : owns
  organizations ||--o{ data_exports : owns
  users ||--o{ memberships : holds
  users ||--o{ sessions : has
  users ||--o{ mfa_recovery_codes : has
  users ||--o{ credential_tokens : has
  users ||--o| platform_admins : "may be"
  users ||--o{ known_devices : uses
  users ||--o{ account_recovery_codes : has
  users ||--o{ recovery_requests : subject
  recovery_requests ||--o{ recovery_verifications : verified_by
  users ||--o{ mfa_factors : has
  sessions ||--o{ refresh_tokens : issues
  memberships ||--o| account_replacements : replaced_by
  users ||--o{ security_notifications : receives
  memberships ||--o{ role_assignments : grants
  branches ||--o{ role_assignments : "scopes (nullable)"
  data_exports }o--|| file_objects : produces
```

## 2. Bảng

### 2.1 `organizations` (tenancy) — không bật RLS tenant; truy cập qua policy riêng

| Cột | Kiểu | Ràng buộc / ghi chú |
|---|---|---|
| id | uuid | PK |
| name | text | 1–200 ký tự, bắt buộc |
| display_name | text | hiển thị, mặc định = name |
| contact_email | citext | tùy chọn |
| contact_phone | text | tùy chọn, định dạng VN |
| address | text | tùy chọn |
| timezone | text | mặc định `Asia/Ho_Chi_Minh` |
| logo_file_id | uuid | FK → file_objects, tùy chọn |
| status | enum `org_status` | `active` \| `suspended` |
| is_synthetic | boolean | true cho dữ liệu giả lập (R-26) |
| session_policy | jsonb | ghi đè thời hạn tuyệt đối theo vai trò, phải ≤ trần FR-017; mặc định `{}` |
| version | int | khóa lạc quan |
| created_at, updated_at | timestamptz | |

Policy: `app_user` chỉ thấy dòng có `id = app.org_id`. `app_platform` thấy mọi dòng (chỉ dữ liệu quản trị).
Chuyển trạng thái: `active ⇄ suspended` (chỉ QT SaaS). Khi `suspended`, mọi phiên có `active_organization_id` là tổ chức này bị từ chối.

### 2.2 `branches` (tenancy) — RLS tenant

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| id | uuid | PK |
| organization_id | uuid | FK, NOT NULL |
| name | text | 1–200 ký tự; UNIQUE `(organization_id, lower(name))` |
| address, phone | text | tùy chọn |
| status | enum `branch_status` | `active` \| `inactive` |
| version | int | khóa lạc quan |
| created_at, updated_at | timestamptz | |

Chuyển trạng thái: `active → inactive` (Chủ TT); `inactive → active` (Chủ TT). Khi `inactive`, không thể tạo role_assignment mới với branch này (FR-004).

### 2.3 `users` (identity) — danh tính toàn cục

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| id | uuid | PK |
| email | citext | UNIQUE, nullable |
| username | citext | UNIQUE, nullable; `^[a-z0-9._-]{6,32}$` (migration 0011); do hệ thống sinh, dạng `ph.482731` |
| display_name | text | 1–120 ký tự |
| password_hash | text | nullable cho tới khi kích hoạt; chứa tham số argon2id |
| password_changed_at | timestamptz | |
| mfa_enabled | boolean | |
| (MFA) | — | chuyển sang bảng `mfa_factors` (§2.9a), tối đa 2 thiết bị |
| status | enum `user_status` | `active` \| `disabled_global` (chỉ QT SaaS, cho sự cố) |
| created_at, updated_at | timestamptz | |

CHECK: `email IS NOT NULL OR username IS NOT NULL`.
Policy RLS: thấy dòng khi `id = app.user_id` **hoặc** tồn tại membership trong `app.org_id`. Tra cứu khi đăng nhập dùng hàm `SECURITY DEFINER auth_lookup_credentials(identifier citext)`; hàm chỉ trả `id, password_hash, mfa_enabled, status`.

### 2.4 `platform_admins` (identity)

`user_id uuid PK FK`, `created_at`, `created_by`. Chỉ `app_platform` và migrator truy cập.

### 2.5 `memberships` (tenancy) — RLS tenant

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| id | uuid | PK |
| organization_id | uuid | FK |
| user_id | uuid | FK; UNIQUE `(organization_id, user_id)` |
| status | enum `membership_status` | `invited` \| `active` \| `deactivated` |
| invited_by | uuid | FK users |
| activated_at, deactivated_at | timestamptz | |
| deactivated_by | uuid | |
| deactivation_reason | text | tùy chọn |
| created_at, updated_at | timestamptz | |

Chuyển trạng thái: `invited → active` (kích hoạt), `active → deactivated` (FR-015, thu hồi phiên), `deactivated → active` (kích hoạt lại, giữ lịch sử, không tạo bản sao).
Bất biến FR-020: mỗi tổ chức luôn có ≥ 1 membership `active` có role `owner` đang hiệu lực. Bất biến này được kiểm ở application service trong transaction `SERIALIZABLE`, có thêm deferred constraint trigger.

### 2.6 `role_assignments` (tenancy) — RLS tenant

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| id | uuid | PK |
| organization_id | uuid | FK |
| membership_id | uuid | FK |
| role | enum `org_role` | `owner`, `branch_manager`, `specialist`, `teacher`, `parent`, `admin_staff` |
| branch_id | uuid | FK branches, nullable (NULL = toàn tổ chức) |
| granted_by | uuid | |
| granted_at | timestamptz | |
| revoked_at, revoked_by | | nullable |

CHECK phạm vi hợp lệ (R-10): `owner` ⇒ branch_id NULL; `branch_manager`, `teacher` ⇒ branch_id NOT NULL.
UNIQUE một phần `(membership_id, role, coalesce(branch_id, '00000000-…'))` WHERE `revoked_at IS NULL`.
Thu hồi là cập nhật `revoked_at`, không xóa dòng, để giữ lịch sử.

### 2.7 `invitations` (tenancy) — RLS tenant

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| id | uuid | PK |
| organization_id | uuid | |
| kind | enum | `email_invite` \| `username_activation` |
| email | citext | cho `email_invite` |
| user_id | uuid | user đã tạo sẵn (username) hoặc khớp email |
| intended_roles | jsonb | `[{role, branchId}]`, được kiểm tra theo FR-010 lúc tạo **và** lúc kích hoạt |
| token_hash | bytea | SHA-256 |
| expires_at | timestamptz | email 7 ngày; username 72 giờ |
| used_at, revoked_at | timestamptz | |
| created_by | uuid | |

Chỉ lời mời mới nhất còn hiệu lực cho mỗi `(organization_id, email|user_id)`: tạo lời mời mới sẽ thu hồi các lời mời cũ.

### 2.8 `credential_tokens` (identity)

Token dùng một lần: `id, user_id, kind (email_reset|email_unlock|email_verify), token_hash, target_email (chỉ cho `email_verify`: địa chỉ mới chờ xác nhận, chữ thường), issued_in_organization_id (nullable, chỉ để truy vết; bảng thuộc loại **user**, không phải tenant), created_by, expires_at (30 phút), used_at`. Mã đặt lại C2 nằm ở `recovery_requests.reset_code_hash` (24 giờ), không ở bảng này. Dùng một lần. Mọi token còn hạn bị vô hiệu khi đổi mật khẩu.

### 2.9a `mfa_factors` (identity)

`id, user_id, label (1–40 ký tự), secret_enc (AES-256-GCM), key_version, last_used_step, created_at, last_used_at, deleted_at, confirmed_at` (`confirmed_at` NULL = đang thiết lập, chưa dùng được; chỉ thiết bị đã xác nhận bằng mã hợp lệ mới tính). Tối đa 2 dòng chưa xóa cho mỗi `user_id` (kiểm tra trong service + unique một phần theo vị trí).

### 2.9 `mfa_recovery_codes` (identity)

`id, user_id, code_hash, used_at, created_at`. Tạo lại bộ mới thì vô hiệu toàn bộ bộ cũ.

### 2.10 `sessions` (identity)

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid | PK |
| user_id | uuid | FK |
| access_token_hash | bytea | UNIQUE, SHA-256 của access token hiện hành (hết hạn sau 15 phút) |
| access_expires_at | timestamptz | |
| refresh_family_id | uuid | họ refresh token của session |
| active_organization_id | uuid | nullable (QT SaaS ở ngữ cảnh nền tảng) |
| active_role | text | nullable |
| mfa_verified_at | timestamptz | nullable; bắt buộc với vai trò cần MFA |
| last_auth_at | timestamptz | phục vụ xác thực lại |
| created_at, last_seen_at | timestamptz | |
| idle_timeout_seconds | int | tính theo FR-017 (ngắn nhất), cập nhật khi đổi ngữ cảnh |
| absolute_expires_at | timestamptz | |
| device_id_hash | bytea | từ cookie thiết bị |
| user_agent_summary | text | đã rút gọn (R-27) |
| ip_address | inet | phục vụ bảo mật; lưu 90 ngày sau khi phiên hết hạn |
| revoked_at | timestamptz | |
| remember_device | boolean | phiên "ghi nhớ thiết bị" (FR-017) |
| revoked_reason | enum | `logout`, `user_revoked`, `password_changed`, `password_reset`, `deactivated`, `role_revoked`, `mfa_reset`, `mfa_factor_removed`, `risk_lockout`, `org_suspended`, `token_reuse`, `device_lost`, `incident` |

Hợp lệ khi: `revoked_at IS NULL AND now() < absolute_expires_at AND now() < last_seen_at + idle_timeout_seconds`.
Truy cập chỉ qua module identity (không có `organization_id`, nên không thuộc RLS tenant). Policy: `user_id = app.user_id`, cộng hàm `SECURITY DEFINER` để tra cứu bằng token hash.

### 2.10e `refresh_tokens` (identity)

`id, session_id, family_id, token_hash (UNIQUE), parent_id, issued_at, expires_at, used_at, replaced_by_id`. Dùng một lần. Dùng lại token có `used_at` khác NULL (ngoài cửa sổ race 10 giây cho cùng thiết bị) → thu hồi session (`revoked_reason = token_reuse`).

### 2.10a `account_recovery_codes` (identity)

`id, user_id, code_hash (argon2id), used_at, batch_id, created_at`. Mỗi lần tạo bộ mới gồm 5 mã và vô hiệu bộ cũ (FR-013a).

### 2.10b `recovery_requests` (identity) — chỉ C2 (D-24)

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid | PK |
| subject_user_id | uuid | tài khoản cần khôi phục; điều kiện: chỉ thuộc 1 tổ chức và không có vai trò bắt buộc MFA (FR-013b) |
| organization_id | uuid | tổ chức hỗ trợ |
| scope | enum | `password` \| `mfa` \| `both` |
| status | enum | `verified`, `completed`, `expired` |
| reset_code_hash | bytea | mã một lần, hết hạn 24 giờ |
| expires_at | timestamptz | |
| created_at, completed_at | timestamptz | |

Thuộc loại **user** (data-model §2a); người xác minh truy cập qua module identity trong ngữ cảnh tổ chức của mình.

### 2.10c `recovery_verifications` (identity)

`id, request_id, verifier_user_id, method (in_person — duy nhất), id_document_type (chỉ loại giấy tờ, không lưu số hay ảnh), note, verified_at`. Ràng buộc: `verifier_user_id ≠ recovery_requests.subject_user_id`.

### 2.10f `account_replacements` (tenancy) — RLS tenant

`id, organization_id, old_membership_id, new_membership_id (nullable cho tới khi tài khoản mới kích hoạt), performed_by (≠ chủ tài khoản cũ/mới), reason, created_at` (FR-013c(b)). Không chuyển vai trò tự động; vai trò mới được ghi riêng ở `role_assignments` + audit.

### 2.10d `security_notifications` (identity)

`id, user_id, event_type, created_at, read_at, email_sent_at`. Policy `user_id = app.user_id`. Nội dung được dựng từ `event_type` + mẫu cố định, không lưu bí mật.

### 2.11 `known_devices` (identity)

`user_id, device_id_hash, first_seen_at, last_seen_at`. PK `(user_id, device_id_hash)`.

### 2.12 `auth_throttles` (identity)

`key_hash bytea PK`, `key_kind` (`account|source|pair|code|spray`), `failure_count`, `distinct_targets` (cho chống rải mật khẩu), `window_started_at`, `locked_until`, `lock_level`. Bảng không chứa định danh gốc (R-16).

### 2.13 `module_settings` (tenancy) — RLS tenant (đọc) / `app_platform` (ghi)

`organization_id, module_key text, enabled boolean, updated_by, updated_at`. PK `(organization_id, module_key)`.
Danh mục `module_key` khai báo trong code. Mặc định bật: `core`. Các module khác mặc định tắt.

### 2.14 `audit_events` (audit) — RLS tenant, append-only

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid | PK (UUIDv7 nên có thứ tự thời gian) |
| organization_id | uuid | nullable = sự kiện cấp nền tảng (chỉ `app_platform` đọc) |
| branch_id | uuid | nullable; dùng để lọc cho Quản lý chi nhánh |
| actor_type | enum | `user` \| `system` \| `platform_admin` |
| actor_user_id | uuid | nullable |
| action | text | danh mục cố định, ví dụ `auth.login.succeeded`, `membership.deactivated` |
| target_type, target_id | text, uuid | |
| outcome | enum | `success` \| `denied` \| `failure` |
| before, after | jsonb | đã qua danh sách trắng |
| reason | text | tùy chọn |
| ip_address | inet | |
| user_agent_summary | text | |
| request_id | text | |
| seq | bigint | tăng dần theo tổ chức (hoặc theo nền tảng khi `organization_id` NULL) |
| prev_hash, row_hash | bytea | chuỗi toàn vẹn (R-29, FR-028a) |
| created_at | timestamptz | |

Quyền: `app_user` có `INSERT, SELECT`. Trigger `BEFORE UPDATE OR DELETE` → `RAISE EXCEPTION`.
Index: `(organization_id, created_at DESC)`, `(organization_id, action, created_at DESC)`, `(organization_id, branch_id, created_at DESC)`.

### 2.14a `audit_anchors` (audit)

`organization_id (nullable), anchor_date, last_seq, last_row_hash, created_at`. Được tạo hằng ngày bởi job kiểm tra toàn vẹn.

### 2.15 `file_objects` (platform) — RLS tenant

`id, organization_id, storage_key (UNIQUE), purpose enum (org_logo|data_export|…), content_type, size_bytes, sha256, created_by, created_at, deleted_at`.

### 2.16 `data_exports` (platform) — RLS tenant

`id, organization_id, requested_by, export_key, format (csv|xlsx), status (queued|running|ready|failed|expired), file_object_id, error_code, created_at, completed_at, expires_at (+24 giờ)`.

### 2.17 `ops_error_events` (platform, không có dữ liệu tenant)

`id, occurred_at, source (api|worker|web), fingerprint, message_redacted, count`. Phục vụ cảnh báo (R-17).

## 2a. Danh mục phân loại bảng (FR-022a)

Danh mục ở `apps/api/src/db/table-registry.ts`; CI thất bại nếu có bảng chưa phân loại.

| Loại | Bảng | Policy RLS (ENABLE + FORCE) |
|---|---|---|
| tenant | branches, memberships, role_assignments, invitations, module_settings, account_replacements, file_objects, data_exports, audit_events (dòng có tổ chức) | `organization_id = app.org_id` cho `app_user`/`app_job`; `module_settings` thêm policy ghi `TO app_platform` |
| user | users, sessions, refresh_tokens, known_devices, mfa_factors, mfa_recovery_codes, account_recovery_codes, credential_tokens, security_notifications, recovery_requests, recovery_verifications | `user_id = app.user_id` (hoặc quan hệ xác minh hợp lệ với recovery_*), qua hàm `SECURITY DEFINER` hẹp cho đăng nhập/khôi phục |
| platform | organizations, platform_admins, audit_events (dòng `organization_id IS NULL`), ops_error_events, audit_anchors | `organizations`: `app_user` chỉ thấy `id = app.org_id`; `TO app_platform` đọc/ghi trường quản trị. `platform_admins`: chỉ `app_platform`. Sự kiện audit nền tảng: `TO app_platform` |
| global | (danh mục mã không chứa dữ liệu cá nhân, nếu có) | Chỉ đọc |

## 3. Role PostgreSQL và quyền (D-15 ✅, FR-022a)

| Role | Thuộc tính | Quyền |
|---|---|---|
| `app_owner` | `NOLOGIN` | Chủ sở hữu mọi bảng, hàm `SECURITY DEFINER` (có `SET search_path`) |
| `app_migrator` | LOGIN, thành viên `app_owner` | Chỉ dùng khi chạy migration (DDL). Không dùng cho ứng dụng |
| `app_user` | LOGIN, `NOBYPASSRLS`, `NOSUPERUSER`, **không** thuộc `app_owner` | DML trên bảng nghiệp vụ, chịu RLS; `audit_events`: chỉ INSERT qua hàm ghi audit + SELECT; không có quyền trên `platform_admins` |
| `app_job` | Như `app_user` | Worker; ngữ cảnh được đặt bởi `runTenantJob` (R-12); job nền tảng chỉ gọi hàm `SECURITY DEFINER` hẹp |
| `app_platform` | LOGIN, `NOBYPASSRLS` | SELECT/UPDATE `organizations`, `module_settings`; INSERT `organizations`; SELECT `v_org_admin_stats`; thao tác C3 qua hàm hẹp; **không có quyền** trên bảng nghiệp vụ tenant |

Mọi bảng tenant/user/platform: `ENABLE` + `FORCE ROW LEVEL SECURITY`, có policy cho từng role truy cập. Kiểm tra danh mục tự động (TC-45) chạy theo danh mục phân loại §2a, không dựa vào việc bảng có cột `organization_id` hay không.

## 4. Kiểm tra dữ liệu (validation) chính

| Trường | Quy tắc | FR |
|---|---|---|
| Mật khẩu | 10–128 ký tự, không thuộc danh sách phổ biến, khác tên đăng nhập/email | FR-012 |
| Tên đăng nhập | `^[a-z0-9._-]{4,32}$`, duy nhất toàn hệ thống | FR-011 |
| Tên chi nhánh | 1–200, duy nhất trong tổ chức (không phân biệt hoa thường) | FR-004 |
| Gán vai trò | phạm vi hợp lệ theo vai trò; người gán không vượt quyền (FR-010, FR-010a); chi nhánh `active` | FR-007, FR-010 |
| Phiên | thời hạn theo bảng FR-017, ghi đè tổ chức ≤ trần | FR-017 |

## 5. Migration

Thư mục `apps/api/src/db/migrations/`. Mỗi migration có `up` và `down`. **Danh mục thực tế (13 migration, 2026-12-03):**

| # | Migration | Nội dung |
|---|---|---|
| 1 | `0001_roles_and_extensions` | Hàm ngữ cảnh `app_current_org()`/`app_current_user()`, trigger `updated_at` (role tạo bằng `pnpm db:bootstrap`; không dùng `citext`, email ép chữ thường bằng CHECK) |
| 2 | `0002_identity` | users, platform_admins, credential_tokens, mfa_factors, mfa_recovery_codes, account_recovery_codes, sessions, refresh_tokens, known_devices, auth_throttles, recovery_requests, recovery_verifications, security_notifications; hàm `SECURITY DEFINER` tra cứu trước xác thực |
| 3 | `0003_tenancy` | organizations, branches, memberships, role_assignments, invitations, module_settings, account_replacements; policy RLS |
| 4 | `0004_audit` | audit_events (chuỗi hash), audit_anchors, `audit_append`, `audit_verify_chain`, trigger append-only |
| 5 | `0005_platform` | file_objects, data_exports, ops_error_events, view `v_org_admin_stats`, schema hàng đợi `pgboss` |
| 6 | `0006_account_lifecycle` | `mfa_factors.confirmed_at`; policy tạo user; tra cứu lời mời/kích hoạt/token; QT SaaS chỉ được tạo lời mời Chủ TT; thu hồi phiên theo tổ chức/thành viên; thông báo cho thành viên |
| 7 | `0007_owner_invariant` | Trigger ràng buộc trì hoãn giữ ≥ 1 Chủ TT đang hoạt động (FR-020) |
| 8 | `0008_audit_integrity` | Liệt kê chuỗi, ghi anchor hằng ngày, đối chiếu anchor (FR-028a) |
| 9 | `0009_recovery` | Hàm khôi phục C2: điều kiện một tổ chức, ghi biên bản, tra cứu và hoàn tất (FR-013b) |
| 10 | `0010_email_change` | `credential_tokens.target_email`, kiểm tra email trùng không lộ tài khoản (POST /me/email) |
| 11 | `0011_username_rules` | `users.username` 6–32 ký tự `[a-z0-9._-]` (CHK005/CHK007) |
| 12 | `0012_refresh_device` | `refresh_tokens.used_device_hash`: chỉ coi là tranh chấp khi cùng thiết bị (chống chiếm phiên khi refresh song song) |
| 13 | `0013_review_hardening` | `platform_org_has_active_owner`: chặn mời owner khi tổ chức đã có owner; thu hồi phiên thành viên bỏ qua phiên nền tảng |

CI chạy up → down → up trên DB trống (TC-26).

## 6. Đánh giá dữ liệu cá nhân của feature 001 (Hiến chương II)

| Dữ liệu | Mục đích | Ai truy cập | Lưu ở | Thời hạn (đề xuất, chốt ở 014/pháp lý) | Rời hệ thống? |
|---|---|---|---|---|---|
| Họ tên hiển thị, email/tên đăng nhập | Tài khoản, liên lạc | Người cùng tổ chức theo quyền | DB | Tới khi xóa tài khoản + thời hạn lưu trữ | Email đi qua nhà cung cấp email |
| Hash mật khẩu, secret MFA (mã hóa) | Xác thực | Chỉ hệ thống | DB | Tới khi đổi/xóa | Không |
| IP, User-Agent rút gọn | Bảo mật phiên, điều tra sự cố | Chủ TT (qua audit), founder (vận hành) | DB | Phiên: 90 ngày sau hết hạn; audit: 2 năm; log kỹ thuật: 30 ngày | Không |
| Biên bản xác minh khôi phục (loại giấy tờ, phương thức, ghi chú — không lưu số giấy tờ hay ảnh) | Khôi phục tài khoản C2 | Người xác minh, Chủ TT liên quan | DB | Theo thời hạn audit (chờ NB-03) | Không |
| Nhật ký kiểm toán | Truy vết | Chủ TT, QL chi nhánh (phạm vi) | DB | ≥ 2 năm | Không |
| Tệp xuất dữ liệu | Xuất dữ liệu (XIII) | Người yêu cầu | Object storage | 24 giờ | Người dùng tải về |

Feature 001 **không xử lý dữ liệu trẻ**.
