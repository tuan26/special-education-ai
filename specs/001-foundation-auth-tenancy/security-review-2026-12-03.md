# Review bảo mật độc lập — Feature 001 (xác thực, MFA, phiên, đa tổ chức, khôi phục)

- Phạm vi: `apps/api/src/**` và migrations `0001`–`0011`, đọc trên working tree hiện tại (đang có thay đổi chưa commit
  ở một số file như `guard.ts`, `context.ts`, `routes.ts`, `recovery.ts`, `invitations.ts`; review dựa trên bản đang có).
- Chỉ đọc. Không sửa file nào trong repo. Trạng thái xử lý từng phát hiện: `acceptance-report.md` §4. PoC viết trong scratchpad (không lưu vào repo)
  (`/tmp/claude-0/-home-user-special-education-ai/a1f18e24-f630-5b3d-b570-4db952b1b6d4/scratchpad/poc/`), chạy bằng
  vitest + testcontainers PostgreSQL 16 thật, dùng helper test có sẵn (`tests/support/*`).
- Ký hiệu: **[Xác nhận-PoC]** = đã chạy thử; **[Xác nhận-code]** = khẳng định bằng đọc code; **[Nghi ngờ]** = chưa chứng minh.

## Tóm tắt

| # | Mức | Phát hiện | Trạng thái |
|---|---|---|---|
| H1 | **High** | Bộ đếm throttle đọc-sửa-ghi không nguyên tử → vượt giới hạn đoán mã MFA (và mật khẩu, mã khôi phục) bằng request song song; khóa có thể bị ghi đè mất | Xác nhận-PoC (MFA) |
| M1 | Medium | Phiên **chưa xác minh MFA** gọi được `GET/DELETE /me/sessions`, `GET /me/security-notifications`, `POST .../read` — trái permissions.md §4 | Xác nhận-code |
| M2 | Medium | Refresh đồng thời cùng một token: bên thua nhận `401 invalid` (không phải `reuse`/`race`) → mất phát hiện tái sử dụng; và tab cùng thiết bị bị xóa cookie | Xác nhận-PoC |
| L1 | Low | Mã khôi phục MFA và mã TOTP có thể dùng 2 lần nếu gửi đồng thời (không cập nhật có điều kiện) | Xác nhận-code |
| L2 | Low | Thông báo "email đã thay đổi" gửi tới email **mới**, email cũ không nhận thông báo sau khi đổi | Xác nhận-code |
| L3 | Low | C2: không kiểm tra lại điều kiện đủ (vai trò MFA, đa tổ chức, QT SaaS) lúc hoàn tất; mã còn hiệu lực 24h sau khi người dùng đổi mật khẩu/khôi phục bằng cách khác | Xác nhận-code |
| L4 | Low | `tenancy_revoke_member_sessions` thu hồi cả phiên `active_organization_id IS NULL` (kể cả phiên ngữ cảnh nền tảng của QT SaaS là thành viên) | Xác nhận-code |
| L5 | Low | Policy `platform_owner_invite` cho `app_platform` chèn lời mời owner vào **bất kỳ** tổ chức nào (không chỉ tổ chức vừa tạo) | Xác nhận-code |
| L6 | Low | `users`: `app_user` có SELECT mọi cột (gồm `password_hash`) với mọi thành viên cùng tổ chức (RLS `self_or_same_org`) | Xác nhận-code |
| L7 | Low | CLI: audit không ghi danh tính người vận hành; `revoke-sessions --org` bỏ sót phiên đang ở ngữ cảnh NULL/khác; dùng quyền `app_owner`; đầu vào không kiểm tra định dạng | Xác nhận-code |
| L8 | Low | `users.status = 'disabled_global'` không được kiểm tra ở `authenticate`/refresh/`loadAuthState` (hiện chưa có đường code nào đặt giá trị này) | Xác nhận-code |
| I1–I6 | Info | Xem mục Info | — |

Không phát hiện Critical. Không thấy authentication bypass trực tiếp, không thấy rò rỉ tenant qua RLS.

---

## H1 — High: throttle không nguyên tử, vượt giới hạn đoán mã MFA

