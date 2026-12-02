# API Contract v1 — 001 Foundation

**Ngày:** 2026-12-01, cập nhật 2026-12-02 (D-15, D-17c ⏳, D-24 ⏳, D-27)
Nguồn thật (single source of truth) khi triển khai: schema Zod trong `packages/contracts/src/v1/`. Từ đó
sinh OpenAPI 3.1 tại `packages/contracts/openapi.json`. Bảng dưới đây là contract đã chốt ở mức plan.

## Quy ước chung

- Base path `/api/v1`, cùng origin với web. JSON UTF-8.
- **Xác thực:** cookie phiên (R-05). Mọi request thay đổi dữ liệu phải có header `X-CSRF-Token` và `Origin` hợp lệ.
- **Ngữ cảnh (FR-022b):** tổ chức và vai trò **chỉ** lấy từ phiên phía máy chủ (đổi qua `POST /session/context`). Không endpoint tenant nào nhận định danh tổ chức từ client. Nếu body/query/header có trường `organizationId`/`orgId` khác ngữ cảnh phiên → `403 tenant_context_mismatch` + audit `tenant.context_rejected`. Phiên không có ngữ cảnh hợp lệ → `403 tenant_context_required`.
- **Lỗi:** `application/problem+json` theo RFC 9457:

  | Mã HTTP | Khi nào |
  |---|---|
  | `400` | Lỗi validation, kèm `errors[]` theo từng trường, không lặp lại giá trị nhạy cảm |
  | `401` | Chưa đăng nhập hoặc phiên hết hạn |
  | `403` | Có quyền nhìn thấy tài nguyên nhưng thiếu điều kiện thực hiện: `mfa_required`, `reauth_required`, `module_disabled`, `tenant_context_required`, `tenant_context_mismatch` |
  | `404` | Không tồn tại **hoặc ngoài phạm vi** — không phân biệt hai trường hợp (FR-023) |
  | `409` | Xung đột phiên bản (khóa lạc quan) hoặc vi phạm bất biến (`last_owner`) |
  | `429` | Bị giới hạn tần suất |

- **Phân trang:** `?cursor=&limit=` (limit ≤ 100). Response dạng `{ items, nextCursor }`.
- **Khóa lạc quan:** tài nguyên có `version`; PATCH phải gửi `version`.
- **Xác thực lại (step-up):** các endpoint có ký hiệu 🔐 yêu cầu `last_auth_at` ≤ 15 phút. Nếu quá hạn, trả `403 reauth_required`, client gọi `POST /auth/reauth`.
- **Audit:** cột Audit ghi tên hành động được ghi vào nhật ký (FR-026).

## 1. Xác thực và phiên (module identity)

