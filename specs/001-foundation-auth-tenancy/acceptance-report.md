# Báo cáo nghiệm thu kỹ thuật — Feature 001 (2026-12-03)

Phạm vi: các yêu cầu founder giao ngày 2026-12-03 (CHK005, CHK007, CHK015, CHK037, CHK043, FR-012, dependency,
review bảo mật độc lập, backup/rollback, demo). Mọi kết quả dưới đây đều **đã chạy thật**. Mục nào chưa chạy được thì
ghi rõ là chưa chạy.

## 1. Trạng thái theo 4 mức

| Mức | Trạng thái | Căn cứ |
|---|---|---|
| Implementation Complete | **Đạt** | 120/126 task xong. Còn T109, T114, T115 (cần người thật tham gia) và T122–T124 (hardening mức Low: L3, L6 bắt buộc trước dữ liệu thật; L8 trước khi dùng chức năng vô hiệu hóa) |
| Technical Verification Complete | **Đạt, có giới hạn** | Test local và CI xanh (§2). G2: 25/27 mục đạt; CHK060 và CHK069 ở trạng thái BLOCKED vì cần staging |
| G2 Approved | **Chưa** | Cần founder duyệt. Hai mục G2 còn BLOCKED (CHK060, CHK069) |
| Production Ready | **Chưa** | Chưa có staging/production, chưa diễn tập pgBackRest, chưa xoay khóa thật, chưa review pháp lý (G3 0/12), chưa có T109, T114, T115 |

## 2. Kết quả kiểm thử

**Local (2026-12-03):**

| Bộ test | Kết quả |
|---|---|
| API unit | 53/53 |
| API isolation (tách biệt tenant) | 30/30 |
| API security | 46/46 (gồm `review-hardening` L4, L5 và test N1) |
| API integration | 119/119 |
| Web unit | 43/43 |
| typecheck, lint, ranh giới module, format | Đạt |
| Web build | Đạt |
| `pnpm audit` | "No known vulnerabilities found" tại thời điểm chạy. Điều này không có nghĩa là không còn lỗ hổng |
| Migration roundtrip | Không chạy được ở local (không có PostgreSQL trên cổng 5432). Đã chạy trong CI |

**CI** (GitHub Actions run 47018489052, commit e717dc6): cả 7 job đều xanh.

| Job | Kết quả |
|---|---|
| Lint, typecheck, ranh giới, gitleaks, audit | Xanh |
| API unit, integration, isolation, security | Xanh |
| Migration roundtrip, 13 migration (up → down → up) | Xanh |
| Web build + E2E (360 px, 1280 px, axe) | Xanh |
| E2E toàn hệ thống (web, API, worker, PostgreSQL, Mailpit thật) | Xanh |
| Diễn tập backup/restore (dữ liệu giả lập) | Xanh |
| Image + Trivy + quét secret | Xanh. Sau khi sửa: `sea-api`, `sea-web` (Debian 12.15) có 0 HIGH/CRITICAL đã có bản vá |
| Khởi động container (API, worker, web; npm vắng mặt) | Xanh từ commit 6a4f179. Phát hiện và sửa lỗi API chỉ lắng nghe 127.0.0.1 trong container (thêm `HTTP_HOST`) |

**Sửa lỗi CI image:**

- Lần chạy trước (7544c7d) Trivy báo 19 lỗi OS (apt; perl-base CVE-2026-13221 CRITICAL) và 27 lỗi trong gói Node.
- Lỗi gói Node gồm cross-spawn 7.0.6 (CVE-2026-137199 CRITICAL), tar 7.5.11 (CVE-2026-59873 CRITICAL),
  brace-expansion 2.0.2 và ip-address 10.1.0. Các gói này nằm trong npm/corepack đi kèm image Node, không phải
  dependency của dự án.
- Cách sửa:
  - Chạy `apt-get upgrade` trong stage runtime.
  - Gỡ npm, npx, corepack và yarn khỏi image runtime, vì runtime không cài gói.
  - Vòng quét Trivy chạy đủ cả hai image rồi mới báo lỗi.
- Trivy chỉ chặn mức HIGH/CRITICAL đã có bản vá (`--ignore-unfixed`). Lỗi mức thấp hơn, hoặc chưa có bản vá, không
  làm CI đỏ.

## 3. Dependency — các advisory moderate

