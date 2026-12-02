# Research — 001 Foundation: Auth, Tenancy

**Ngày:** 2026-12-01, cập nhật 2026-12-02 · **Plan:** [plan.md](./plan.md) · **Spec:** [spec.md](./spec.md)

Mỗi mục theo định dạng: Quyết định / Lý do / Phương án đã cân nhắc. Phiên bản thư viện tra trên npm
registry ngày 2026-12-01. Bản vá cụ thể sẽ được ghim trong lockfile khi triển khai.

---

## R-01 · Cấu trúc monorepo

- **Quyết định:** pnpm workspaces gồm `apps/web` (Next.js), `apps/api` (HTTP server + worker: hai entrypoint của cùng một codebase), `packages/contracts` (schema Zod dùng chung, sinh OpenAPI), `packages/config` (tsconfig, eslint, quy tắc ranh giới module).
- **Lý do:** Một ngôn ngữ, chia sẻ schema giữa frontend và backend, đúng D-04. Worker dùng chung module với API nên kiểm tra quyền và tenant context không bị lặp code.
- **Đã cân nhắc:** Next.js full-stack (route handlers) — bị loại vì worker vẫn phải là tiến trình riêng và ranh giới module khó ép buộc. Tách repository — bị loại vì quá nặng cho một người.

## R-02 · Runtime và phiên bản chính

- **Quyết định:** Node.js 22 LTS. Phiên bản chính trên npm tại ngày tra cứu: Next.js 16.4, React 19.3, Fastify 5.12, Zod 4.6, Kysely 0.29, pg 8.23, pg-boss 12.40, Vitest 5.1, Tailwind CSS 4.3, @testcontainers/postgresql 12.2. TypeScript: dùng **dòng 6.0.x** (6.0.3). Dòng 7.0 mới ra; chỉ nâng lên khi typescript-eslint và các công cụ khác hỗ trợ chính thức.
- **Lý do:** Ưu tiên bản ổn định, có hệ sinh thái tương thích.
- **Đã cân nhắc:** TypeScript 7.0 (nhanh hơn) — hoãn vì rủi ro tương thích công cụ.

## R-03 · Cách xây dựng xác thực

- **Quyết định:** tự xây module `identity` **mỏng**, dựa trên primitive đã được kiểm chứng: băm mật khẩu argon2id (`@node-rs/argon2`), TOTP RFC 6238 (`otplib`), token phiên ngẫu nhiên 256-bit, CSRF (`@fastify/csrf-protection`). Quy trình đối chiếu theo OWASP ASVS (mức 2) và được rà soát độc lập trong NB-04.
- **Lý do:** Yêu cầu đặc thù khó cấu hình trong thư viện có sẵn: tài khoản tên đăng nhập kèm mã kích hoạt, thời hạn phiên theo vai trò và lấy thời hạn ngắn nhất, MFA bắt buộc theo quyền, đặt lại mật khẩu có điều kiện FR-010a, ngữ cảnh tổ chức/vai trò đang chọn gắn với RLS. Không gửi dữ liệu người dùng ra dịch vụ ngoài.
- **Đã cân nhắc:**
  - Better Auth: đầy đủ tính năng, nhưng chính sách phiên/vai trò và schema bị ràng buộc vào thư viện, khó gắn RLS ngữ cảnh.
  - Auth.js: không mạnh về mật khẩu + MFA.
  - Dịch vụ quản lý như Clerk/Auth0: dữ liệu ở nước ngoài (xung đột ưu tiên D-05), phí theo số người dùng.
  - **Rủi ro của phương án chọn:** tự xây phần nhạy cảm. Giảm thiểu bằng cách chỉ ghép primitive chuẩn, có checklist bảo mật và rà soát độc lập.

## R-04 · Mật khẩu

- **Quyết định:**
  - Băm bằng argon2id, tối thiểu m = 19 MiB, t = 2, p = 1 (mức tối thiểu OWASP khuyến nghị). Tham số lưu kèm hash để nâng cấp dần.
  - Độ dài tối thiểu 10, tối đa 128 ký tự.
  - Chặn mật khẩu phổ biến bằng **danh sách cục bộ** (danh sách công khai các mật khẩu phổ biến nhất, kèm biến thể tiếng Việt thông dụng). Đây là cách hiện thực "mật khẩu phổ biến/đã lộ" của FR-012.