**File:dòng**
- `apps/api/src/modules/identity/infra/throttle.ts:87-96` — `get()` rồi `put()` ghi đè **toàn bộ** bản ghi
  (`throttle_put` = upsert giá trị tuyệt đối, `0002_identity.ts:262-270`).
- `apps/api/src/modules/identity/application/mfa/mfa.ts:197-198` (đọc `accountRec` trước khi kiểm mã),
  `:239-241` (ghi `onPairFailure(...)`/`onWindowedAttempt(accountRec, ...)` từ snapshot cũ).
- `apps/api/src/modules/identity/domain/throttle.ts:197-236` — `onPairFailure` trả `lockedUntil: null` khi
  count < 5, `onWindowedAttempt` giữ `rec?.lockedUntil` từ snapshot cũ → một ghi muộn có thể **xóa** khóa vừa đặt.
- Cùng mẫu ở: `infra/throttle.ts:108-158` (đăng nhập), `application/password.ts:334-380` (reauth),
  `recovery/account-codes.ts:235-259` (C1), `recovery/org-assisted.ts:32-56` (C2), `activate.ts:237-273` (kích hoạt).

**Kịch bản khai thác (đã chạy)**: kẻ tấn công đã có mật khẩu của chủ trung tâm (MFA bắt buộc). Đăng nhập → phiên chờ
MFA → gửi 40 `POST /auth/mfa/verify` song song với mã sai, lặp 5 phiên.
- Kết quả PoC (`poc/race.poc.test.ts`): `{"400":200}` — **200 mã sai được kiểm tra**, không có 429, không phiên nào bị
  thu hồi. Chính sách là 5/phiên và 10/tài khoản/giờ.
- Đối chứng tuần tự (`poc/seq.poc.test.ts`): `[400×4, 429, 401, ..., 429...]` — khóa đúng sau 5/phiên và 10/tài khoản.
- TOTP ±1 bước có ~3/10^6 mã đúng mỗi 30 s; với vài nghìn lượt/phút (giới hạn thô 600/phút/IP, nhiều IP) kỳ vọng
  vượt MFA trong khoảng giờ. Cùng nguyên nhân cho phép đoán mật khẩu vượt ngưỡng pair/source/account (đăng nhập có
  argon2 làm cửa sổ race rộng hơn) — phần đăng nhập là **[Nghi ngờ]** về mức độ, cùng cơ chế đã xác nhận.
- Mã kích hoạt (40 bit), mã khôi phục (60 bit) vẫn an toàn thực tế dù throttle bị vượt.

**Sửa tối thiểu**: làm tăng-đếm nguyên tử trong DB và đếm **trước** khi kiểm tra bí mật:
- Thêm hàm SECURITY DEFINER `throttle_hit(p_key, p_kind, p_window, p_max, p_lock) RETURNS (count, locked_until)` dùng
  `INSERT ... ON CONFLICT (key_hash) DO UPDATE SET failure_count = CASE WHEN window hết THEN 1 ELSE auth_throttles.failure_count + 1 END,
  locked_until = GREATEST(auth_throttles.locked_until, <lock mới nếu vượt>) RETURNING ...`; không bao giờ hạ `locked_until`.
- Hoặc tối thiểu: `pg_advisory_xact_lock(hashtext(key))` + `SELECT ... FOR UPDATE` quanh đọc-sửa-ghi.
- Ở `verifySecondFactor`: tăng bộ đếm phiên/tài khoản trước khi so mã; nếu vượt thì từ chối không kiểm tra.

---

## M1 — Medium: phiên chờ MFA truy cập quản lý phiên và thông báo bảo mật

**File:dòng**: `apps/api/src/modules/identity/api/account-routes.ts:132, 136, 142, 149, 157` (`allowMfaPending: true`).
Spec `contracts/permissions.md` §4: "Phiên chưa xác minh MFA chỉ được gọi `/auth/mfa/*`, `/auth/logout`, `GET /session`."