| Advisory | Gói, phiên bản | Đường phụ thuộc | Prod/test | Điều kiện khai thác | Bản vá | Xử lý |
|---|---|---|---|---|---|---|
| GHSA-w5hq-g745-h8pq / CVE-2026-41907 | uuid 8.3.2 | `apps/api > exceljs > uuid` | **Prod** (xuất XLSX) | exceljs chỉ gọi `uuid.v4()` để sinh ID quy tắc định dạng có điều kiện, không nhận tham số từ người dùng. Rủi ro thực tế thấp, nhưng vẫn là mã production | ≥ 11.1.1 | Override `exceljs>uuid: 11.1.1`. Test xuất XLSX (`export` 5/5, E2E) vẫn đạt |
| GHSA-g3hv-75wg-m249 / CVE-2026-118764 | minimatch 9.0.9 | `@testcontainers/postgresql > testcontainers > archiver > archiver-utils > glob > minimatch` | Chỉ test | Chỉ chạy khi test đóng gói tệp vào container, với pattern cố định của thư viện | ≥ 11.0.1 | Override `testcontainers>archiver: 8.0.0` (bỏ nhánh archiver-utils) |
| GHSA-3g3m-2fjr-6pw4 / CVE-2026-118773 | glob 10.5.0 | Cùng đường trên | Chỉ test | Như trên | ≥ 13.0.7 | Hết sau khi đổi archiver 8 |
| GHSA-c859-jr93-m5j4 / CVE-2026-140006 | minimatch 9.0.9, sau đó 10.2.6 (qua `archiver 8 > readdir-glob`) | Như trên | Chỉ test | Như trên | ≥ 11.0.8 | Override `readdir-glob>minimatch: 11.0.10` |

- **Kết quả:** sau override, `pnpm audit` báo 0 lỗ hổng đã biết. Không tuyên bố là không có lỗ hổng.
- **Theo dõi:**
  - CI chạy `pnpm audit` và Trivy ở mỗi PR.
  - Dependabot/Renovate chưa bật, vì bật cần đổi cấu hình repository và founder chưa cho phép (D-22).
  - Mỗi lần nâng `exceljs` hoặc `testcontainers` thì gỡ override tương ứng nếu bản mới đã vá.
  - Thời hạn vá theo FR-035c: critical ≤ 7 ngày, high ≤ 30 ngày.
- **Dọn dependency không dùng:** đã gỡ 5 gói (`@radix-ui/react-checkbox`, `@radix-ui/react-label`,
  `@radix-ui/react-toast`, `fastify-plugin`, `@fontsource/be-vietnam-pro`). Font đã chép sẵn vào `public/fonts`.

## 4. Review bảo mật độc lập

- Agent review riêng, chỉ đọc mã, có viết PoC chạy trên PostgreSQL thật.
- Phạm vi: vượt xác thực, vượt MFA, chiếm tài khoản, leo thang quyền, phiên, race khi refresh, tách biệt tenant,
  khôi phục, rò rỉ dữ liệu, CLI đặc quyền.
- Báo cáo đầy đủ: [`security-review-2026-12-03.md`](security-review-2026-12-03.md).
- Kết quả: không có Critical. Có 1 High, 2 Medium, 8 Low, 6 Info.