- **Lý do:** Không gọi dịch vụ kiểm tra mật khẩu lộ ở nước ngoài (giảm luồng dữ liệu xuyên biên giới).
- **Đã cân nhắc:** API kiểm tra k-anonymity của dịch vụ ngoài — có thể bật sau nếu pháp lý cho phép.

## R-05 · Phiên đăng nhập, xoay vòng token, CSRF (FR-017 — ⏳ D-17c)

- **Quyết định (phương án A của D-17c):**
  - **Phiên phía máy chủ.** Cookie `__Host-session` chứa token ngẫu nhiên 256-bit, `HttpOnly; Secure; SameSite=Lax; Path=/`. DB chỉ lưu SHA-256 của token. Mọi request đều tra phiên trong DB, nên thu hồi có hiệu lực ngay.
  - **Ánh xạ "access/refresh" theo thuật ngữ founder:**
    - Token phiên đóng vai trò access token, **xoay vòng tối đa mỗi 15 phút** khi có hoạt động, và luôn xoay khi đăng nhập, xác minh MFA, xác thực lại, đổi ngữ cảnh.
    - Khi xoay, token cũ (`previous_token_hash`) còn hợp lệ trong **60 giây** ân hạn (để tránh lỗi khi nhiều request song song).
    - Token cũ dùng sau ân hạn bị coi là dấu hiệu đánh cắp: thu hồi phiên (`revoked_reason = token_reuse`), ghi audit, gửi thông báo bảo mật.
    - Khả năng "làm mới" bị giới hạn bởi idle timeout và absolute timeout.
  - **Thời hạn** tính theo bảng FR-017, lấy mức chặt nhất của các vai trò ở tổ chức đang chọn. Cờ `remember_device` chỉ bật khi người dùng xác nhận thiết bị cá nhân và mọi vai trò cho phép. Tổ chức có thể tắt.
  - **Web và API cùng origin** (reverse proxy định tuyến `/api/*`).
  - **CSRF:** SameSite=Lax + kiểm tra `Origin` + token CSRF double-submit cho request thay đổi dữ liệu.
  - **Xác thực lại:** `last_auth_at` ≤ 15 phút; vai trò bắt buộc MFA phải nhập cả mã MFA.
- **Lý do:** Thu hồi tức thì, phát hiện đánh cắp token tương đương refresh-token rotation mà không cần hai loại token. Giáo viên dùng "ghi nhớ thiết bị" không phải đăng nhập lại trong 7 ngày.
- **Đã cân nhắc:**
  - Phương án B (JWT access 10–15 phút + refresh token xoay vòng): thu hồi không tức thì, thêm độ phức tạp. Chỉ phù hợp khi có ứng dụng native.
  - API ở subdomain riêng: phức tạp CORS và cookie.

## R-06 · MFA

- **Quyết định:**
  - TOTP 6 số, bước 30 giây, cho phép lệch ±1 bước; chặn dùng lại mã trong cùng bước.
  - Secret mã hóa AES-256-GCM bằng khóa ứng dụng có phiên bản (`MFA_ENC_KEY_V1`, lấy từ secret store).
  - 10 mã khôi phục, mỗi mã 10 ký tự, lưu hash argon2id, dùng một lần.
  - Việc "bắt buộc MFA" được tính từ vai trò: QT SaaS, Chủ TT, Quản lý chi nhánh, và vai trò tương lai có quyền `users.manage` hoặc `data.export_bulk`. Phiên chưa qua MFA chỉ được vào luồng thiết lập/xác minh MFA.
- **Lý do:** Theo D-16. TOTP miễn phí, không phụ thuộc SMS.
- **Đã cân nhắc:** OTP qua SMS hoặc Zalo — tốn phí, phụ thuộc nhà cung cấp, kém an toàn hơn. WebAuthn/passkey — tốt nhưng phức tạp hơn với điện thoại cũ; xem xét sau R3.

## R-07 · Tài khoản tên đăng nhập (D-11)

- **Quyết định:**
  - `username` duy nhất toàn hệ thống, chuẩn hóa chữ thường, 4–32 ký tự `[a-z0-9._-]`. Hệ thống gợi ý tên dạng `ten.ho.123` (bỏ dấu tiếng Việt).
  - Mã kích hoạt 10 ký tự base32 (bỏ ký tự dễ nhầm), lưu hash, hết hạn 72 giờ, dùng một lần.
  - Hiển thị cho người tạo **đúng một lần**, kèm mẫu in/chụp để trao tay.
  - Lần đăng nhập đầu: nhập tên đăng nhập + mã, rồi bắt buộc đặt mật khẩu.
  - Mã đặt lại mật khẩu do quản lý tạo dùng cùng cơ chế.
