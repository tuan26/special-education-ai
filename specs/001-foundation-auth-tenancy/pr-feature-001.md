# Feature 001 — Nền tảng xác thực, đa tổ chức và phân quyền

> Mô tả PR để founder review. Base đề xuất: commit `7bd49cb` (G1 đã duyệt, trước khi triển khai).
> **Không merge tự động.** Không có dữ liệu trẻ thật; mọi dữ liệu mẫu là giả lập, có đánh dấu.

## 1. Tóm tắt và phạm vi

- 27 commit, 385 tệp, khoảng 39.300 dòng thêm (gồm test, tài liệu, 32 ảnh giao diện).
- Đã làm đủ 7 user story của spec 001:
  - US1: tạo tổ chức, kích hoạt, MFA.
  - US2: chi nhánh, nhân sự, vai trò, tài khoản tên đăng nhập.
  - US3: nhật ký kiểm toán.
  - US4: phiên đăng nhập và bảo mật cá nhân.
  - US5: xuất dữ liệu.
  - US6: cài đặt tổ chức, logo, bật/tắt module.
  - US7: khôi phục tài khoản C1/C2.
- Có thêm khu quản trị nền tảng (QT SaaS) và Phase 10 vận hành: ảnh Docker, compose, sao lưu/khôi phục, runbook, CI.
- 112/115 task xong. 3 task chưa xong cần người thật tham gia (mục 5).
- Không mở rộng phạm vi và không đổi kiến trúc đã duyệt. Mọi độ phức tạp thêm vào đã được ghi trong `plan.md` §Complexity Tracking.
- Thay đổi tài liệu sau `/speckit-analyze`:
  - FR-016a được ghi theo quy tắc thiết bị đầu tiên founder đã duyệt.
  - data-model bổ sung `mfa_factors.confirmed_at` và `credential_tokens.target_email`.
  - tasks.md trỏ đúng các file test hiện có.
- Có 13 migration (0001–0013). Danh mục thật nằm ở `data-model.md` §5. quickstart và runbook đã thống nhất con số 13.

## 2. Báo cáo test cuối cùng

Tất cả lệnh dưới đây được chạy thật trên commit cuối của nhánh, ngày 2026-12-03.

| Bước | Kết quả |
|---|---|
| lint, format:check, typecheck, depcruise | exit 0 (cả 4) |
| `pnpm audit --audit-level high` | exit 0: 0 high/critical, 4 moderate (xem mục 6) |
| gitleaks (toàn bộ lịch sử, 37 commit) | không phát hiện lộ bí mật |
| API unit | 53/53 |
| API integration (Testcontainers PostgreSQL 16) | 111/111 |
| API isolation (cách ly tenant) | 30/30 |
| API security | 28/28 |
| Web unit | 43/43 |
| Build (api + web) | exit 0 |
| E2E giả lập (stub API, 360 px + 1280 px, axe) | 142/142 |
| E2E toàn hệ thống (web, API, worker, PostgreSQL, Mailpit thật) | 16/16 |
| Hiệu năng (Android tầm trung + 4G, mục tiêu < 3 s) | trang đăng nhập 1,0 s; trang chủ giáo viên 1,2 s |
| Migration roundtrip (bootstrap → up → down → up) | ok |
| Diễn tập khôi phục local (pg_basebackup + WAL) | không mất dòng nào (6.234/6.234), RTO 2 giây |

**Hai loại E2E:**
- E2E giả lập chỉ kiểm giao diện, với API được giả lập.
- E2E toàn hệ thống chạy thật toàn bộ luồng: email qua Mailpit, job trong worker, cookie `Secure`. US2 được kiểm ở cả 360 px và 1280 px.

**Đổi email và tải tệp** (test `security/email-file-access` và `full-us2-management`). Các tình huống đã kiểm:
- email phải được xác nhận, liên kết chỉ dùng một lần;
- lấy địa chỉ của người khác thì vẫn nhận câu trả lời giống hệt, và không có email nào được gửi;
- liên kết tải hết hạn sau 5 phút;
- sửa nội dung liên kết thì bị từ chối;
- người khác hoặc tổ chức khác (kể cả khi đoán đúng ID) nhận 404;
- mở liên kết khi không có phiên đăng nhập nhận 401;
- quyền bị thu hồi **sau khi** đã cấp liên kết thì liên kết hết tác dụng ngay;
- có ghi nhật ký kiểm toán.