| # | Mức | Phát hiện | Trạng thái | Bằng chứng |
|---|---|---|---|---|
| H1 | High | Throttle đọc-ghi không nguyên tử: gửi request song song thì đoán mã MFA vượt giới hạn | **Đã sửa**. Khóa `pg_advisory_xact_lock` theo khóa throttle, trừ lượt trước khi kiểm tra bí mật | `security/throttle-concurrency` (MFA, mã khôi phục) |
| M1 | Medium | Phiên chưa qua MFA gọi được API quản lý phiên và thông báo bảo mật | **Đã sửa** | `security/mfa-pending-routes` |
| M2 | Medium | Refresh song song mất phát hiện token reuse | **Đã sửa**. Đọc lại token trong khóa phiên; chỉ coi là tranh chấp khi cùng thiết bị (migration 0012) | `security/refresh-race` |
| L1 | Low | Mã TOTP hoặc mã khôi phục dùng được 2 lần khi gửi đồng thời | **Đã sửa**. Cập nhật có điều kiện | `mfa`, `recovery`, `throttle-concurrency` |
| L2 | Low | Thông báo đổi e-mail không gửi tới e-mail cũ | **Đã sửa** | `security/email-file-access` |
| L4 | Low | Thu hồi phiên thành viên lan sang phiên nền tảng | **Đã sửa** (migration 0013) | `security/review-hardening` |
| L5 | Low | Role nền tảng chèn được lời mời owner vào tổ chức bất kỳ | **Đã sửa** (migration 0013) | `security/review-hardening` |
| L7 | Low | CLI: audit thiếu danh tính người vận hành; `--org` bỏ sót phiên; thiếu kiểm tra đầu vào | **Đã sửa** | `security/privileged-cli` |
| L3 | Low | C2 không kiểm lại điều kiện khi hoàn tất; mã còn hiệu lực 24 giờ sau khi người dùng tự khôi phục bằng cách khác | **Còn lại**. Cần sửa trước pilot (thu hồi yêu cầu C2 đang chờ khi đổi mật khẩu/MFA) | — |
| L6 | Low | `app_user` đọc được cột `password_hash` của người cùng tổ chức ở tầng DB (API không trả cột này) | **Còn lại**. Cần cấp quyền theo cột và sửa truy vấn; để sang đợt hardening | — |
| L8 | Low | Trạng thái `disabled_global` chưa được kiểm tra (hiện chưa có đường code nào đặt trạng thái này) | **Còn lại**. Xử lý khi có chức năng vô hiệu hóa toàn hệ thống | — |
| I1–I6 | Info | Mã C1 trả cho người quản lý tạo tài khoản; job không có hạn/nonce; cấu hình `TRUST_PROXY`… | Ghi nhận. I5 (`TRUST_PROXY`) phải kiểm khi dựng staging | — |

### 4.0. Kiểm lại bản sửa H1, M1, M2 (agent độc lập, 2026-12-03, commit 6a4f179)

| Mục | Kết luận | Bằng chứng (PoC chạy thật trên PostgreSQL) |
|---|---|---|
| H1 | Đã sửa đúng | 40 request song song × 5 phiên × 3 tài khoản: mỗi tài khoản chỉ 10 mã MFA được kiểm (bản gốc: 200). Đăng nhập, xác thực lại, C1, C2, mã kích hoạt: tối đa 5 lượt được kiểm, còn lại 429. Xen kẽ đúng/sai 6 vòng: `undo` không mở được đường brute-force. Không có deadlock (khóa theo thứ tự cố định) |
| M1 | Đã sửa đúng | Chỉ còn 4 route cho phép phiên chờ MFA (thiết lập, xác nhận, xác minh MFA, `GET /session`), khớp `permissions.md` §4 |
| M2 | Đã sửa đúng, có một giới hạn đã biết | Kẻ tấn công không có cookie thiết bị: 10/10 lần bị phát hiện reuse (bản gốc 0/10). Hai tab cùng thiết bị: 10/10 lần không bị đăng xuất nhầm. Giới hạn: nếu kẻ tấn công chép được cả cookie thiết bị thì chỉ bị phát hiện ở lần refresh kế tiếp của bên thua (10/10 lần sau 11 giây). Đây là giới hạn vốn có của xoay vòng token |

**Phát hiện mới N1 (Low), đã sửa:**
- Lỗi: đổi mật khẩu (`changePassword`) và tắt MFA (`disableMfa`) kiểm mật khẩu hoặc mã mà không giới hạn lượt thử.
- Rủi ro: kẻ có phiên bị đánh cắp, còn trong cửa sổ xác thực gần đây 15 phút, đoán được mật khẩu không giới hạn.
- Cách sửa: dùng chung ngân sách lượt thử với xác thực lại, trừ lượt trước khi kiểm.
- Test: `security/throttle-concurrency` (40 request song song → tối đa 5 lượt được kiểm, mật khẩu đúng cũng bị 429 khi đã khóa).

Phần agent đề nghị bổ sung (hồi quy song song riêng cho C1, C2, mã kích hoạt; kịch bản `undo`) đã được PoC kiểm, nhưng
chưa đưa thành test hồi quy trong repo. Ghi nhận là việc nên làm, không chặn merge.

### 4.1. Ba mục Low còn lại