- **Lý do:** Không bắt phụ huynh có email. Quản lý không bao giờ biết mật khẩu.
- **Đã cân nhắc:** quản lý đặt mật khẩu hộ — bị loại vì quản lý biết mật khẩu và người dùng thường không đổi.

## R-08 · Tách biệt tenant ở database (D-15 ✅ đã duyệt 2026-12-02)

- **Quyết định:**
  - **Role PostgreSQL:**
    - `app_owner`: role `NOLOGIN`, là chủ sở hữu mọi bảng.
    - `app_migrator`: role đăng nhập, thành viên của `app_owner`, chỉ dùng khi chạy migration.
    - `app_user` (API) và `app_job` (worker): role đăng nhập, `NOBYPASSRLS`, `NOSUPERUSER`, **không** là thành viên của `app_owner`, chỉ có quyền DML được cấp.
    - `app_platform`: role cho thao tác của QT SaaS, `NOBYPASSRLS`, chỉ có quyền trên bảng/view quản trị.
  - **Mọi bảng tenant** bật `ENABLE` + `FORCE ROW LEVEL SECURITY`. FORCE khiến **cả chủ sở hữu** cũng bị RLS áp dụng. Như vậy kể cả khi lỡ chạy bằng `app_migrator`, dữ liệu vẫn được bảo vệ; chỉ superuser hoặc role có BYPASSRLS mới vượt qua được, và ứng dụng không bao giờ dùng hai loại này.
  - **Policy RLS:** `USING` và `WITH CHECK` đều là `organization_id = current_setting('app.org_id', true)::uuid`. `WITH CHECK` chặn ghi dữ liệu sang tổ chức khác.
  - **Ngữ cảnh** đặt bằng `select set_config('app.org_id', $1, true)` với tham số bind (chống chèn), mỗi transaction một lần. Thiếu ngữ cảnh thì `current_setting` trả NULL, kết quả là 0 dòng (**fail-closed**).
  - **Danh mục phân loại bảng** (tenant/user/platform/global, data-model §2a). Bảng chưa phân loại làm CI thất bại. Có policy riêng `TO app_platform` cho `organizations`, `module_settings`, sự kiện audit nền tảng.
  - **Kiểm tra danh mục tự động (TC-45, chạy trong CI):** truy vấn `pg_class`, `pg_policies`, `pg_roles` để xác nhận:
    - mọi bảng thuộc loại tenant/user/platform đều có `relrowsecurity` và `relforcerowsecurity` bằng true, và có policy cho từng role được cấp quyền;
    - không có bảng nào trong DB nằm ngoài danh mục;
    - `app_user`/`app_job`/`app_platform` không có `rolbypassrls`, không có `rolsuper`, không sở hữu bảng nào, không là thành viên của `app_owner`.
  - **Bảng danh tính toàn cục `users`:** policy chỉ thấy chính mình hoặc người có membership trong tổ chức hiện hành. Đăng nhập dùng hàm `SECURITY DEFINER` hẹp `auth_lookup_credentials`, chủ sở hữu là `app_owner`, có `SET search_path` cố định, chỉ trả cột cần cho xác thực.
- **Lý do:** Hai lớp bảo vệ độc lập. Lỗi thiếu điều kiện lọc ở ứng dụng không làm lộ dữ liệu (TC-05).
- **Đã cân nhắc:** schema hoặc DB riêng cho từng tổ chức — bị loại theo D-15.

## R-09 · Ngữ nghĩa "không tìm thấy"

- **Quyết định:** tài nguyên ngoài phạm vi trả về **404** với body problem+json chung, giống hệt trường hợp không tồn tại. Kiểm tra quyền chạy **sau khi** RLS đã lọc theo tổ chức. Nếu tài nguyên cùng tổ chức nhưng ngoài phạm vi chi nhánh, policy layer cũng trả 404. Sự kiện từ chối được ghi audit qua kết nối riêng, vì transaction chính sẽ bị rollback.
- **Lý do:** FR-023.

## R-10 · Mô hình phân quyền