## 3. Ma trận bằng chứng G2 (27 mục)

Chi tiết và tên test nằm trong `checklists/security.md`. Mục chỉ được đánh dấu ✅ khi có test cụ thể đã chạy xanh.

| Mục | Trạng thái | Bằng chứng / lý do |
|---|---|---|
| CHK005 | ❌ Chờ founder | Quy tắc định dạng tên đăng nhập đã có trong DB và có test, nhưng chưa được ghi vào spec |
| CHK007 | ❌ Chờ founder | FR-011 yêu cầu tên đăng nhập duy nhất toàn hệ thống, nên báo trùng làm lộ tên của tổ chức khác |
| CHK008 | ✅ | `branches-staff`, `recovery` |
| CHK009 | ✅ | `unit/identity/throttle`, `integration/identity/throttle` |
| CHK010 | ✅ | `throttle`, `account-lifecycle` |
| CHK013 | ✅ | `email-and-gates` |
| CHK015 | ❌ Chờ founder | Hành vi khi dùng hết mã MFA chưa được viết thành yêu cầu trong spec |
| CHK018 | ✅ | `auth-flow`, `role-assignment`, `email-and-gates`, `account-lifecycle` |
| CHK021 | ✅ | `account-lifecycle` (thiết bị đầu tiên chỉ ghi audit) |
| CHK022 | ✅ | `role-assignment`, `account-lifecycle`, `email-and-gates` |
| CHK026 | ✅ | `tenant-context`, `security/tenant-guard-http`, `role-assignment` |
| CHK027 | ✅ | `route-matrix`, `role-assignment` |
| CHK032 | ✅ | `isolation/platform-admin`, `platform-context` |
| CHK033 | ✅ | `integration/seed` |
| CHK037 | ✅ | `audit/action-catalog` (riêng `platform.admin_added` do CLI ghi, chưa có assertion) |
| CHK040 | ✅ | `platform/export` |
| CHK041 | ✅ | `tenancy/org-settings` |
| CHK042 | ✅ | `platform/export` |
| CHK043 | ✅ | `unit/identity/totp`, runbook xoay vòng khóa |
| CHK044 | ✅ | audit: 0 high/critical |
| CHK045 | ✅ | `security/headers`, E2E `auth.spec` |
| CHK055 | ✅ | `security/email-file-access` |
| CHK056 | ✅ | `org-settings` |
| CHK060 | ⛔ BLOCKED / NOT VERIFIED | Thời hạn giữ log 30 ngày và quyền đọc log cần hạ tầng production. Danh sách không được ghi log đã kiểm bằng `leak-scan` |
| CHK061 | ✅ | `audit-core`, `audit-integrity`, `error-alert`. Người có quyền chủ sở hữu DB vẫn có thể sửa log và tính lại hash. **Không** tuyên bố log không thể bị sửa |
| CHK067 | ✅ | `account-lifecycle`, `mfa`, `recovery`, `leak-scan` |
| CHK069 | ⛔ BLOCKED / NOT VERIFIED | Diễn tập local đạt, nhưng diễn tập bằng pgBackRest với kho mã hóa ở nơi khác phải chạy trên staging |

**Tổng:** 22 ✅, 3 ❌ chờ founder quyết định, 2 ⛔ blocked.

## 4. Ảnh giao diện

32 ảnh trong `docs/screenshots/001/`: 16 màn hình, mỗi màn hình có bản mobile-360 và desktop-1280. Dữ liệu trong ảnh là dữ liệu giả lập.

| Màn hình | Mobile 360 | Desktop 1280 |
|---|---|---|
| Đăng nhập | ![](../../docs/screenshots/001/mobile-360-01-dang-nhap.png) | ![](../../docs/screenshots/001/desktop-1280-01-dang-nhap.png) |
| Chủ TT — tổng quan | ![](../../docs/screenshots/001/mobile-360-06-chu-tt-tong-quan.png) | ![](../../docs/screenshots/001/desktop-1280-06-chu-tt-tong-quan.png) |
| Chi nhánh | ![](../../docs/screenshots/001/mobile-360-07-chi-nhanh.png) | ![](../../docs/screenshots/001/desktop-1280-07-chi-nhanh.png) |
| Nhân sự | ![](../../docs/screenshots/001/mobile-360-08-nhan-su.png) | ![](../../docs/screenshots/001/desktop-1280-08-nhan-su.png) |
| Khôi phục tài khoản | ![](../../docs/screenshots/001/mobile-360-14-khoi-phuc.png) | ![](../../docs/screenshots/001/desktop-1280-14-khoi-phuc.png) |