| | L3 — Mã C2 còn hiệu lực sau khi điều kiện thay đổi | L6 — `password_hash` đọc được ở tầng DB | L8 — `disabled_global` chưa được thực thi |
|---|---|---|---|
| Nội dung | Hoàn tất C2 chỉ kiểm mã và thời hạn. Không kiểm lại điều kiện (không vai trò MFA, đúng 1 tổ chức, không phải QT SaaS). Yêu cầu C2 không bị hủy khi người dùng tự đổi/đặt lại mật khẩu | Role `app_user` có quyền SELECT mọi cột của `users`, gồm `password_hash`, với thành viên cùng tổ chức (RLS) | `authenticate`, refresh và `loadAuthState` không kiểm `users.status`; chỉ đăng nhập kiểm |
| Điều kiện phát sinh | Trong 24 giờ hiệu lực của mã: người dùng được cấp vai trò quản lý, gia nhập tổ chức thứ hai, hoặc đã tự khôi phục. **Và** người xác minh (quản lý đã gặp trực tiếp) cố ý dùng lại mã | Chỉ khi xuất hiện thêm một lỗi khác: SQL injection hoặc truy vấn `selectAll` trả về API. Hiện mọi truy vấn chỉ chọn cột cần thiết | Vận hành đặt `disabled_global` thủ công trong DB. Hiện không có chức năng nào đặt giá trị này |
| Ảnh hưởng | Người xác minh đặt lại được mật khẩu và MFA của người dùng đó. Cần người trong tổ chức có quyền và có ý đồ xấu | Lộ hash argon2id (không phải mật khẩu); bẻ khóa ngoại tuyến rất tốn kém | Phiên đang mở tiếp tục hoạt động cho tới khi hết hạn (tối đa 12 giờ, hoặc 30 ngày nếu ghi nhớ thiết bị) |
| Giảm thiểu hiện tại | Mã một lần, 24 giờ, giới hạn lượt thử; người xác minh phải khác chủ tài khoản; audit `recovery.completed`; người dùng nhận thông báo bảo mật và mọi phiên bị thu hồi | API không bao giờ trả cột này (test `leak-scan`); argon2id m=19 MiB; RLS giới hạn trong một tổ chức | Có thể dùng `ops:revoke-sessions --user` để thu hồi mọi phiên ngay (có test) |
| Lý do chưa xử lý | Founder yêu cầu không mở rộng Feature 001 nếu không có vấn đề quan trọng; mức Low, cần người nội bộ cố ý | Cần đổi quyền theo cột và thêm hàm definer cho đổi mật khẩu/xác thực lại; phạm vi thay đổi DB rộng hơn lợi ích hiện tại | Chưa có chức năng dùng trạng thái này |
| Thời điểm xử lý | Trước pilot (T122) | Đợt hardening trước khi có dữ liệu thật (T123) | Khi xây chức năng vô hiệu hóa toàn hệ thống, hoặc trước pilot nếu runbook vận hành cần (T124) |
| Chặn merge? | Không | Không | Không |
| Chặn pilot dữ liệu thật? | **Có** | **Có** (hardening bắt buộc trước dữ liệu thật) | Không, nếu runbook dùng `ops:revoke-sessions` |

### 4.2. Override dependency

| Override | Lý do | Tương thích | Kế hoạch gỡ |
|---|---|---|---|
| `exceljs>uuid: 11.1.1` (thay 8.3.2) | Advisory GHSA-w5hq-g745-h8pq | exceljs chỉ dùng `const {v4} = require('uuid')`; uuid 11 vẫn xuất `v4` qua CommonJS. Test xuất XLSX (`platform/export`, E2E) chạy xanh | Gỡ khi exceljs phát hành bản dùng uuid ≥ 11.1.1 (kiểm lại mỗi lần nâng exceljs, hiện đang dùng 4.4.0) |
| `testcontainers>archiver: 8.0.0` (thay 7.x) | Bỏ nhánh archiver-utils → glob 10 → minimatch 9 có advisory | archiver 8 giữ API `archiver('tar')` mà testcontainers dùng để chép tệp vào container. Toàn bộ test Testcontainers xanh | Gỡ khi testcontainers nâng archiver |
| `readdir-glob>minimatch: 11.0.10` | Advisory GHSA-c859-jr93-m5j4 trên minimatch 10.2.6 | readdir-glob dùng lớp `Minimatch` (named export, có trong minimatch 11) | Gỡ cùng override archiver |