- **Quyết định:**
  - Danh mục vai trò cố định trong code: `owner`, `branch_manager`, `specialist`, `teacher`, `parent`, `admin_staff`. QT SaaS là bảng `platform_admins` riêng, không phải vai trò trong tổ chức.
  - Ma trận quyền khai báo trong code dạng `role → action[] + scope rule`, có kiểm thử sinh tự động từ `contracts/permissions.md`.
  - Phiên lưu `active_organization_id` và `active_role`. Quyền hiệu lực = quyền của `active_role` trên hợp các phạm vi được gán cho vai trò đó (FR-007).
  - Interface `SubjectAccessProvider`: từ feature 002 trở đi, module `students` đăng ký nguồn quyền theo từng trẻ (FR-008). Ở 001 chưa có bảng.
- **Phạm vi hợp lệ theo vai trò:**
  - `owner`: toàn tổ chức.
  - `branch_manager`, `teacher`: theo chi nhánh.
  - `specialist`, `admin_staff`: theo chi nhánh hoặc toàn tổ chức.
  - `parent`: theo chi nhánh (Quản lý chi nhánh gán được) hoặc toàn tổ chức; quyền thực tế theo từng trẻ (002).
- **Lý do:** Đúng kiến trúc (Role/Permission hiện thực bằng code, có version và test).
- **Đã cân nhắc:** bảng quyền cấu hình động — rủi ro leo thang quyền, chưa cần thiết.

## R-11 · Nhật ký kiểm toán

- **Quyết định:**
  - Bảng `audit_events` append-only: `app_user` chỉ có quyền `INSERT` và `SELECT`; thêm trigger chặn `UPDATE` và `DELETE` (kể cả khi lỡ cấp quyền).
  - Ghi **trong cùng transaction** với hành động thành công. Sự kiện bị từ chối hoặc thất bại ghi bằng transaction riêng.
  - Trường `before`/`after` đi qua **danh sách trắng** từng loại đối tượng. Bộ lọc chặn các khóa `password*`, `token*`, `secret*`, `code*`.
  - Index `(organization_id, created_at desc)`. Lưu tối thiểu 2 năm (giả định trong spec; chốt ở 014).
- **Lý do:** FR-026 đến FR-029.

## R-12 · Tác vụ nền

- **Quyết định:**
  - pg-boss 12 trên cùng PostgreSQL. Worker kết nối bằng role **`app_job`**, không phải role đặc quyền.
  - Chống trùng bằng `singletonKey`/khóa idempotency.
  - Retry với backoff lũy thừa, tối đa 5 lần, sau đó chuyển vào hàng chết và cảnh báo.
  - **Payload chuẩn:** `{ v, organizationId, actor: { kind: user|system, id }, ...ids, sig }`, có schema Zod theo tên job, chỉ chứa ID. Job tenant **bắt buộc** có `actor`. `system` chỉ dành cho tác nhân trong danh sách trắng (ví dụ `system:audit-verifier`). Danh mục job khai báo `tenantScoped: true|false`.
  - **Chữ ký:** `sig = HMAC-SHA256(JOB_SIGNING_KEY_Vn, jobName | organizationId | actor | idempotencyKey | hash(payload))`. Khóa có phiên bản. Worker kiểm tra chữ ký trước mọi bước khác; sai chữ ký → thất bại, không retry, cảnh báo (TC-58).
  - **Kiểm tra khi tạo job:** `organizationId` và `actor` lấy từ `TenantContext` của người tạo, **không** lấy từ input của client.
  - **Kiểm tra khi chạy** (`runTenantJob`), theo thứ tự:
    1. Job có `tenantScoped: true` nhưng thiếu `organizationId` → thất bại, không retry, cảnh báo.
    2. Tổ chức không tồn tại hoặc bị tạm ngừng → bỏ qua và ghi audit.
    3. Actor là người dùng nhưng không còn membership hoạt động trong tổ chức → từ chối, ghi audit.
    4. Hợp lệ → mở transaction, `set_config` ngữ cảnh, rồi gọi handler.
  - Job nền tảng (`tenantScoped: false`) chỉ nằm trong danh sách trắng và chạy bằng `app_job` với quyền tối thiểu (ví dụ dọn phiên hết hạn qua hàm `SECURITY DEFINER` hẹp).
- **Lý do:** FR-021a(4), FR-022b; test TC-42 → TC-44.
- **Ghi chú D-04:** contract job là JSON có schema; một service Python sau này có thể dùng cùng contract.

## R-13 · Lưu trữ tệp

