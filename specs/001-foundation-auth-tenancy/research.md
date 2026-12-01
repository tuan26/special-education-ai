# Research — 001 Foundation: Auth, Tenancy

**Ngày:** 2026-12-01 · **Plan:** [plan.md](./plan.md) · **Spec:** [spec.md](./spec.md)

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

## R-05 · Phiên đăng nhập và CSRF

- **Quyết định:**
  - Cookie `__Host-session` chứa token ngẫu nhiên 256-bit, `HttpOnly; Secure; SameSite=Lax; Path=/`. DB chỉ lưu SHA-256 của token.
  - Mỗi request tra phiên trong DB, nên thu hồi có hiệu lực ngay (SC-004 ≤ 1 phút).
  - `last_seen_at` cập nhật tối đa mỗi phút một lần.
  - Thời hạn khi không hoạt động và thời hạn tuyệt đối tính theo bảng FR-017 tại thời điểm tạo phiên và khi đổi vai trò/tổ chức (lấy giá trị ngắn nhất).
  - Web và API **cùng origin**: reverse proxy định tuyến `/api/*` tới API.
  - CSRF: SameSite=Lax + kiểm tra header `Origin` + token CSRF (double-submit) cho mọi request thay đổi dữ liệu.
  - Xác thực lại (step-up): `last_auth_at` ≤ 15 phút cho thao tác nhạy cảm.
- **Lý do:** Token opaque dễ thu hồi hơn JWT. Cùng origin giúp cookie và CSRF đơn giản.
- **Đã cân nhắc:** JWT không trạng thái — không đáp ứng yêu cầu thu hồi tức thì. Đặt API ở subdomain riêng — phức tạp CORS/cookie.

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

## R-08 · Tách biệt tenant ở database (D-15 Pending — phương án A được dùng làm cơ sở thiết kế)

- **Quyết định:**
  - Các role PostgreSQL:
    - `app_migrator`: chủ sở hữu schema, chỉ dùng cho migration.
    - `app_user`: role của ứng dụng, `NOBYPASSRLS`, không sở hữu bảng.
    - `app_platform`: role cho thao tác của QT SaaS. Chỉ được cấp quyền trên `organizations`, `module_settings`, `platform_admins` và view thống kê đếm số lượng; **không có quyền** trên bảng nghiệp vụ của tenant. FR-025 được thực thi ở tầng DB.
  - Mọi bảng tenant: `ENABLE` + `FORCE ROW LEVEL SECURITY`, policy `organization_id = current_setting('app.org_id')::uuid`.
  - Mỗi request/tác vụ chạy trong transaction gọi `set_config('app.org_id', …, true)` và `set_config('app.user_id', …, true)`. Biến cục bộ theo transaction nên an toàn với connection pool. Thiếu ngữ cảnh → `current_setting` trả NULL → không thấy dòng nào (**fail-closed**).
  - Bảng danh tính toàn cục `users`: policy chỉ thấy chính mình hoặc người có membership trong tổ chức hiện hành.
  - Đăng nhập dùng hàm `SECURITY DEFINER` hẹp `auth_lookup_credentials(identifier)`, chỉ trả cột cần cho xác thực.
- **Lý do:** Hai lớp bảo vệ. Lớp DB vẫn chặn khi code quên điều kiện lọc (US3-4, TC-05).
- **Đã cân nhắc:** chỉ lọc ở ứng dụng — một lớp, dễ sót. Schema hoặc DB riêng cho từng tổ chức — xem D-15.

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
  - pg-boss 12 trên cùng PostgreSQL. Chống trùng bằng `singletonKey`/khóa idempotency do nghiệp vụ đặt.
  - Retry với backoff lũy thừa, tối đa 5 lần, sau đó chuyển vào hàng chết (dead-letter) và cảnh báo.
  - Mọi job có payload `{ organizationId?, actorUserId?, … }`. Wrapper `runTenantJob` mở transaction và đặt ngữ cảnh RLS trước khi gọi handler. Job không có `organizationId` chỉ dành cho tác vụ nền tảng có danh sách trắng.
  - Payload không chứa dữ liệu nhạy cảm, chỉ chứa ID.
- **Lý do:** FR-034, FR-021a. Không cần Redis.
- **Ghi chú D-04 (AI độc lập ngôn ngữ):** contract job là JSON có schema. Service Python tương lai có thể dùng cùng contract (qua bảng hàng đợi riêng cho AI hoặc HTTP nội bộ, thiết kế ở 006).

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

## R-16 · Giới hạn tần suất và khóa tài khoản

- **Quyết định:**
  - `@fastify/rate-limit` theo IP (bộ nhớ trong; đủ cho 1 instance, ghi rõ giới hạn này).
  - Bộ đếm theo **định danh** lưu trong DB (bảng `auth_throttles`, khóa là hash của định danh) để bền qua restart.
  - Khóa tăng dần sau 5 lần sai: 1 → 5 → 15 → 60 phút.
  - Phản hồi giống nhau dù tài khoản có tồn tại hay không. Thời gian xử lý cũng được cân bằng (vẫn chạy argon2 với hash giả).
- **Lý do:** FR-018, SR-3.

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

## Kết luận

Không còn mục NEEDS CLARIFICATION. Các phụ thuộc vào quyết định còn Pending được cô lập bằng interface:

| Pending | Ảnh hưởng tới 001 | Cách xử lý |
|---|---|---|
| D-05 nhà cung cấp cloud | Chỉ môi trường production | Phát triển trên Docker local; chọn sau đánh giá pháp lý |
| D-15 mô hình tenant | Thiết kế DB | Plan dùng phương án A (đề xuất). Nếu founder chọn khác thì plan phải sửa **trước** khi implement |
| D-19 giám sát lỗi | Adapter ErrorReporter | Mặc định nội bộ (R-17) |
| Nhà cung cấp email | Adapter EmailSender | SMTP chung; chọn khi có kết luận pháp lý |
