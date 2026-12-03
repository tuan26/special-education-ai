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
- **So sánh bổ sung (2026-12-03, theo yêu cầu founder; CHƯA tích hợp, chờ duyệt):**

  | Tiêu chí | (1) Danh sách offline (đang dùng) | (2) HIBP Pwned Passwords, k-anonymity |
  |---|---|---|
  | Bảo mật | Chỉ chặn mật khẩu phổ biến có trong danh sách; bỏ sót mật khẩu đã lộ nhưng ít gặp | Phủ hơn 900 triệu mật khẩu đã lộ thực tế; phát hiện tốt hơn nhiều |
  | Quyền riêng tư | Không có dữ liệu nào rời hệ thống | Chỉ gửi 5 ký tự đầu của SHA-1; không gửi mật khẩu hay hash đầy đủ. Bật padding để che kích thước phản hồi. Vẫn tạo luồng dữ liệu (siêu dữ liệu, IP máy chủ) ra nước ngoài và cần ghi vào hồ sơ đánh giá tác động theo Nghị định 13 |
  | Chi phí | 0 | API mật khẩu miễn phí, không cần khóa (khác với API tra e-mail, vốn trả phí) |
  | Độ tin cậy | Không phụ thuộc mạng | Phụ thuộc mạng và dịch vụ bên thứ ba. Cần timeout ngắn (≤ 1 s) và chính sách khi lỗi: cho qua nhưng vẫn áp danh sách offline |
  | Phụ thuộc ngoài | Không | Có; phải thêm host vào danh sách cho phép và theo dõi thay đổi điều khoản |
  | Phương án lai | — | Tải bộ dữ liệu hash về và tra cục bộ: không có luồng dữ liệu, nhưng tốn khoảng 40 GB lưu trữ và phải cập nhật định kỳ |

  **Đề xuất:** giữ (1) cho Release 1. Nếu founder duyệt, bật (2) trước pilot (theo cờ cấu hình, mặc định tắt) sau khi
  ghi nhận luồng dữ liệu xuyên biên giới. Phương án lai chỉ đáng làm khi có hạ tầng lưu trữ riêng.

## R-05 · Session, access token, refresh token, CSRF (FR-017 — D-17c ✅)

- **Quyết định:**
  - **Session** (bảng `sessions`) là nguồn sự thật: người dùng, ngữ cảnh, idle/absolute, `remember_device`, trạng thái thu hồi, `refresh_family_id`.
  - **Access token:** chuỗi ngẫu nhiên 256-bit, sống **15 phút**, nằm trong cookie `__Host-at` (`HttpOnly; Secure; SameSite=Lax; Path=/`). DB lưu SHA-256. Mỗi request tra access token → session, nên thu hồi có hiệu lực ngay. Không dùng JWT, để không có token "còn hạn nhưng đã bị thu hồi".
  - **Refresh token:** chuỗi ngẫu nhiên 256-bit, **dùng một lần**, nằm trong cookie `__Secure-rt` (`HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth/refresh`). Tiền tố `__Host-` bắt buộc `Path=/` nên không dùng được cho cookie giới hạn đường dẫn; `__Secure-` vẫn bắt buộc `Secure` và HTTPS.
    - Mỗi lần gọi `/auth/refresh`: refresh token cũ bị đánh dấu đã dùng, sinh cặp access + refresh mới cùng `refresh_family_id`. Bảng `refresh_tokens` lưu hash, trạng thái và token cha.
    - Dùng lại refresh token đã dùng → thu hồi session (`token_reuse`) + thông báo bảo mật.
    - Hai request làm mới song song: chấp nhận token vừa bị thay trong **10 giây** nếu cùng thiết bị (cookie thiết bị) và trả lại đúng cặp token đã cấp, không sinh nhánh mới. Đây là xử lý race condition, không phải ân hạn để dùng lại. *(Triển khai: DB chỉ lưu hash nên không trả lại được cặp token đã cấp; request thua trả `409 conflict`, không thu hồi phiên, không sinh nhánh mới; tab kia đã có cookie mới nên client chỉ cần thử lại request gốc.)*
  - **Client:** fetch wrapper tự gọi `/auth/refresh` khi nhận `401 access_token_expired`, rồi thử lại request một lần. Người dùng không nhận thấy việc làm mới.
  - **Không lưu token** trong localStorage, sessionStorage, IndexedDB hay Cache Storage của service worker. Service worker không cache response của `/api/*` có xác thực.
  - **Thời hạn** theo bảng FR-017, lấy mức chặt nhất của các vai trò ở tổ chức đang chọn. Idle tính từ `last_seen_at`. Refresh token hết hạn tại `min(now + idle, absolute_expires_at)`.
  - **CSRF:** cookie SameSite + kiểm tra `Origin` + token CSRF double-submit cho request thay đổi dữ liệu.
  - **Xác thực lại:** `last_auth_at` ≤ 15 phút; vai trò bắt buộc MFA phải nhập cả mã MFA.