Hai override sau chỉ ảnh hưởng môi trường test, không có trong image production. Mỗi lần nâng phiên bản thư viện gốc:
gỡ override, chạy `pnpm audit` và toàn bộ test. Nếu sạch thì bỏ hẳn.

## 5. Thống kê mã nguồn (2026-12-03)

| Hạng mục | Số tệp | Dòng (không tính dòng trống) |
|---|---|---|
| Production | 222 | ~20.700 (API 10.500; web components 7.200; lib 1.100; messages 1.000; app 570; packages 70) |
| Test | 86 | ~9.700 |
| Tài liệu | 52 | ~7.600 |
| Hạ tầng, cấu hình | 35 | ~2.600 |
| Tệp sinh tự động | `pnpm-lock.yaml` (~5.500 dòng), 43 ảnh | — |

- **Dependency khai báo trực tiếp:** 56 (sau khi gỡ 5 gói không dùng). Không còn gói nào không dùng.
- **Trùng lặp đáng kể:** không có. Chỉ có đoạn mở kết nối lặp lại giữa các CLI và khung migration; không đáng tách.
- **Tệp lớn nhất:** `messages/vi.ts` 1.044 dòng (chuỗi giao diện), `member-detail.tsx` 713, `staff.tsx` 466,
  `settings.tsx` 451, `mfa.ts` 446, `organizations.tsx` 431, `branches.tsx` 405, `invitations.ts` ~390.
  `member-detail.tsx` và `mfa.ts` phức tạp nhất. Chưa tách vì chưa thấy lỗi thực tế; nên tách khi Feature 002 sửa
  các màn hình này.
- **Refactor hàng loạt:** không làm, theo chỉ đạo của founder.

## 6. Backup và rollback

- **RTO 2 giây chỉ là kết quả test local với dữ liệu rất nhỏ, không phải SLA production.** Mục tiêu vẫn là RTO ≤ 4 giờ,
  RPO ≤ 15 phút (SC-008).
- Chính sách quay lui DB đã ghi trong `infra/runbooks/deploy-rollback.md`:
  - Sao lưu trước khi migrate.
  - Mặc định không chạy migration down trên production; phải đánh giá rủi ro mất dữ liệu trước.
  - Ưu tiên sửa tiến.
  - Schema tương thích ngược ít nhất một phiên bản ứng dụng.
  - Khôi phục theo `backup-restore.md`.
- CHK060 (thời hạn giữ log, quyền đọc log) và CHK069 (backup/restore trên hạ tầng thật) vẫn **CHƯA kiểm chứng**, cho
  tới khi chạy trên staging.

## 7. Các yêu cầu founder đã quyết (2026-12-03)

| Mục | Kết quả |
|---|---|
| CHK005 | Đạt: FR-011, migration 0011, validation; test `username` |
| CHK007 | Đạt: tên tự sinh, không có API kiểm tra tồn tại, trùng thì thử lại âm thầm, rate limit 30/10 phút; test `username` (6 test), E2E `stub-staff` |
| CHK015 | Đạt: FR-013a(c); test `mfa-recovery-codes`; cảnh báo trên giao diện |
| CHK037 | Đạt: test `privileged-cli` (5 test, gồm `platform.admin_added`) |
| CHK043 | Đạt ở mức diễn tập bằng khóa giả lập: test `key-rotation` (5 test); runbook cập nhật. Xoay khóa thật trên staging chưa làm |
| FR-012 | Đã so sánh trong `research.md` R-04. Đề xuất giữ danh sách offline; **chưa tích hợp** HIBP, chờ founder duyệt |

## 8. Vấn đề còn lại

1. T109 (diễn tập sự cố), T114 (kiểm thử UX với người thật), T115 (demo cho founder): cần người thật tham gia, chưa
   đánh dấu xong.
2. CHK060, CHK069 và toàn bộ G3: chờ staging và review pháp lý.
3. L3, L6, L8 (§4): mức Low, nên xử lý trước pilot.
4. Hai ảnh giao diện "Thêm người" và "Hồ sơ nhân sự" chụp trước khi bỏ ô nhập tên đăng nhập. Hành vi mới đã được
   kiểm bằng E2E.
5. Chưa bật Dependabot/Renovate: cần founder cho phép đổi cấu hình repository.
