# Feature 001 — Nền tảng xác thực, đa tổ chức và phân quyền

> Mô tả PR để founder review. Base đề xuất: commit `7bd49cb` (G1 đã duyệt, trước khi triển khai).
> **Không merge tự động.** Không có dữ liệu trẻ thật; mọi dữ liệu mẫu là giả lập, có đánh dấu.

## 0. Trạng thái (2026-12-03)

| Mức | Trạng thái |
|---|---|
| Implementation Complete | ✅ Đạt (119/125 task). Còn T109, T114, T115 (cần người thật) và T122, T123, T124 (review Low L3, L6, L8; làm trước pilot) |
| Technical Verification Complete | ✅ Đạt, có giới hạn: test local + CI xanh; G2 25/27, CHK060 và CHK069 ⛔ chờ staging |
| G2 Approved | ⏳ Chờ founder duyệt |
| Production Ready | ❌ Chưa (chưa có staging, G3 0/12, chưa pentest, chưa có T109, T114, T115) |

Chi tiết: [`acceptance-report.md`](acceptance-report.md). Hướng dẫn demo: [`docs/demo/feature-001-demo.md`](../../docs/demo/feature-001-demo.md).

## 1. Tóm tắt và phạm vi

- 33 commit, 407 tệp, khoảng 41.800 dòng thêm (gồm test, tài liệu, 32 ảnh giao diện).
- Đã làm đủ 7 user story của spec 001:
  - US1: tạo tổ chức, kích hoạt, MFA.
  - US2: chi nhánh, nhân sự, vai trò, tài khoản tên đăng nhập.
  - US3: nhật ký kiểm toán.
  - US4: phiên đăng nhập và bảo mật cá nhân.
  - US5: xuất dữ liệu.
  - US6: cài đặt tổ chức, logo, bật/tắt module.
  - US7: khôi phục tài khoản C1/C2.
- Có thêm khu quản trị nền tảng (QT SaaS) và Phase 10 vận hành: ảnh Docker, compose, sao lưu/khôi phục, runbook, CI.
- 119/125 task xong. Còn 3 task cần người thật tham gia và 3 task hardening (mục 5).
- Không mở rộng phạm vi và không đổi kiến trúc đã duyệt. Mọi độ phức tạp thêm vào đã được ghi trong `plan.md` §Complexity Tracking.
- Thay đổi tài liệu sau `/speckit-analyze`:
  - FR-016a được ghi theo quy tắc thiết bị đầu tiên founder đã duyệt.
  - data-model bổ sung `mfa_factors.confirmed_at` và `credential_tokens.target_email`.
  - tasks.md trỏ đúng các file test hiện có.
- Có 13 migration (0001–0013). Danh mục thật nằm ở `data-model.md` §5. quickstart và runbook đã thống nhất con số 13.
- **Thay đổi theo quyết định founder 2026-12-03:**
  - Tên đăng nhập 6–32 ký tự, do hệ thống tự sinh (CHK005, CHK007).
  - Mã khôi phục MFA: nhắc khi còn ≤ 2, tạo bộ mới sau khi xác thực lại (CHK015).
  - Audit CLI đặc quyền (CHK037).
  - Diễn tập xoay khóa bằng khóa giả lập (CHK043).
  - Sửa các phát hiện của review bảo mật độc lập (1 High, 2 Medium, 5 Low); agent độc lập kiểm lại H1, M1, M2 và phát hiện thêm N1 (Low), đã sửa.
  - Thêm bước khởi động container trong CI; bước này phát hiện và sửa lỗi API chỉ lắng nghe 127.0.0.1 trong image.
  - Vá dependency và image.

## 2. Báo cáo test cuối cùng

Chạy thật ngày 2026-12-03. CI: GitHub Actions trên commit cuối của nhánh; cả 7 job xanh ở e717dc6 (run 47018489052).