**Kịch bản**: kẻ có mật khẩu (không có thiết bị TOTP) của một chủ trung tâm:
1. `DELETE /api/v1/me/sessions?others=true` → đăng xuất mọi phiên hợp lệ của nạn nhân (DoS lặp lại được).
2. `GET /api/v1/me/security-notifications` + `POST /me/security-notifications/{id}/read` → đánh dấu đã đọc cảnh báo
   "đăng nhập từ thiết bị mới"/"tài khoản bị khóa" để che dấu vết trong ứng dụng (email vẫn gửi).
3. `GET /me/sessions` → biết thời điểm hoạt động/thiết bị của nạn nhân.

**Sửa tối thiểu**: bỏ `allowMfaPending: true` ở 5 route trên (giữ mặc định gate MFA). Nếu cần cho người dùng tự thu hồi
khi mất thiết bị, làm qua luồng khôi phục chứ không qua phiên chưa xác minh.

---

## M2 — Medium: refresh đồng thời mất phát hiện reuse; cửa sổ race 10 s không hoạt động khi thật sự đồng thời

**File:dòng**: `apps/api/src/modules/identity/infra/sessions.ts:152-162` (đọc `auth_refresh_lookup` **ngoài** transaction,
trước `FOR UPDATE`), `:176-191` (dùng `t.used_at` cũ: khi `UPDATE ... WHERE used_at IS NULL` không claim được mà snapshot
`t.used_at === null` thì trả `invalid` ở dòng 187), và `api/routes.ts:96-97` (401 → `clearTokenCookies`).

**Kịch bản (đã chạy, `poc/refresh.poc.test.ts`)**: kẻ tấn công có bản sao refresh token (thiết bị khác) gửi refresh
cùng lúc với nạn nhân. 10/10 lần: một bên `204`, bên kia `401`, **0** phiên bị thu hồi với lý do `token_reuse`,
**0** thông báo `token_reuse`. Khi kẻ tấn công thắng, nạn nhân bị đăng xuất (cookie bị xóa) còn kẻ tấn công giữ phiên
mà không có cảnh báo. Ngoài ra, hai tab cùng thiết bị refresh đồng thời: bên thua nhận 401 (không phải 409 như R-05)
và response đó **xóa cookie** → người dùng có thể bị đăng xuất tùy thứ tự Set-Cookie.

Khai thác cần đồng thời gần chính xác nên mức Medium (phần lớn trường hợp tái sử dụng tuần tự vẫn bị phát hiện đúng).

**Sửa tối thiểu**: trong transaction, sau khi `FOR UPDATE` session, **đọc lại** dòng refresh token
(`SELECT used_at, expires_at FROM refresh_tokens WHERE id = $1 FOR UPDATE`) và dùng giá trị mới đó cho nhánh
race/reuse; chỉ trả `invalid` khi token hết hạn mà chưa dùng.

---

## L1 — Low: mã khôi phục MFA / mã TOTP dùng được 2 lần nếu gửi đồng thời

`mfa.ts:212` và `:230` cập nhật không điều kiện (`last_used_step` không so sánh; `used_at` không có `WHERE used_at IS NULL`),
không khóa dòng. Hai request đồng thời cùng mã → hai phiên đều được xác minh. Rủi ro thấp (kẻ tấn công đã phải có mã).
**Sửa**: `UPDATE mfa_recovery_codes SET used_at=now WHERE id=$1 AND used_at IS NULL RETURNING id` (không có dòng → thất bại);
`UPDATE mfa_factors SET last_used_step=$step WHERE id=$1 AND (last_used_step IS NULL OR last_used_step < $step) RETURNING id`.
Áp dụng tương tự ở `reauthenticate` (`password.ts:366-370`) và `account-codes.ts:265`.

## L2 — Low: thông báo đổi email gửi tới địa chỉ mới

`application/email.ts:94` gọi `notifySecurityEvent(..., "email_changed")` **sau** khi `users.email` đã đổi; job
`security_notice.email` (`jobs.ts:190-221`) đọc `users.email` lúc gửi → thư đến email mới. Email cũ chỉ nhận thư
"Yêu cầu đổi email" lúc yêu cầu (`jobs.ts:177-185`). Kẻ đã chiếm phiên + reauth đổi email thì chủ thật không được báo
khi việc đổi hoàn tất. Đổi email cũng không thu hồi phiên khác.
**Sửa**: gửi thông báo trực tiếp tới địa chỉ cũ (truyền `before.email` vào job hoặc lưu kèm notification).