| Method & Path | Body / Query | Response | Quyền | Audit |
|---|---|---|---|---|
| `POST /auth/login` | `{ identifier, password, rememberDevice?: boolean }` (identifier là email hoặc tên đăng nhập; `rememberDevice` chỉ có hiệu lực khi mọi vai trò cho phép — FR-017) | `200 { mfaRequired: bool, mfaSetupRequired: bool }`. Danh sách tổ chức/vai trò **chỉ** trả qua `GET /session` **sau khi** hoàn tất MFA (nếu bắt buộc). Thất bại: `401` với thông điệp chung | Công khai, có rate limit | `auth.login.succeeded` / `auth.login.failed` / `auth.lockout` |
| `POST /auth/mfa/verify` | `{ code }` hoặc `{ recoveryCode }` | `200` | Phiên chờ MFA | `auth.mfa.verified` / `auth.mfa.failed` |
| `POST /auth/mfa/setup` | — | `200 { otpauthUri, secretDisplay }` (chỉ trả về một lần) | Phiên đã đăng nhập | — |
| `POST /auth/mfa/setup/confirm` | `{ code }` | `200 { recoveryCodes[10] }` (chỉ trả về một lần) | Phiên đã đăng nhập | `auth.mfa.enabled` |
| `POST /auth/mfa/disable` 🔐 | `{ code }` | `204`; bị từ chối nếu vai trò bắt buộc MFA | Chính chủ | `auth.mfa.disabled` |
| `POST /auth/mfa/recovery-codes` 🔐 | — | `200 { recoveryCodes[10] }` (bộ cũ bị vô hiệu) | Chính chủ | `auth.mfa.recovery_regenerated` |
| `POST /auth/logout` | — | `204` | Phiên | `auth.logout` |
| `POST /auth/reauth` | `{ password, code? }` | `204` | Phiên | `auth.reauth` |
| `POST /auth/password/forgot` | `{ email }` | `202` (luôn trả như nhau) | Công khai, có rate limit (FR-018) | `auth.password.reset_requested` (khi tài khoản tồn tại) |
| `POST /auth/recovery/account-code` | `{ username, recoveryCode, newPassword }` | `204`, hoặc `400` chung (C1, FR-013a) | Công khai, có rate limit | `auth.recovery.account_code_used` |
| `POST /auth/unlock` | `{ token }` (liên kết mở khóa qua email) | `204` | Công khai | `auth.unlock` |
| `POST /me/account-recovery-codes` 🔐 | — | `200 { codes[5] }` (chỉ trả một lần; bộ cũ bị vô hiệu) | Chính chủ (tài khoản tên đăng nhập) | `auth.recovery.account_codes_regenerated` |
| `GET /me/security-notifications` | `?cursor` | `[{ id, eventType, createdAt, readAt }]` | Chính chủ | — |
| `POST /me/security-notifications/{id}/read` | — | `204` | Chính chủ | — |
| `POST /auth/password/reset` | `{ token, newPassword }` | `204`; thu hồi mọi phiên | Công khai | `auth.password.reset_completed` |
| `POST /auth/activate` | `{ token }` (liên kết email) hoặc `{ username, activationCode }`, kèm `newPassword` | `200` + tạo phiên | Công khai, có rate limit | `membership.activated` |
| `POST /auth/password/change` 🔐 | `{ currentPassword, newPassword }` | `204`; thu hồi các phiên khác | Chính chủ | `auth.password.changed` |
| `GET /session` | — | `{ user, activeOrg, activeRole, roles[], scopes[], enabledModules[], navigation }` | Phiên | — |
| `POST /session/context` | `{ orgId, role }` (ngữ cảnh tổ chức) **hoặc** `{ platform: true }` (ngữ cảnh nền tảng, chỉ QT SaaS) | `200`; xoay vòng token; tính lại thời hạn phiên (FR-017) | Phải có membership + vai trò đó, hoặc là `platform_admins` | `session.context_switched` |
| `GET /me/sessions` | — | `[{ id, deviceSummary, lastSeenAt, current }]` | Chính chủ | — |
| `DELETE /me/sessions/{id}` | — | `204` | Chính chủ | `session.revoked` |
| `DELETE /me/sessions?others=true` | — | `204` | Chính chủ | `session.revoked_all_others` |
| `PATCH /me` | `{ displayName? }` | `200` | Chính chủ | `user.profile_updated` |
| `POST /me/email` 🔐 | `{ email }` (gửi liên kết xác minh; email cũ nhận thông báo bảo mật) | `202` | Chính chủ | `user.email_change_requested` / `user.email_changed` |

## 2. Nền tảng — Quản trị viên SaaS (role DB `app_platform`)

| Method & Path | Body | Response | Audit |
|---|---|---|---|
| `GET /platform/organizations` | `?status&cursor` | `[{ id, name, status, branchCount, memberCount, createdAt }]` (chỉ dữ liệu quản trị) | — |
| `POST /platform/organizations` | `{ name, contactEmail?, ownerEmail }` | `201 { id }` + gửi lời mời Chủ TT | `org.created`, `invitation.sent` |
| `PATCH /platform/organizations/{id}/status` 🔐 | `{ status, reason, version }` | `200`; khi `suspended` thì thu hồi phiên | `org.suspended` / `org.reactivated` |
| `PUT /platform/organizations/{id}/modules/{moduleKey}` 🔐 | `{ enabled }` | `200` | `module.enabled` / `module.disabled` |
| `GET /platform/recovery-requests` | `?status` | Yêu cầu C3 cần QT SaaS xác minh (chỉ khi không có tổ chức thứ hai) | — |
| `POST /platform/recovery-requests/{id}/verifications` 🔐 | `{ method: in_person, idDocumentType, note }` | `201`; Chủ TT liên quan nhận thông báo (FR-025a). Khi `ready`, QT SaaS chỉ nhận **một nửa** mã | `recovery.verified` |

Mọi endpoint `/platform/*` yêu cầu: `platform_admins` + MFA + phiên đang ở **ngữ cảnh nền tảng** (`POST /session/context { platform: true }`), áp thời hạn 1 giờ/12 giờ (FR-025a, TC-59). Các endpoint này **không** truy cập được endpoint của tenant.

## 3. Tổ chức, chi nhánh, module (module tenancy)

| Method & Path | Body | Quyền (xem `permissions.md`) | Audit |
|---|---|---|---|
| `GET /org` | — | Thành viên đang hoạt động | — |
| `PATCH /org` | `{ displayName?, address?, contactPhone?, timezone?, version }` | `org.update` | `org.updated` (trước/sau) |
| `PUT /org/logo` | multipart, ≤ 1 MB, png/jpg/webp | `org.update` | `org.logo_updated` |
| `GET /org/modules` | — | Thành viên | — |
| `GET /branches` | `?status` | `branch.read` (lọc theo phạm vi) | — |
| `POST /branches` | `{ name, address?, phone? }` | `branch.create` | `branch.created` |
| `PATCH /branches/{id}` | `{ name?, address?, phone?, version }` | `branch.update` | `branch.updated` |
| `POST /branches/{id}/deactivate` / `/activate` | `{ reason? }` | `branch.set_status` | `branch.deactivated` / `branch.activated` |