| Bước | Kết quả |
|---|---|
| lint, format:check, typecheck, depcruise | exit 0 (cả 4) |
| `pnpm audit` | "No known vulnerabilities found" sau khi override 4 advisory moderate (mục 6). Không có nghĩa là không còn lỗ hổng |
| gitleaks | CI xanh |
| API unit | 53/53 |
| API integration (Testcontainers PostgreSQL 16) | 119/119 |
| API isolation (cách ly tenant) | 30/30 |
| API security | 46/46 |
| Web unit | 43/43 |
| Build web | exit 0 |
| E2E giả lập (360 px + 1280 px, axe) | CI xanh |
| E2E toàn hệ thống (web, API, worker, PostgreSQL, Mailpit thật) | CI xanh |
| Migration roundtrip, 13 migration | CI xanh |
| Diễn tập backup/restore (dữ liệu giả lập) | CI xanh. RTO 2 giây ở local **không phải SLA production** |
| Image + Trivy (HIGH/CRITICAL đã có bản vá) + quét secret | CI xanh: `sea-api`, `sea-web` có 0 lỗi |
| Hiệu năng (lần đo 2026-12-02) | trang đăng nhập 1,0 s; trang chủ giáo viên 1,2 s |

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
| CHK005 | ✅ | `integration/tenancy/username` (quy tắc 6–32 trong FR-011, migration 0011) |
| CHK007 | ✅ | `integration/tenancy/username` (tự sinh, trùng thì thử lại âm thầm, rate limit), E2E `stub-staff` |
| CHK008 | ✅ | `branches-staff`, `recovery` |
| CHK009 | ✅ | `unit/identity/throttle`, `integration/identity/throttle` |
| CHK010 | ✅ | `throttle`, `account-lifecycle` |
| CHK013 | ✅ | `email-and-gates` |
| CHK015 | ✅ | `integration/identity/mfa-recovery-codes` (FR-013a(c)) |
| CHK018 | ✅ | `auth-flow`, `role-assignment`, `email-and-gates`, `account-lifecycle` |
| CHK021 | ✅ | `account-lifecycle` (thiết bị đầu tiên chỉ ghi audit) |
| CHK022 | ✅ | `role-assignment`, `account-lifecycle`, `email-and-gates` |
| CHK026 | ✅ | `tenant-context`, `security/tenant-guard-http`, `role-assignment` |
| CHK027 | ✅ | `route-matrix`, `role-assignment` |
| CHK032 | ✅ | `isolation/platform-admin`, `platform-context` |
| CHK033 | ✅ | `integration/seed` |
| CHK037 | ✅ | `audit/action-catalog`, `security/privileged-cli` (gồm `platform.admin_added`) |
| CHK040 | ✅ | `platform/export` |
| CHK041 | ✅ | `tenancy/org-settings` |
| CHK042 | ✅ | `platform/export` |
| CHK043 | ✅ | `security/key-rotation` (diễn tập bằng khóa giả lập). Xoay khóa thật trên staging chưa làm |
| CHK044 | ✅ | `pnpm audit` 0 lỗ hổng đã biết sau override; Trivy xanh |
| CHK045 | ✅ | `security/headers`, E2E `auth.spec` |
| CHK055 | ✅ | `security/email-file-access` |
| CHK056 | ✅ | `org-settings` |
| CHK060 | ⛔ BLOCKED / NOT VERIFIED | Thời hạn giữ log 30 ngày và quyền đọc log cần hạ tầng production. Danh sách không được ghi log đã kiểm bằng `leak-scan` |
| CHK061 | ✅ | `audit-core`, `audit-integrity`, `error-alert`. Người có quyền chủ sở hữu DB vẫn có thể sửa log và tính lại hash. **Không** tuyên bố log không thể bị sửa |
| CHK067 | ✅ | `account-lifecycle`, `mfa`, `recovery`, `leak-scan` |
| CHK069 | ⛔ BLOCKED / NOT VERIFIED | Diễn tập local đạt, nhưng diễn tập bằng pgBackRest với kho mã hóa ở nơi khác phải chạy trên staging |

**Tổng:** 25 ✅, 2 ⛔ blocked (CHK060, CHK069: chờ staging).

## 4. Ảnh giao diện

32 ảnh trong `docs/screenshots/001/` (trang tổng hợp: `docs/screenshots/001/index.html`): 16 màn hình, mỗi màn hình có bản mobile-360 và desktop-1280. Dữ liệu trong ảnh là dữ liệu giả lập. Ảnh "Thêm người" và "Hồ sơ nhân sự" chụp trước khi bỏ ô nhập tên đăng nhập.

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
| FR-012 "mật khẩu đã lộ" | Đã so sánh danh sách offline và HIBP k-anonymity (research R-04). Đề xuất giữ offline; chưa tích hợp | Founder duyệt |
| T122, T123 (review L3, L6) | Mức Low, làm trước pilot | Agent, sau khi founder đồng ý thứ tự |
| T109 | Tabletop phản ứng sự cố cần người thật tham gia | Founder + đội vận hành |
| T114 | Buổi test UX có kịch bản cần người dùng thật (dùng dữ liệu giả lập) | Founder + người dùng thử |
| T115 | Đã chạy toàn bộ quickstart bằng harness và chụp ảnh; còn thiếu buổi demo US1–US3 cho founder | Founder |

## 6. Rủi ro

- **Dependency:** 4 advisory moderate (`uuid` qua `exceljs`, ở production; `minimatch`/`glob` qua `testcontainers`, chỉ khi test) đã vá bằng override. Bảng chi tiết ở `acceptance-report.md` §3. Image runtime đã vá OS và gỡ npm/corepack.
- **Review bảo mật còn 3 mục Low** (L3, L6, L8) và 6 mục Info: `acceptance-report.md` §4.
- **Nhật ký kiểm toán** phát hiện được sửa đổi (chuỗi hash, anchor, job kiểm tra hằng ngày). Người có quyền chủ sở hữu DB vẫn có thể sửa log và tính lại hash (threat-model §5).
- **Xác thực tự xây:** đã có test security và isolation, nhưng chưa có pentest độc lập. Nên pentest trước khi đưa dữ liệu trẻ thật vào.
- **Thiết bị mới được nhận diện bằng cookie:** người dùng xóa cookie sẽ nhận cảnh báo dư. Đây là hướng an toàn và đã được chấp nhận.
- **Không đưa dữ liệu trẻ thật vào pilot** cho tới khi xong review pháp lý và bảo mật.

## 7. Hướng rollback

- **Mã nguồn:** chưa merge vào nhánh chính. Nếu từ chối PR, chỉ cần đóng PR. Nếu sau này đã merge, dùng `git revert` cho merge commit.
- **Cơ sở dữ liệu:** mọi migration đều có `down` và roundtrip đã đạt trong CI, nhưng **mặc định không chạy down trên production**. Cách làm: sao lưu trước khi migrate, ưu tiên sửa tiến, schema tương thích ngược một phiên bản, khôi phục PITR khi dữ liệu hỏng (`infra/runbooks/deploy-rollback.md`, `backup-restore.md`).
- **Phiên đăng nhập khi có sự cố:** CLI `ops:revoke-sessions` thu hồi mọi phiên của một tổ chức hoặc một tài khoản, có ghi audit (`infra/runbooks/incident.md`).
- **Production:** chưa triển khai, nên không có rollback production.