## L3 — Low: C2 không kiểm lại điều kiện lúc hoàn tất

`recovery/org-assisted.ts:39-80` chỉ kiểm mã/thời hạn; điều kiện đủ (không vai trò MFA, đúng 1 tổ chức, không phải
QT SaaS — `tenancy/application/recovery.ts:61-69`) chỉ kiểm lúc tạo. Mã (người xác minh biết mã) còn hiệu lực 24h kể cả
khi trong thời gian đó người dùng được cấp vai trò owner/branch_manager, gia nhập tổ chức thứ hai, hoặc đã tự khôi phục
bằng C1/đổi mật khẩu (`changePassword`/`completePasswordReset` không hết hạn `recovery_requests`). Người xác minh
có thể dùng mã còn sót để đặt lại mật khẩu + MFA.
**Sửa**: kiểm lại `recovery_subject_org_count = 1`, không vai trò MFA, không `platform_admins` trong `recovery_mark_completed`
(hoặc ngay trước); hết hạn các request `verified` khi đổi/đặt lại mật khẩu hoặc tạo lại mã khôi phục.

## L4 — Low: thu hồi phiên thành viên lan sang phiên ngữ cảnh NULL

`0006_account_lifecycle.ts:108-110`: `... AND (active_organization_id = v_org OR active_organization_id IS NULL)`.
Phiên ngữ cảnh nền tảng (`platform_context = true`, org NULL) của một QT SaaS đồng thời là thành viên tổ chức A bị chủ
TT A thu hồi khi thu hồi vai trò/vô hiệu hóa. Chỉ là DoS nhỏ (cố ý để chặn phiên chưa chọn ngữ cảnh), nhưng nên loại
`platform_context = true`.

## L5 — Low: `app_platform` chèn được lời mời owner vào tổ chức bất kỳ

`0006_account_lifecycle.ts:79-82`: WITH CHECK không ràng buộc `organization_id`. Ứng dụng chỉ dùng trong
`createOrganization`, nhưng ở tầng DB một kết nối `app_platform` bị lạm dụng có thể tự mời mình làm owner của tenant
đang hoạt động (đi ngược nguyên tắc QT SaaS không đọc dữ liệu tenant). **Sửa**: thêm điều kiện, ví dụ không tồn tại
membership/role owner nào trong tổ chức đó, hoặc chuyển thành hàm SECURITY DEFINER tạo tổ chức + lời mời cùng lúc.

## L6 — Low: `password_hash` đọc được bởi mọi thành viên cùng tổ chức ở tầng DB

`0002_identity.ts:232` (`GRANT SELECT ON users TO app_user, app_job`) + policy `0003_tenancy.ts:175-178`. Code hiện chỉ
chọn cột cần thiết (đã kiểm `members.ts`, `invitations.ts`, `query.ts`), nên không rò qua API; là lỗ phòng thủ chiều sâu
nếu có SQLi/`selectAll` sau này. **Sửa**: `REVOKE SELECT ON users`, `GRANT SELECT (id, email, username, display_name,
mfa_enabled, status, email_verified_at, created_at, updated_at)`; đọc `password_hash` qua hàm definer (đã có
`auth_lookup_credentials`; `changePassword`/`reauthenticate` cần một hàm tương tự theo `app_current_user()`).

## L7 — Low: CLI đặc quyền

`cli/bootstrap-platform-admin.ts`, `cli/revoke-sessions.ts`:
- Audit: bootstrap ghi `actor_user_id = userId` của chính người được cấp (`:80`) — sai chủ thể; revoke ghi actor `null`
  (`:135`). Không có danh tính người vận hành. **Sửa**: thêm `--operator` bắt buộc hoặc ghi `os.userInfo().username`
  vào `reason`.
- `revoke-sessions --org` chỉ thu hồi phiên có `active_organization_id = org` (`:133`); phiên của thành viên đang ở
  ngữ cảnh NULL hoặc tổ chức khác vẫn sống và có thể `POST /session/context` quay lại tổ chức ngay. Với tổ chức chưa bị
  đình chỉ, công cụ sự cố không "thu hồi mọi phiên của tổ chức". **Sửa**: thu hồi theo `user_id IN (memberships của org)`
  hoặc ghi rõ hạn chế trong runbook.