- **Quyết định:**
  - Object storage tương thích S3 (MinIO cho môi trường local). Khóa đối tượng dạng `org/{orgId}/{purpose}/{uuid}`; không chứa tên tệp gốc hay tên người.
  - Bảng `file_objects` có RLS. Tải lên qua API, có kiểm tra loại và kích thước. Tải xuống bằng URL ký hết hạn ≤ 5 phút, chỉ cấp sau khi kiểm tra quyền.
  - Mã hóa phía server.
  - Ở 001 dùng cho logo tổ chức và tệp xuất dữ liệu.
- **Lý do:** FR-031, FR-021a(b).

## R-14 · Email giao dịch

- **Quyết định:**
  - Interface `EmailSender` với adapter SMTP. Môi trường local dùng Mailpit; production dùng nhà cung cấp do D-05/NB-03 quyết định.
  - Mẫu email chỉ chứa: tên tổ chức, liên kết, thời hạn. Không có dữ liệu trẻ.
  - Gửi qua job nền, có retry.
- **Lý do:** Chưa chọn nhà cung cấp (data residency, dòng 5) nhưng không chặn phát triển.

## R-15 · Xuất dữ liệu (FR-039, Hiến chương XIII)

- **Quyết định:**
  - Khung `DataExport` trong module `platform`: mỗi module đăng ký exporter `{ key, permission, columns, rows(ctx) }`.
  - Định dạng CSV (UTF-8 có BOM để Excel đọc đúng tiếng Việt) và XLSX (`exceljs`).
  - Chạy bằng job nền. Tệp lưu ở object storage, hết hạn sau 24 giờ.
  - Bắt buộc xác thực lại, có audit.
  - Chống CSV/Formula injection: thêm `'` trước giá trị bắt đầu bằng `= + - @ \t \r`.
- **Lý do:** Dữ liệu dễ dùng với công cụ trung tâm đang có (Excel).

## R-16 · Giới hạn tần suất và chống dò mật khẩu (FR-018)

- **Quyết định:**
  - Bộ đếm lưu trong DB (bảng `auth_throttles`), bền qua restart và dùng được khi chạy nhiều instance.
  - Khóa đếm gồm: `account:<hash>`, `source:<hash IP/24 hoặc IPv6 /64>`, `pair:<hash account+source>`, `code:<hash định danh mã>`.
  - Ngưỡng theo bảng FR-018. Thời gian chờ áp theo **cặp** (tài khoản, nguồn). Chỉ khóa toàn tài khoản khi ≥ 3 nguồn khác nhau cùng thất bại trong 1 giờ.
  - Khi tài khoản bị khóa: đăng nhập từ thiết bị đã biết (cookie thiết bị hợp lệ) vẫn được thử, với giới hạn riêng. Người có email được gửi liên kết mở khóa một lần.
  - Chống rải mật khẩu (password spraying): ngưỡng theo nguồn được tính trên **số tài khoản khác nhau** bị thử (> 10 tài khoản/10 phút → chặn nguồn 60 phút).
  - Phản hồi giống hệt nhau giữa các trường hợp. Thời gian xử lý được cân bằng (vẫn chạy argon2 với hash giả).
  - `@fastify/rate-limit` chỉ dùng như lớp chắn thô theo IP ở mức HTTP.
- **Lý do:** FR-018, CHK008–CHK010, CHK053–CHK054.

## R-17 · Log, giám sát lỗi, cảnh báo (D-19 Pending)

- **Quyết định:**
  - Log JSON bằng pino: danh sách trắng trường; `redact` cho header `cookie`/`authorization` và body; mỗi dòng gắn `requestId`, `organizationId`.
  - Interface `ErrorReporter`. Adapter mặc định ghi bảng `ops_error_events` (chỉ fingerprint + thông điệp đã lọc, không có dữ liệu tenant).
  - Job mỗi 5 phút so tỷ lệ lỗi với ngưỡng, rồi gửi email cảnh báo cho founder.
  - Adapter tới dịch vụ ngoài chỉ được thêm sau khi D-19 được duyệt.
- **Lý do:** FR-035 làm được ngay, không phụ thuộc quyết định còn treo.

## R-18 · Sao lưu và khôi phục

- **Quyết định:**
  - pgBackRest với repo trên object storage khác vùng/khác nhà cung cấp, mã hóa repo.
  - Full hằng tuần + differential hằng ngày + lưu trữ WAL liên tục với `archive_timeout = 60s` (RPO ≤ 15 phút, SC-008).
  - Tệp object storage được đồng bộ sang vùng backup.
  - Script diễn tập khôi phục vào môi trường trống, chạy hằng tháng (TC-13).
  - Ở local/CI chỉ diễn tập bằng container.