Các màn hình còn lại có cùng cách đặt tên: giáo viên hôm nay, cá nhân, phụ huynh, chọn vai trò, thêm người, cài đặt, nhật ký, xuất dữ liệu, hồ sơ nhân sự, kích hoạt bằng mã, QT SaaS.

## 5. Các mục còn blocked và lý do

| Mục | Lý do | Cần ai |
|---|---|---|
| CHK060 (FR-032a) | Thời hạn giữ log và quyền đọc log chỉ kiểm được trên hạ tầng thật | Hạ tầng staging/production (chưa dựng; không triển khai production) |
| CHK069 (FR-033) | pgBackRest không cài được trong môi trường agent (apt bị chặn); cần kho sao lưu mã hóa ở nơi khác | Staging |
| CHK005, CHK015 | Chưa có trong spec. Agent không tự đổi yêu cầu | Founder quyết định nội dung bổ sung vào spec |
| CHK007 | FR-011 mâu thuẫn với yêu cầu chống dò tìm tài khoản | Founder chọn: chấp nhận rủi ro, **hoặc** chỉ cho hệ thống tự sinh tên đăng nhập + giới hạn tần suất |
| FR-012 "mật khẩu đã lộ" | Mới kiểm bằng danh sách cục bộ (R-04); muốn kiểm qua dịch vụ ngoài thì cần founder duyệt tích hợp | Founder |
| T109 | Tabletop phản ứng sự cố cần người thật tham gia | Founder + đội vận hành |
| T114 | Buổi test UX có kịch bản cần người dùng thật (dùng dữ liệu giả lập) | Founder + người dùng thử |
| T115 | Đã chạy toàn bộ quickstart bằng harness và chụp ảnh; còn thiếu buổi demo US1–US3 cho founder | Founder |
| Build ảnh Docker + Trivy | Chỉ chạy được trong CI vì Docker Hub giới hạn lượt tải ở môi trường agent | CI khi mở PR |

## 6. Rủi ro

- **Lỗ hổng mức trung bình (4 mục):**
  - `uuid` (qua `exceljs`): code không gọi tới nhánh có lỗi.
  - `minimatch`/`glob` (qua `testcontainers`): chỉ dùng khi chạy test, không có trong ảnh production.
  - Cả 4 đều nằm trong ngưỡng FR-035c. Sẽ cập nhật khi thư viện gốc ra bản vá.
- **Nhật ký kiểm toán** phát hiện được sửa đổi (chuỗi hash, anchor, job kiểm tra hằng ngày). Người có quyền chủ sở hữu DB vẫn có thể sửa log và tính lại hash (threat-model §5).
- **Xác thực tự xây:** đã có test security và isolation, nhưng chưa có pentest độc lập. Nên pentest trước khi đưa dữ liệu trẻ thật vào.
- **Thiết bị mới được nhận diện bằng cookie:** người dùng xóa cookie sẽ nhận cảnh báo dư. Đây là hướng an toàn và đã được chấp nhận.
- **Không đưa dữ liệu trẻ thật vào pilot** cho tới khi xong review pháp lý và bảo mật.

## 7. Hướng rollback

- **Mã nguồn:** chưa merge vào nhánh chính. Nếu từ chối PR, chỉ cần đóng PR. Nếu sau này đã merge, dùng `git revert` cho merge commit.
- **Cơ sở dữ liệu:** mọi migration đều có `down`, và roundtrip up → down → up đã đạt. Quy trình rollback triển khai nằm ở `infra/runbooks/deploy-rollback.md`. Khôi phục dữ liệu theo `infra/runbooks/backup-restore.md`.
- **Phiên đăng nhập khi có sự cố:** CLI `ops:revoke-sessions` thu hồi mọi phiên của một tổ chức hoặc một tài khoản, có ghi audit (`infra/runbooks/incident.md`).
- **Production:** chưa triển khai, nên không có rollback production.