- Cả hai dùng `app_migrator` → `SET ROLE app_owner` (toàn quyền DDL) cho thao tác vận hành; `--org/--user` không kiểm
  UUID, `--email` không kiểm định dạng (email không có `@` có thể trùng username → `auth_lookup_credentials` `LIMIT 1`
  không xác định). Cung cấp cả `--org` và `--user` thì `--user` bị bỏ qua im lặng.
- Bootstrap với email đã tồn tại: nâng quyền tài khoản có sẵn và in link đặt lại mật khẩu của tài khoản đó, không
  thông báo cho chủ tài khoản, không thu hồi phiên hiện có. Chấp nhận được với người vận hành tin cậy, nên ghi nhận.

## L8 — Low: trạng thái `disabled_global` không được thực thi

`auth.ts:191-202` (`authenticate`), `sessions.ts:146-234` (refresh), `guard.ts:51-57` không kiểm `users.status`; chỉ
`login` kiểm. Hiện không có code đặt `disabled_global`; nếu vận hành đặt thủ công, các phiên đang mở vẫn hoạt động.
**Sửa**: kiểm `status = 'active'` trong `loadAuthState` (đã đọc `status`) và khi refresh.

---

## Info

- **I1** — Mã khôi phục tài khoản (C1) của tài khoản tên đăng nhập được trả cho người quản lý tạo tài khoản
  (`invitations.ts:344, 364`; `recovery.ts:252`). Người quản lý giữ được khả năng đặt lại mật khẩu của người dùng cho tới
  khi họ tạo bộ mã mới. Đúng FR-013a(b) ("in trên phiếu kích hoạt"), nhưng nên nhắc/buộc tạo bộ mã mới sau kích hoạt.
- **I2** — `activateWithLink` kiểm mật khẩu tài khoản có sẵn không qua throttle (`activate.ts:124-135`). Cần token mời gửi
  tới chính email nạn nhân (token không bao giờ trả cho người mời — `tenancy/jobs.ts:43-48`), nên rủi ro thấp.
- **I3** — Envelope job không có hạn dùng/nonce: ai ghi được bảng `pgboss` (app_user có toàn quyền DML,
  `0005_platform.ts:224-227`) có thể phát lại job đã ký. Các handler hiện tại idempotent hoặc kiểm trạng thái, không thấy
  tác hại. `ring.keys[kid]` với `kid` như `__proto__` sẽ ném lỗi thay vì `bad_signature` (chỉ khi đã ghi được DB).
- **I4** — `resolveTenantContext` (`resolve-context.ts:46-50`) và job export (`export.ts:321-326`) tìm membership chỉ theo
  `user_id`, dựa hoàn toàn vào RLS để lọc tổ chức. Đúng hiện tại (memberships chỉ có policy theo org) nhưng mong manh nếu
  sau này thêm policy "own rows" cho memberships; nên thêm `.where("organization_id", "=", orgId)`.
- **I5** — Cấu hình IP: throttle và rate-limit dựa `req.ip`; prod dùng `TRUST_PROXY=uniquelocal` (`infra/compose/prod.yml:24`).
  Cần bảo đảm proxy biên ghi đè/append `X-Forwarded-For` đúng, nếu không mọi client chung một "source" → khóa toàn cục
  (spray 10 tài khoản/10 phút khóa 60 phút).
- **I6** — `createMigratorDb` chạy `SET ROLE app_owner` kiểu fire-and-forget (`migrator.ts:36-38`); nếu thất bại lỗi bị
  nuốt, nhưng `app_migrator` NOINHERIT không có quyền nên fail-closed.

---

## Các vùng đã kiểm và thấy ổn

- **Authentication bypass**: token truy cập/refresh 256 bit, chỉ lưu SHA-256; tra cứu qua definer hẹp; kiểm revoked,
  idle, absolute, `access_expires_at` mỗi request (`auth.ts:191-202`). Đăng nhập luôn chạy argon2 (dummy hash), thông
  điệp chung; khóa tài khoản không phụ thuộc tài khoản tồn tại. Không có đường tạo phiên nào bỏ qua mật khẩu ngoài
  kích hoạt bằng token/mã (đều một lần, FOR UPDATE).