- **Đã cân nhắc:** WAL-G (tương đương), chỉ dùng snapshot của nhà cung cấp (phụ thuộc nhà cung cấp, khó kiểm chứng).

## R-19 · Frontend

- **Quyết định:**
  - Next.js App Router. Giao diện shadcn/ui (Radix) + Tailwind CSS 4. Font Be Vietnam Pro **tự host** (không gọi Google Fonts lúc chạy, tránh luồng dữ liệu ra ngoài).
  - PWA: manifest + service worker tối thiểu (cài lên màn hình chính, trang offline). Lưu nháp offline thuộc 005.
  - Chuỗi giao diện tiếng Việt tập trung trong `messages/vi.ts`.
  - Điều hướng theo vai trò khai báo trong `navigation.ts`, khớp spec US2-4. Mục thuộc module tắt hoặc feature chưa có thì ẩn hoặc hiện "Sắp có".
  - Kiểm tra accessibility bằng `@axe-core/playwright`.
- **Lý do:** FR-036, FR-037, mục 5 Master Requirements.

## R-20 · Kiểu API

- **Quyết định:**
  - REST JSON tại `/api/v1`. Schema Zod trong `packages/contracts`, dùng chung frontend–backend, sinh OpenAPI 3.1.
  - Lỗi theo chuẩn RFC 9457 (problem+json) với `type`/`title` chung, không lộ chi tiết nội bộ.
  - Phân trang dạng cursor.
  - Khóa lạc quan bằng trường `version` cho tổ chức/chi nhánh (edge case hai quản lý cùng sửa → 409).
- **Lý do:** Mục 6.2 (API có kiểu dữ liệu xác định, schema validation).

## R-21 · Định danh

- **Quyết định:** UUIDv7 sinh ở ứng dụng (gói `uuidv7`), không phụ thuộc phiên bản PostgreSQL. Không lộ ID tuần tự (FR-024).
- **Đã cân nhắc:** hàm `uuidv7()` có sẵn trong PostgreSQL 18 — chỉ dùng nếu nhà cung cấp cloud VN hỗ trợ PG 18.

## R-22 · Kiểm thử

- **Quyết định:**
  - Vitest cho unit test.
  - Integration test chạy với PostgreSQL thật qua Testcontainers, để RLS hoạt động thật.
  - **Bộ test tenant isolation sinh tự động** từ registry route: mỗi route khai báo `resource` và hàm tạo fixture; test thử với tổ chức/chi nhánh khác.
  - Đồng hồ có thể tiêm (injectable clock) để test hết hạn phiên.
  - E2E bằng Playwright **1.63.0** (khớp Chromium cài sẵn), khung hình 360 px và 1280 px.
  - Test bảo mật quét log/audit sau khi chạy bộ test (TC-12).
- **Lý do:** Hiến chương VII; không tuyên bố test đạt khi chưa chạy.

## R-23 · Ép buộc ranh giới module

- **Quyết định:**
  - Quy tắc dependency-cruiser: `modules/*` chỉ import `modules/<other>/index.ts`; module nghiệp vụ không import SDK nhà cung cấp (AWS, SMTP…) trực tiếp mà qua adapter trong `infra/`.
  - Chạy trong CI.

## R-24 · Triển khai và rollback

- **Quyết định:**
  - Docker Compose: `caddy` (TLS tự động), `web`, `api`, `worker`, `postgres` (hoặc dịch vụ managed), `pgbackrest`.
  - Image gắn tag theo commit.
  - Rollback = chạy lại image tag trước. Migration theo mô hình expand → contract nên phiên bản ứng dụng trước vẫn chạy được trên schema mới; chỉ chạy `down` khi cần.
  - CI chạy migration up → down → up (TC-26).
- **Lý do:** Mục 14.5, chi phí thấp.

## R-25 · Bí mật và khóa

- **Quyết định:**
  - Secret nằm trong tệp env trên server, quyền 600, không vào repo. `.env.example` chỉ chứa tên biến.
  - Khóa mã hóa MFA có phiên bản để xoay vòng.
  - Quét secret trong CI bằng gitleaks.
- **Lý do:** SR-2, SR-4.