## 4. Nhân sự, vai trò, lời mời (module tenancy)

| Method & Path | Body | Quyền | Audit |
|---|---|---|---|
| `GET /members` | `?branchId&role&status&q&cursor` | `member.read` (lọc theo phạm vi) | — |
| `GET /members/{id}` | — | `member.read` | — |
| `POST /invitations` | `{ email, roles: [{role, branchId?}] }` | `member.invite` + FR-010 | `invitation.sent` |
| `POST /members/username-accounts` | `{ displayName, username?, roles: [...] }` | `member.create_username` + FR-010 | `member.username_created`. Response trả `{ username, activationCode, expiresAt }` **một lần** |
| `POST /invitations/{id}/resend` | — | `member.invite` | `invitation.resent` (lời mời cũ bị thu hồi) |
| `DELETE /invitations/{id}` | — | `member.invite` | `invitation.revoked` |
| `POST /members/{id}/roles` 🔐 | `{ role, branchId? }` | `member.assign_role` + FR-010/010a. Gán `parent` **không** cấp quyền xem trẻ (FR-008a) | `role.granted` |
| `DELETE /members/{id}/roles/{assignmentId}` 🔐 | `{ reason? }` | `member.assign_role` + FR-010a | `role.revoked` (thu hồi phiên nếu mất vai trò quản trị) |
| `POST /members/{id}/deactivate` 🔐 | `{ reason? }` | `member.deactivate` + FR-010a, FR-020 | `membership.deactivated` (thu hồi phiên) |
| `POST /members/{id}/reactivate` 🔐 | — | `member.deactivate` | `membership.reactivated` |

### 4a. Khôi phục tài khoản C2/C3 (⏳ D-24, FR-013b, FR-013c)

| Method & Path | Body | Quyền | Audit |
|---|---|---|---|
| `POST /recovery-requests` 🔐 | `{ memberId, scope: password\|mfa\|both }` — hệ thống tự xác định cấp: tài khoản chỉ thuộc tổ chức này → C2; nhiều tổ chức hoặc Chủ TT duy nhất → C3 | `recovery.initiate` (người tạo ≠ chủ tài khoản) | `recovery.requested`; thông báo bảo mật tới chủ tài khoản |
| `GET /recovery-requests` | `?status` | Người có quyền xác minh, ở tổ chức mà chủ tài khoản là thành viên | — |
| `POST /recovery-requests/{id}/verifications` 🔐 | `{ method: in_person, idDocumentType, note }` | `recovery.verify`; người xác minh ≠ chủ tài khoản; ở C3 hai người khác nhau, thuộc hai tổ chức khác nhau nếu tài khoản thuộc nhiều tổ chức | `recovery.verified`. C2: trả `{ resetCode, expiresAt }` một lần. C3: bắt đầu thời gian chờ |
| `POST /recovery-requests/{id}/code-half` 🔐 | — | Chỉ người xác minh của yêu cầu, khi `ready`; mỗi người chỉ nhận nửa của mình, một lần | `recovery.code_half_revealed` |
| `POST /recovery-requests/{id}/cancel` | `{ token? }` (chủ tài khoản qua liên kết trong thông báo) hoặc phiên của người tạo/xác minh | Chủ tài khoản, người tạo, người xác minh | `recovery.cancelled` |
| `POST /auth/recovery/complete` | `{ identifier, resetCode }` (C2) hoặc `{ identifier, halfA, halfB }` (C3), kèm `newPassword?`, `resetMfa?` | Công khai, có rate limit theo định danh (FR-018) | `recovery.completed`; thu hồi phiên (FR-013d) |
| `PUT /members/{id}/recovery-verifier` 🔐 | `{ enabled }` | Chủ TT; người được chỉ định phải có MFA | `member.recovery_verifier_set` |

## 5. Nhật ký kiểm toán, xuất dữ liệu, tệp (module audit, platform)

| Method & Path | Body / Query | Quyền | Audit |
|---|---|---|---|
| `GET /audit-events` | `?from&to&actorId&action&branchId&cursor` | `audit.read` (Chủ TT: toàn tổ chức; QL CN: CN mình) | — |
| `POST /exports` 🔐 | `{ exportKey: "org_admin" \| "audit_events", format: "csv" \| "xlsx", filters? }` | `export.<key>` | `export.requested` |
| `GET /exports/{id}` | — | Người yêu cầu | — |
| `GET /exports/{id}/download` | — | Người yêu cầu; trả `302` tới URL ký ≤ 5 phút | `export.downloaded` |
| `GET /files/{id}/download` | — | Theo `purpose` của tệp | `file.downloaded` (với tệp nhạy cảm) |

Không có endpoint nào cho phép sửa hoặc xóa `audit-events`.

## 6. Vận hành

| Method & Path | Mô tả |
|---|---|
| `GET /health/live`, `GET /health/ready` | Không xác thực. `ready` kiểm tra DB và queue. Không trả thông tin nội bộ |