- **Lý do:** Đáp ứng yêu cầu founder tách access/refresh/session. Thu hồi tức thì. Phát hiện đánh cắp bằng refresh-token reuse detection. Giáo viên không phải đăng nhập lại khi còn trong hạn "ghi nhớ thiết bị".
- **Đã cân nhắc:** JWT access token (không thu hồi tức thì được); một token phiên duy nhất xoay vòng (không đáp ứng yêu cầu tách access/refresh).

## R-06 · MFA và phương thức dự phòng

- **Quyết định:**
  - Bảng `mfa_factors`: mỗi người dùng **tối đa 2 thiết bị xác thực** TOTP (FR-013a(d)). Secret mã hóa AES-256-GCM bằng khóa có phiên bản. Chặn dùng lại mã trong cùng bước (theo từng factor).
  - TOTP 6 số, bước 30 giây, cho phép lệch ±1 bước.
  - 10 mã khôi phục MFA (argon2id, dùng một lần).
  - Vai trò bắt buộc MFA (D-16) và tài khoản thuộc nhiều tổ chức phải có ≥ 2 phương thức khôi phục (FR-013c(a)): mã khôi phục, cộng email đã xác minh hoặc thiết bị thứ hai. Thiếu → cổng chặn quyền quản trị.
- **Đã cân nhắc:** SMS/Zalo OTP (tốn phí, kém an toàn); WebAuthn/passkey (xem xét sau R3).

## R-07 · Tài khoản tên đăng nhập (D-11)

- **Quyết định:**
  - `username` duy nhất toàn hệ thống, chuẩn hóa chữ thường, 4–32 ký tự `[a-z0-9._-]`. Hệ thống gợi ý tên dạng `ten.ho.123` (bỏ dấu tiếng Việt).
  - Mã kích hoạt 10 ký tự base32 (bỏ ký tự dễ nhầm), lưu hash, hết hạn 72 giờ, dùng một lần.
  - Hiển thị cho người tạo **đúng một lần**, kèm mẫu in/chụp để trao tay.
  - Lần đăng nhập đầu: nhập tên đăng nhập + mã, rồi bắt buộc đặt mật khẩu.
  - Mã đặt lại C2 do quản lý cấp dùng định dạng mã tương tự nhưng hết hạn 24 giờ và gắn với biên bản xác minh (R-28, FR-013b).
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

## R-28 · Khôi phục tài khoản (FR-013 → FR-013e — D-24 ✅)

- **Quyết định:**
  - **C1:** email (token 256-bit, lưu hash, 30 phút); 5 mã khôi phục tài khoản (12 ký tự base32, argon2id) cho tài khoản tên đăng nhập; 10 mã khôi phục MFA; tối đa 2 thiết bị xác thực.
  - **C2:** bảng `recovery_requests` (chỉ cấp tổ chức hỗ trợ), điều kiện: tài khoản chỉ thuộc tổ chức hiện hành và không có vai trò bắt buộc MFA. Biên bản `recovery_verifications`: phương thức `in_person`, loại giấy tờ (không lưu số hay ảnh), người xác minh ≠ chủ tài khoản. Mã đặt lại một lần, 24 giờ.
  - **C3:** **không triển khai trong 001** (cờ `recovery_c3` tắt). Lý do theo đánh giá D-24: khi founder vừa là QT SaaS vừa có quyền hạ tầng, không thể bảo đảm kiểm soát hai người thật sự độc lập. Mọi cơ chế chia mã đều có thể bị người có quyền DB/log/email vượt qua. Gặp trực tiếp giữa nhiều tổ chức và thư bảo đảm tốn chi phí vận hành.
  - **Thay vào C3:** phòng ngừa (FR-013c(a)) + **thay thế tài khoản** (bảng `account_replacements`): vô hiệu tư cách cũ, tạo tài khoản mới qua lời mời/tên đăng nhập như bình thường, chuyển quyền Chủ TT nếu cần, audit liên kết cũ–mới.
- **Rủi ro còn lại:** người có quyền hạ tầng (founder) về kỹ thuật vẫn sửa được dữ liệu xác thực trực tiếp trong DB. Giảm thiểu: truy cập DB production chỉ qua quy trình break-glass có ghi log; neo chuỗi hash audit ra ngoài DB (R-29); ghi nhận trong `threat-model.md` (TH-21).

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