## R-26 · Dữ liệu giả lập

- **Quyết định:**
  - Script seed tạo 2 tổ chức, mỗi tổ chức nhiều chi nhánh, đủ vai trò, có cờ `is_synthetic = true`. Tên người lấy từ danh sách giả lập, email `@example.test`.
  - Seed **từ chối chạy** khi `APP_ENV=production`.
- **Lý do:** FR-038, Hiến chương XI.

## R-27 · Thông tin thiết bị trong danh sách phiên

- **Quyết định:**
  - Hiển thị loại thiết bị và trình duyệt (phân tích User-Agent cục bộ), thời điểm hoạt động gần nhất. **Không** tra vị trí qua dịch vụ GeoIP bên ngoài.
  - "Thiết bị mới" (FR-016a) được nhận diện bằng cookie định danh thiết bị ngẫu nhiên, sống lâu, lưu hash.
- **Lý do:** Spec cho phép không hiển thị vị trí. Tránh thêm bên xử lý dữ liệu.

## R-28 · Khôi phục tài khoản 3 cấp (FR-013 → FR-013e — ⏳ D-24)

- **Quyết định:**
  - **C1:** liên kết email (token 256-bit, lưu hash, 30 phút). 5 mã khôi phục tài khoản, mỗi mã 12 ký tự base32, lưu hash argon2id, tạo khi kích hoạt tài khoản tên đăng nhập và in trên phiếu. 10 mã khôi phục MFA.
  - **C2:** bảng `recovery_requests` với `level = 'org_assisted'`. Biên bản xác minh gồm: phương thức (**chỉ gặp trực tiếp**; gọi video dễ bị giả mạo, mọi ngoại lệ cần founder duyệt), loại giấy tờ đã xem (chỉ ghi loại, không ghi số, không lưu ảnh), ghi chú, người xác minh. Có điều kiện bắt buộc người xác minh ≠ chủ tài khoản. Kết quả là mã đặt lại một lần, hết hạn 72 giờ.
  - **C3:** cùng bảng, `level = 'dual_verification'`. Cần 2 dòng `recovery_verifications` từ 2 người khác nhau, gặp trực tiếp. Người xác minh hợp lệ: Chủ TT, QL CN, người xác minh dự phòng (`memberships.is_recovery_verifier`, có MFA), hoặc QT SaaS trong các trường hợp FR-013c(d)(e). Với tài khoản nhiều tổ chức, hai người phải thuộc hai tổ chức khác nhau. `cooling_off_until = last_verified_at + 24h` (72 giờ ở trường hợp (e)).
  - **Mã chia đôi:** khi `ready`, sinh mã 2 × 10 ký tự. Nửa A chỉ hiển thị cho người xác minh 1, nửa B chỉ hiển thị cho người xác minh 2, mỗi lần một (`code_half_revealed_at`). Người dùng nhập `{ identifier, halfA, halfB, newPassword }`. Không ai nắm mã đầy đủ. Trường hợp chỉ QT SaaS xác minh: nửa B không bao giờ hiển thị cho QT SaaS, mà gửi qua kênh còn đăng ký hoặc thư bảo đảm tới địa chỉ pháp nhân (`half_b_delivery`); thời gian chờ 72 giờ tính từ khi gửi. Nhờ vậy QT SaaS không thể chiếm tài khoản Chủ TT (FR-025). Một job nền gửi thông báo và chuyển trạng thái khi hết thời gian chờ. Chủ tài khoản hủy được bằng liên kết trong thông báo, hoặc trong ứng dụng nếu còn phiên.
  - **Trạng thái:** `pending_verification → cooling_off → ready → completed | cancelled | expired` (hết hạn sau 7 ngày nếu không đủ xác minh).
  - Hoàn tất → FR-013d: thu hồi phiên, vô hiệu token, audit, thông báo.
- **Lý do:** Không có điểm phụ thuộc duy nhất. Không có quản trị viên đơn lẻ nào chiếm được tài khoản thuộc nhiều tổ chức. Biên bản không lưu giấy tờ tùy thân (giảm thiểu dữ liệu). Mẫu biên bản cần luật sư xem.
- **Đã cân nhắc:**
  - Chỉ QT SaaS khôi phục: tạo điểm phụ thuộc duy nhất, founder đã từ chối.
  - Câu hỏi bảo mật: kém an toàn.
  - OTP qua SMS: tốn phí, phụ thuộc D-10.