- **MFA gate**: `requireAuth` mặc định chặn khi `mfaPending`; `requireTenantContext`/`requirePlatformContext` dùng gate;
  `can()` yêu cầu `mfaVerified` cho `member.*`/`recovery.*`/`export.*`. `/auth/mfa/setup` từ chối khi đã bật MFA;
  `setup/confirm` không mở được đường vượt (cần secret của factor chờ). Bí mật TOTP mã hóa AES-256-GCM có version; xóa
  thiết bị cuối bị chặn với vai trò bắt buộc; xóa/tắt thu hồi các phiên khác. Chặn replay tuần tự hoạt động (PoC đối chứng).
- **Account takeover**: reset mật khẩu/unlock/xác minh email dùng token một lần 30 phút, claim có điều kiện, thu hồi phiên,
  vô hiệu token khác; reset không gỡ MFA. Kích hoạt link: tài khoản có mật khẩu phải nhập mật khẩu cũ, không ghi đè.
  Mã kích hoạt 40 bit, hủy sau 20 lần sai.
- **Privilege escalation**: `canAssign`/`canManageMember` đúng FR-010a (BM không gán/quản lý vai trò quản lý, chỉ chi
  nhánh trong phạm vi; ràng buộc DB `role_scope_valid`); owner cuối cùng có kiểm tra SERIALIZABLE + trigger deferred;
  ngữ cảnh nền tảng yêu cầu `platform_admins`; C2 loại vai trò MFA, đa tổ chức, QT SaaS, tự xác minh (trigger DB).
- **Session management**: cookie `__Host-at` (Lax, HttpOnly, Secure), `__Secure-rt` (Strict, path refresh), CSRF
  double-submit `__Host-csrf` + so khớp Origin chính xác, fail-closed cho mọi method không an toàn. Đổi ngữ cảnh xoay vòng
  cả hai token và không kéo dài absolute expiry. Đổi mật khẩu/MFA/mã khôi phục thu hồi phiên khác.
- **Tenant isolation**: mọi bảng tenant ENABLE + FORCE RLS, policy `organization_id = app_current_org()` cả USING và WITH
  CHECK; context đặt bằng `set_config(..., true)` tham số hóa, theo transaction. Tenant context chỉ lấy từ session, kiểm
  lại org active/membership active/role chưa thu hồi mỗi request; `x-organization-id`/body khác context → 403 + audit.
  Mọi hàm SECURITY DEFINER có `SET search_path = public, pg_temp`, `REVOKE ... FROM PUBLIC`; các hàm ghi
  (`recovery_record`, `tenancy_revoke_member_sessions`, `tenancy_notify_member`, `recovery_mark_completed`,
  `platform_revoke_org_sessions`, `audit_append`) kiểm context/membership/`session_user`. Envelope job HMAC ràng buộc
  tên, org, actor, idempotency key, hash payload; so sánh hằng thời gian; job tenant kiểm lại org/membership; export
  dựng lại quyền từ dữ liệu hiện tại.
- **Tải tệp**: link ký HMAC 5 phút gắn user + org + file + storage key, kiểm lại quyền tại thời điểm tải; storage key
  regex chặn path traversal; upload kiểm magic bytes, re-encode bằng sharp, giới hạn pixel; CSV/XLSX trung hòa công thức.
- **Rò rỉ dữ liệu**: logger chỉ ghi id/method/route (không query string → không lộ `t=`), redact cookie/token/mã; lỗi 500
  trả thông điệp chung; email thông báo bảo mật từ template cố định, không chứa bí mật; `/me/sessions` không trả IP.

## Tệp PoC (scratchpad, không thuộc repo)

- `poc/vitest.poc.config.mjs` — chạy: `cd apps/api && npx vitest run --config <scratchpad>/poc/vitest.poc.config.mjs --silent=false`
- `poc/race.poc.test.ts` (H1), `poc/seq.poc.test.ts` (đối chứng H1), `poc/refresh.poc.test.ts` (M2).