## R-29 · Bảo vệ nhật ký kiểm toán (FR-028a)

- **Quyết định:**
  - Thêm cột `seq bigint` (tăng dần theo tổ chức), `prev_hash bytea`, `row_hash bytea`, với `row_hash = SHA-256(prev_hash || nội dung chuẩn hóa)`. Chuỗi liên kết được tính trong hàm `SECURITY DEFINER` của `app_owner`, khóa theo tổ chức để không bị chèn đồng thời.
  - Job hằng ngày kiểm tra lại chuỗi, cảnh báo nếu đứt. Hash cuối mỗi ngày được ghi vào bảng `audit_anchors` và vào log vận hành (lưu ngoài DB) để phát hiện cả trường hợp viết lại toàn bộ chuỗi.
  - Giữ quyền INSERT/SELECT và trigger chặn UPDATE/DELETE.
- **Lý do:** Phát hiện sửa đổi kể cả bởi người có quyền DB (TC-54), chi phí thấp.

## R-30 · Kiểm tra tệp tải lên (FR-031a)

- **Quyết định:**
  - Xác định định dạng theo magic bytes (gói `file-type`). Danh sách trắng theo mục đích (logo: PNG/JPEG/WebP).
  - Giới hạn kích thước kiểm tra ngay từ luồng stream.
  - Ảnh được giải mã và mã hóa lại bằng `sharp` (loại metadata, EXIF, nội dung ẩn), giới hạn kích thước điểm ảnh.
  - Từ chối SVG, PDF, tệp nén, tệp thực thi ở 001.
  - Tài liệu nhạy cảm (002) sẽ thêm quét mã độc (ví dụ ClamAV), quyết định ở plan 002.
- **Lý do:** CHK041, CHK056.

## R-31 · Thông báo bảo mật (FR-016a, FR-016b)

- **Quyết định:**
  - Bảng `security_notifications` (module identity) phục vụ thông báo trong ứng dụng; email gửi qua job `email.send` theo mẫu cố định.
  - Đây là thông báo **cá nhân**, không thuộc tổ chức nào, không có RLS tenant; policy là `user_id = app.user_id`.
  - Module thông báo chung (005/009) sẽ là module riêng; thông báo bảo mật không phụ thuộc module đó.

## R-32 · Phản ứng sự cố, bí mật, mô hình đe dọa (FR-035a → FR-035d)

- **Quyết định:**
  - Runbook `infra/runbooks/incident.md`: các mức độ, người chịu trách nhiệm (founder), thời hạn (thông báo founder ≤ 1 giờ), các bước cô lập (thu hồi phiên theo tổ chức/tài khoản, tạm ngừng tổ chức, xoay vòng khóa), lưu bằng chứng, rà soát sau sự cố. Có công cụ quản trị: lệnh CLI có audit để thu hồi toàn bộ phiên của một tổ chức/tài khoản.
  - Bí mật: tệp env trên server, quyền 600, chủ sở hữu là user dịch vụ; khóa MFA và khóa ký có phiên bản (`*_V1`, `*_V2`) để xoay vòng không gián đoạn; lịch xoay vòng 12 tháng; gitleaks trong CI.
  - Lỗ hổng phụ thuộc: `pnpm audit` + Dependabot/Renovate; thời hạn vá theo FR-035c.
  - Header bảo mật bằng `@fastify/helmet` và cấu hình Next.js (CSP, `frame-ancestors 'none'`, HSTS).
  - Mô hình đe dọa ở `threat-model.md` (STRIDE rút gọn) trong thư mục spec.

## Kết luận

Không còn mục NEEDS CLARIFICATION. Các phụ thuộc vào quyết định còn Pending được cô lập bằng interface:

| Pending | Ảnh hưởng tới 001 | Cách xử lý |
|---|---|---|
| D-05 nhà cung cấp cloud | Chỉ môi trường production | Phát triển trên Docker local; chọn sau đánh giá pháp lý |
| D-17c mô hình phiên | FR-017, R-05 | Thiết kế theo phương án A; phải được duyệt trước implement |
| D-24 khôi phục tài khoản | FR-013 → FR-013e, R-28 | Thiết kế 3 cấp; phải được duyệt trước implement |
| D-19 giám sát lỗi | Adapter ErrorReporter | Mặc định nội bộ (R-17) |
| Nhà cung cấp email | Adapter EmailSender | SMTP chung; chọn khi có kết luận pháp lý |
