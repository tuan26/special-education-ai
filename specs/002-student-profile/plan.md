# Implementation Plan: Hồ sơ trẻ và kết quả đánh giá

**Branch**: `002-student-profile` (thư mục spec; chưa tạo nhánh git) | **Date**: 2026-12-03 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/002-student-profile/spec.md` (quyết định founder Q1–Q3 + Clarifications lần 2 + FQ-1 → FQ-7 lần 3, 2026-12-03)

**Trạng thái**: Founder đã trả lời FQ-1 → FQ-7 và đồng ý định hướng thay đổi contract 001 (2026-12-03, lần 3; D-33, D-34). Plan cập nhật theo các quyết định này; không thay đổi quan trọng nào khác.
**Chưa được chạy `/speckit-implement`.**

## Summary

002 xây hồ sơ trẻ — nguồn dữ liệu gốc cho 003–010 — trên nền 001, gồm: trẻ + vòng đời theo học + chuyển chi nhánh; người
giám hộ, quan hệ, **xác minh quan hệ (V1)** và liên kết tài khoản phụ huynh; **phân công = nguồn quyền theo trẻ**; quyền
theo phần hồ sơ **S0/S1/S2/S2F/S3M/S3** (S2F = nhóm S2-GĐ của spec FR-025a; S3M = siêu dữ liệu S3) thực thi **hai lớp** (service + RLS với hàm `app_student_levels`), "mở có lý do"
30 phút cho S3; **đồng ý theo mục đích** và **consent gate** dùng chung (chặn AI); sổ yêu cầu dữ liệu + runbook; hồ sơ phát
triển 9 lĩnh vực + các mục có cấu trúc có phiên bản và nhãn nguồn N1–N6; hồ sơ khám lưu nguyên văn, xác minh người thứ hai,
khuyến nghị chia sẻ cho giáo viên; tài liệu quét mã độc cục bộ (ClamAV); dòng thời gian dùng chung; nhập Excel/CSV qua
staging + pg-boss, idempotent, hoàn tác 48 giờ; xuất theo quyền và bí danh hóa; seed giả lập 140 trẻ / 7 chi nhánh.
Không AI, không dịch vụ ngoài, không dữ liệu thật.

## Technical Context

**Language/Version**: TypeScript 6.0.x, Node.js 22 LTS (giữ nguyên 001).

**Primary Dependencies**: giữ toàn bộ stack 001 (Fastify 5, Zod 4, Kysely 0.29, pg-boss 12, exceljs 4.4.0, file-type 22,
sharp 0.35, @fastify/multipart, Next.js 16, React 19, Tailwind 4). **Thêm** (MIT/ISC trừ ghi chú, chi phí 0, R2-10/11/14):
`yauzl` (tiền kiểm ZIP), `heic-decode` (HEIC → ảnh; libde265 LGPL-3.0 phía máy chủ), `pdfkit` (PDF tóm tắt), `archiver`
(ZIP gói xuất; đã có trong cây qua exceljs). Dịch vụ hạ tầng mới: container **ClamAV** (`clamd`, GPL-2.0).

**Storage**: PostgreSQL 16+ (RLS FORCE, role 001); kho tệp 001 (`file_objects`, khóa `org/{orgId}/{purpose}/{uuid}`);
IndexedDB trên thiết bị chỉ cho nháp S0–S2 (R2-16).

**Testing**: Vitest (unit), Vitest + Testcontainers PostgreSQL (integration/isolation/security), Playwright 1.63.0 + axe
(E2E 360/1280 px), dependency-cruiser (ranh giới 3 module mới), gitleaks, `pnpm audit`.

**Target Platform**: như 001 (Docker Compose; trình duyệt di động Android tầm trung/iOS Safari + máy tính; PWA).

**Project Type**: Web application (PWA + HTTP API + worker) trong monorepo hiện có.

**Performance Goals**: thẻ trẻ và danh sách ≤ 200 trẻ dùng được ≤ 3 giây trên 4G (SC-012); API p95 < 300 ms ở quy mô
pilot với RLS theo trẻ; lô nhập 150 dòng xử lý nền < 60 giây (SC-002 ≤ 20 phút cho cả thao tác người dùng); mất quyền
hiệu lực ở request kế tiếp (SC-004 ≤ 1 phút trên mọi thiết bị nhờ kiểm tra tại DB mỗi request).

**Constraints**: không dữ liệu thật (FR-069 khóa mặc định tắt); không gọi dịch vụ ngoài/AI; không gửi tệp ra ngoài để quét;
dữ liệu trẻ không vào URL/log/thông báo (FR-072); chỉ thêm bảng của 002 (Hiến chương XII); hạ tầng pilot ≤ 3,5 triệu
đồng/tháng (ClamAV: hàng đợi + giới hạn đồng thời; chỉ đề xuất thêm RAM khi benchmark T176 chứng minh cần và founder duyệt — FQ-5).

**Scale/Scope**: 1 tổ chức pilot, 7 chi nhánh, ~150–1.400 trẻ (≤ 200/CN), ~100–300 người dùng; ~22 màn hình mới
(danh sách/tạo/chi tiết 7 tab, thẻ trẻ, nháp, giám hộ/xác minh, đồng ý, yêu cầu dữ liệu, hồ sơ khám, mở có lý do, nhập
5 bước, chuyển chi nhánh, lịch sử truy cập, "Con của tôi", cài đặt); 3 module backend; 7 migration; 33 bảng tenant + 1
platform + 3 global.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.* Đối chiếu Hiến chương **v1.2.0**. Kết quả trước
và sau thiết kế: **ĐẠT** (founder đã trả lời FQ-1 → FQ-7 và đồng ý định hướng contract 001, 2026-12-03).

| # | Nguyên tắc | Cách plan đáp ứng | Kết quả |
|---|---|---|---|
| I | An toàn của trẻ | Hồ sơ khám chép **nguyên văn**, nhãn "Theo [cơ sở], ngày", không trường/đường nào tạo hay suy diễn chẩn đoán (TC-09, R2-08); hồ sơ lấy trẻ làm trung tâm (9 lĩnh vực, điểm mạnh, sở thích, động lực); trạng thái "Chưa biết/Chưa đánh giá/Chưa có dữ liệu"; lưu ý an toàn nổi bật; khi rút đồng ý, lưu ý `essential_safety` không bị tự xóa, chỉ tiếp tục hiển thị tối thiểu khi căn cứ đã xác nhận (FR-018c, FQ-4/6) | Đạt |
| II | Privacy by Design | Đánh giá dữ liệu cá nhân data-model §6; S-level là thuộc tính kiến trúc (tách bảng + hàm DB); tối thiểu hóa (bằng chứng xác minh chỉ lưu loại; staging xóa sau 7 ngày; nháp thiết bị S0–S2); đồng ý theo mục đích trước xử lý; không dữ liệu thật (FR-069 trigger DB); bí danh hóa ghi rõ "không phải ẩn danh"; quét mã độc cục bộ | Đạt |
| III | Con người phê duyệt AI | Không AI trong 002; consent gate chặn M5; nguồn N6 khóa; "góc nhìn tối thiểu cho AI" chỉ trả khi gate cho phép | Đạt (không áp dụng xử lý AI) |
| IV | Bằng chứng | 002 không có nội dung chuyên môn; chỉ lưu **tên** công cụ đánh giá, không bộ câu hỏi/thang điểm có bản quyền; không đánh giá hiệu quả phương pháp | Đạt |
| V | Trải nghiệm giáo viên | Thẻ trẻ một màn hình, ≤ 2 chạm; thêm sở thích ≤ 30 giây (1 trường + chọn nhanh, nguồn mặc định N3); tạo trẻ 3 bước/4 trường, lưu nháp; nhập Excel thay vì nhập lại; mobile-first 360 px; trạng thái tải/rỗng/lỗi/offline. Giảm việc cho giáo viên: không bắt giáo viên nhập hành chính | Đạt |
| VI | Tenant isolation 11 kênh | Xem bảng "Tách biệt tenant theo kênh" bên dưới; mọi bảng mới RLS ENABLE+FORCE, phân loại trong registry (TC-45); `app_user`/`app_job` không BYPASSRLS; ngữ cảnh thiếu/sai/giả mạo → từ chối (TC-06); test chéo tenant + chéo chi nhánh + chéo trẻ; job mang ngữ cảnh đã ký | Đạt |
| VII | Test-first | Thứ tự tasks: test quyền theo trẻ, parity, RLS, consent gate, chuyển chi nhánh, nhập viết **trước** triển khai; TC-01 → TC-28 | Đạt |
| VIII | Đơn giản | Modular monolith, **3 module** (không vòng phụ thuộc nhờ cổng `ConsentSubjectDirectory`); một bảng mục có cấu trúc + một bảng phiên bản; trạng thái đồng ý tính khi đọc; không Redis/search engine/pg_trgm; ClamAV là hạ tầng duy nhất thêm, có lý do (Complexity Tracking) | Đạt |
| IX | Truy vết | Audit append-only của 001 với danh mục action 002 (api-v1 §10); xem S3/tải tệp ghi từng lần; S1–S2 gộp 15 phút; phiên bản cho hồ sơ phát triển/mục/khuyến nghị; hồ sơ khám đã xác minh bất biến; lịch sử truy cập theo trẻ | Đạt |
| X | Chi phí, không khóa nhà cung cấp | Không dịch vụ trả phí; thư viện mã nguồn mở; `MalwareScanner`, `SpreadsheetReader`, `FileStorage` qua interface; ClamAV qua hàng đợi, giới hạn đồng thời; nâng RAM chỉ sau benchmark T176 + founder duyệt (FQ-5) | Đạt |
| XI | Không dữ liệu giả mạo | Seed 140 trẻ giả lập có cờ, chặn production; tệp nhập/hồ sơ khám/tệp mẫu đánh dấu GIẢ LẬP; hệ thống không tự điền/suy đoán (FR-043) | Đạt |
| XII | Tăng dần | Chỉ tạo bảng của 002; điểm mở rộng 003–010 là interface/loại sự kiện, không bảng/màn hình của feature khác; lát cắt US1 → US11 dùng/kiểm thử độc lập | Đạt |
| XIII | Xuất dữ liệu | Exporter `students.*` vào khung 001; trọn bộ một trẻ (JSON+CSV+PDF+tệp gốc); xác thực lại, audit, 24 giờ, chống formula injection | Đạt |
| — | Ưu tiên sản phẩm (M-2) | Quyết định FQ-1 → FQ-7 của founder; UX ưu tiên trải nghiệm hơn CRUD (FR-009a, FR-081a, FR-083, FR-083b) trong giới hạn quyền | Đạt |

### Tách biệt tenant theo kênh (Hiến chương VI)

| Kênh | Cách tách trong 002 |
|---|---|
| (1) Database | RLS tenant + RLS theo trẻ (`app_student_levels`) trên mọi bảng; hàm `SECURITY DEFINER` hẹp lọc theo `app.org_id`; trigger dữ liệu thật |
| (2) API | `tenantRoutes` + `requireTenantContext`; 404 ngoài phạm vi; route matrix tự động gồm route 002 |
| (3) Object storage | Khóa `org/{orgId}/…`; liên kết ≤ 5 phút sau `canRead` theo mức; tệp chưa quét sạch không cấp liên kết |
| (4) Tác vụ nền | `enqueueTenantJob` (ngữ cảnh + vai trò đã ký); `runTenantJob` kiểm lại; job system chỉ tác nhân trong danh sách trắng |
| (5) Bộ nhớ đệm | Không dùng cache phía máy chủ; service worker không cache `/api/*`; nháp IndexedDB theo người dùng, xóa khi đăng xuất/mất quyền |
| (6) Xử lý AI | Không có; gate M5 chặn; "góc nhìn tối thiểu" theo tổ chức của ngữ cảnh |
| (7) RAG/vector | Không dùng |
| (8) Nhập/xuất | Lô gắn tổ chức + người nhập; dòng ngoài phạm vi CN = lỗi; exporter chạy trong ngữ cảnh người yêu cầu |
| (9) Thông báo | `in_app_notifications` RLS theo tổ chức + người dùng; nội dung không có dữ liệu trẻ |
| (10) Log và nhật ký | Log đã lọc (không tên/ngày sinh/nội dung/tên tệp — leak-scan); audit theo tổ chức, `branch_id` tại thời điểm sự kiện |
| (11) Sao lưu/khôi phục | Theo 001 (toàn hệ thống, không ghép giữa tổ chức); tệp ClamAV không lưu dữ liệu trẻ |

## Thay đổi contract 001

Founder **đồng ý định hướng** 7 thay đổi ngày 2026-12-03 (D-34). Quy tắc: bổ sung tương thích ngược đúng phạm vi bảng dưới →
triển khai không cần hỏi lại; **breaking change hoặc đổi chính sách bảo mật đã duyệt → dừng, trình founder**. Không dòng nào
dưới đây là breaking change. Regression test chạy trong T039 (và lại ở T164) trước khi mở lane.

| # | Contract cũ (001) | Contract mới | Lý do | Module ảnh hưởng | Tương thích ngược | Regression test |
|---|---|---|---|---|---|---|
| 1 | `withDbContext(db, { organizationId, userId }, fn)`; RLS chỉ biết tổ chức + người dùng | Thêm `activeRole?` → `app.active_role`; hàm `app_current_role()`; payload job tenant thêm `activeRole` (ký HMAC khi có) | Người nhiều vai trò; RLS theo trẻ cần vai trò đang chọn (R2-03) | `db`, `platform/jobs`, mọi route tenant | Có: tham số tùy chọn; thiếu → NULL, policy 001 không đọc biến này; job cũ không có `activeRole` vẫn hợp lệ | `apps/api/tests/integration/tenant-context.test.ts`, `apps/api/tests/integration/jobs-tenant.test.ts`, `apps/api/tests/isolation/forged-context.test.ts`, `apps/api/tests/isolation/rls-fail-closed.test.ts` |
| 2 | `Grant = "O" \| "B" \| "self" \| null`; ma trận action 001 | Thêm grant `PC/PCL/PCT/LK/R`, action 002, quy tắc MFA cho action 002 (`contracts/permissions.md` §2) | Quyền theo từng trẻ (FR-022, FR-033) | `authz`, `students`, `consent`, `imports` | Có: chỉ thêm; mọi ô của 001 giữ nguyên; ma trận R0 không bị nới (Chuyên gia CN chỉ S0 là thu hẹp trong 002) | `apps/api/tests/unit/authz/policy-matrix.test.ts`, `apps/api/tests/unit/authz/subject-access.test.ts`, `apps/api/tests/isolation/route-matrix.test.ts`, `apps/api/tests/security/mfa-pending-routes.test.ts` |
| 3 | `platform/files`: `sanitizeImage` chỉ cho logo; quyền tải `if/else` theo `purpose` trong `download.ts` | `registerFilePurpose` (`canRead`, `scan`), `storeUpload` chung (PDF/ảnh/HEIC), `file_objects.scan_status` (`not_required\|pending\|clean\|infected\|failed`, mặc định `not_required`), `MalwareScanner`, vùng cách ly, hàng đợi quét giới hạn đồng thời (FR-051a) | Tài liệu y tế, ảnh trẻ, tệp nhập phải quét mã độc (FR-051, FR-056a) | `platform/files`, `tenancy` (logo), `students`, `imports` | Có: logo giữ nguyên hành vi (`not_required`); mục đích 001 không bị quét/chặn thêm | `apps/api/tests/security/email-file-access.test.ts`, `apps/api/tests/integration/tenancy/org-settings.test.ts`, `apps/api/tests/isolation/channels.test.ts` |
| 4 | `platform/export`: exporter một tệp CSV/XLSX | Thêm `registerBundleExporter` (ZIP, job, 24 giờ, chỉ người yêu cầu tải) | Xuất trọn bộ một trẻ (FR-066, Hiến chương XIII) | `platform/export`, `students/export` | Có: exporter cũ không đổi | `apps/api/tests/integration/platform/export.test.ts`, `apps/web/tests/e2e/stub-export.spec.ts` |
| 5 | Không có thông báo trong ứng dụng | Bảng `in_app_notifications` + `notifyUser` (INSERT/SELECT tách, data-model §2.11) | FR-030, FR-060, nhắc yêu cầu dữ liệu | `platform`, `students`, `consent`, `imports` | Có: bảng mới, không đổi bảng cũ | `apps/api/tests/isolation/catalog.test.ts`, `apps/api/tests/isolation/rls-fail-closed.test.ts` |
| 6 | `audit_events` và danh mục action 001 | Thêm index `(organization_id, target_type, target_id, created_at DESC)`; thêm action 002 (api-v1 §10) | Lịch sử truy cập theo trẻ (FR-077) | `audit` | Có: không đổi cột, append-only giữ nguyên | `apps/api/tests/integration/audit/audit-integrity.test.ts`, `apps/api/tests/integration/audit/action-catalog.test.ts`, `apps/api/tests/integration/audit/audit-view.test.ts` |
| 7 | Danh sách trắng tác nhân job `system:*` của 001 | Thêm `system:students-maintenance`, `system:imports-maintenance`, `system:consent-reminders`; mỗi tác nhân chỉ gọi hàm `SECURITY DEFINER` hẹp (data-model §3.3) | Job bảo trì 002 không có vai trò (D2) | `platform/jobs`, `students`, `imports`, `consent` | Có: tác nhân cũ giữ nguyên; không BYPASSRLS | `apps/api/tests/integration/jobs-tenant.test.ts`, `apps/api/tests/isolation/rls-fail-closed.test.ts`, `apps/api/tests/isolation/catalog.test.ts` |

Kiểm tra cuối: toàn bộ test 001 (unit, integration, isolation, security, E2E) chạy lại ở T039; kết quả thật ghi vào
`acceptance-report.md` mục "Hồi quy 001". Nếu một dòng phải đổi theo hướng không tương thích → dừng và trình founder.

## Project Structure

### Documentation (this feature)

```text
specs/002-student-profile/
├── spec.md              # đã cập nhật Clarifications lần 2 và lần 3 (FQ)
├── plan.md              # file này
├── research.md          # R2-01 → R2-22
├── data-model.md        # bảng, hàm, migration 0014–0020, đánh giá dữ liệu cá nhân
├── quickstart.md
├── contracts/
│   ├── api-v1.md
│   ├── permissions.md
│   └── internal-interfaces.md
├── checklists/
├── validation/          # tạo ở task kiểm chứng 7 chi nhánh (kịch bản, phiếu, tổng hợp)
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
apps/api/src/
├── db/
│   ├── context.ts                       # + activeRole
│   ├── table-registry.ts                # + 37 bảng 002
│   ├── migrations/0014 … 0020_*.ts
│   └── seed/students-synthetic.ts       # 140 trẻ, 7 CN (chặn production)
├── modules/
│   ├── authz/domain/policy.ts           # + action/grant 002
│   ├── platform/{files,export,notifications,jobs}/   # mở rộng §"Thay đổi contract 001"
│   ├── students/
│   │   ├── index.ts                     # interface công khai (contracts/internal-interfaces.md §2)
│   │   ├── core/        # trẻ, đoạn theo học, nháp, trùng lặp, gộp, mã học sinh, chuyển chi nhánh, phân công
│   │   ├── guardians/   # người giám hộ, quan hệ, xác minh, liên kết phụ huynh, "Con của tôi"
│   │   ├── access/      # levels.ts (TS), assertStudentLevel, mở có lý do, SubjectAccessProvider, view marks
│   │   ├── records/     # lĩnh vực, mục có cấu trúc, đánh giá giáo dục, hồ sơ khám, khuyến nghị, phiên bản
│   │   ├── documents/   # tài liệu, ảnh, quyền tải
│   │   ├── timeline/    # registry loại sự kiện, append, query
│   │   ├── export/      # exporter danh sách, bí danh hóa, gói trọn bộ
│   │   ├── api/         # routes
│   │   └── jobs.ts
│   ├── consent/
│   │   ├── index.ts     # consent gate + cổng ConsentSubjectDirectory
│   │   ├── domain/      # tính trạng thái, PURPOSE_GUARDS
│   │   ├── application/ # ghi đồng ý/rút, sổ yêu cầu dữ liệu, data controls
│   │   ├── api/ · jobs.ts
│   └── imports/
│       ├── index.ts
│       ├── infra/       # zip-inspect.ts (yauzl), xlsx-reader.ts (exceljs), csv.ts
│       ├── domain/      # ánh xạ, chuẩn hóa, kiểm tra, quyết định trùng
│       ├── application/ # lô, staging, apply/undo
│       └── api/ · jobs.ts
└── tenant-routes.ts                     # + routes 002
apps/api/tests/{unit/students,unit/consent,unit/imports,integration/students,integration/consent,integration/imports,isolation,security}/
apps/api/tests/fixtures/imports/        # 3 kiểu bảng tính giả lập + tệp độc hại mẫu (EICAR, xlsm, zip bomb nhỏ)
apps/web/app/(app)/hoc-sinh/            # danh sách, tao-moi, [id]/(7 tab), nhap-du-lieu, chuyen-chi-nhanh
apps/web/app/(app)/con-cua-toi/         # trang phụ huynh tối thiểu
apps/web/app/(app)/yeu-cau-du-lieu/     # sổ yêu cầu dữ liệu
apps/web/components/students/           # StudentChip (FR-086), TeacherCard, SourceBadge, StatusBadge, ConsentBadges…
apps/web/lib/offline/drafts.ts          # nháp IndexedDB (FR-073)
packages/contracts/src/v1/{students,consent,imports}/
infra/compose/{dev,prod}.yml            # + clamav
infra/runbooks/002-*.md                 # R1–R6 (FR-018b)
```

**Structure Decision**: giữ monorepo 001; thêm 3 module backend `students`, `consent`, `imports` (mỗi module có `index.ts`,
dependency-cruiser ép chỉ import qua index; `consent` không import `students`). Frontend thêm nhóm route `hoc-sinh`,
`con-cua-toi`, `yeu-cau-du-lieu`, tái sử dụng design system 001 (`components/ui`).

## Kế hoạch triển khai theo giai đoạn (đầu vào `/speckit-tasks`)

1. **Nền (tuần tự, một agent):** mở rộng contract 001 (context, authz, platform files/scan/notifications/bundle, audit
   index), migration 0014–0020 (0020 nhập dữ liệu thuộc nền để catalog/RLS phủ đủ bảng), registry, hàm `app_student_levels` + `computeStudentLevels`, consent gate lõi, timeline
   registry, routes skeleton. **Viết trước**: catalog, RLS fail-closed, parity TS↔SQL, levels-matrix, consent state, real-data
   guard, S3 truy vấn trực tiếp.
2. **Song song sau khi nền + contracts merge:** lane `students/core` (US1, US2, US6, US10), lane `consent` (US3), lane
   `students/records` (US4, US5, US8 — sau US2), lane `imports` (US7 — sau interface tạo trẻ của US1), lane xuất/lịch sử truy
   cập (US9, US11 — sau US4/US5).
3. **Ghép:** integration của các module liên quan + bộ tenant isolation + E2E TC-19.
4. **Kiểm chứng 7 chi nhánh** (người thật, dữ liệu giả lập) song song từ khi US1/US2 chạy được; không chặn.

## Ghi chú triển khai (quyết định chi tiết do agent tự quyết — CLAUDE.md)

- `students.birth_month` (ngày 1 của tháng) để tính tuổi ở S0 mà không lộ ngày sinh đầy đủ; ngày sinh đầy đủ ở `student_details` (S1).
- Tìm theo tên dùng `POST /students/search` (tên không vào URL/log truy cập).
- Một bảng `student_profile_items` cho 10 loại mục; cột `sensitivity` sinh tự động (S2/S2F).
- Một Chuyên gia phụ trách và một Giáo viên chính đang hiệu lực mỗi trẻ (unique một phần).
- Một phiên mở có lý do đang hiệu lực mỗi người dùng; ghi chú 10–200 ký tự.
- Trạng thái đồng ý tính khi đọc, không bảng cache; hai người giám hộ khác ý kiến → `conflict` (coi như chưa đồng ý).
- "Xử lý sau rút đồng ý" là loại yêu cầu `withdrawal_followup` trong sổ yêu cầu dữ liệu.
- Khuyến nghị chia sẻ lưu sao chép `facility_name`, `examined_on` để giáo viên không cần đọc S3M.
- Nhãn bí danh AI = `students.pseudonym_label` (10 ký tự base32 ngẫu nhiên, duy nhất trong tổ chức).
- Gộp nhật ký xem S1–S2 bằng bảng `student_view_marks` (UPSERT có điều kiện 15 phút).
- Mã học sinh mặc định `HS` + 5 chữ số; cấp bằng khóa dòng `student_org_settings`.
- CSV tự phân tích (BOM, UTF-8 nghiêm ngặt → windows-1258, đoán dấu phân cách); không thêm thư viện CSV.
- Hủy lô khi `importing`: cờ `cancel_requested` kiểm tra giữa các khối 100 dòng.
- ClamAV qua giao thức `INSTREAM` tự viết (không thêm thư viện client).
- PDF tóm tắt bằng `pdfkit` với font Be Vietnam Pro tự host; không kết xuất PDF người dùng tải lên.
- Màu và huy hiệu trạng thái/nguồn luôn có chữ (FR-084); route web dùng slug tiếng Việt như 001.
- Ghi S3 khi người ghi chỉ có S3M (Chủ TT/QL/CG tư vấn tạo hồ sơ khám): policy INSERT tách khỏi SELECT, service không dùng
  `RETURNING` (data-model §3.2) — người tạo không đọc lại được nội dung khi chưa mở có lý do.
- Job hệ thống (`system:*`) không có vai trò nên không qua được RLS theo trẻ; mỗi thao tác bảo trì là một hàm `SECURITY DEFINER`
  hẹp chỉ `app_job` gọi được (data-model §3.3), theo mẫu `record_audit` của 001; không BYPASSRLS, không policy mở cho `app_job`.
- Hồ sơ khám loại `diagnosis` chỉ nhận nguồn `guardian` (CHECK, Hiến chương I).
- Sự kiện dòng thời gian của 002 được đăng ký sẵn ở Phase 2 (T033); mỗi lane tự phát sự kiện trong dịch vụ của mình.
- (Lần 3, FQ-4/6) `consent` cung cấp `openConsentCheckpoint(ctx, studentId, purposes)` → `assertStillAllowed()`; job
  `imports.apply` gọi lúc bắt đầu, trước mỗi khối 100 dòng và trước khi ghi từng trẻ (M1 cho trường S2); `files.normalize_image`
  với ảnh trẻ gọi trước khi ghi (M3); vi phạm → không ghi phần thuộc mục đích đó (`rejected_fields` code `consent_withdrawn`,
  ảnh: `stopped_consent`), audit `consent.gate.denied`. Job khác đọc dữ liệu trẻ chịu RLS theo mức ở từng truy vấn.
- (Lần 3, FQ-4/6) `student_profile_items.essential_safety` chỉ cho `kind = safety_note`; trạng thái rà soát
  `consent_review_status` (`none|needs_review|basis_confirmed|closed_hidden`) thay cờ `needs_consent_review`; policy bổ
  sung chỉ mở mục `essential_safety AND consent_review_status = 'basis_confirmed'` khi M1/M2 bị rút (data-model §3.1).
- (Lần 3, FQ-2) Policy INSERT `sensitive_access_sessions` cần `S3M` với trẻ và vai trò đang chọn ∈ {owner, branch_manager,
  specialist có phân công `consulting_specialist`}; `app_student_levels` chỉ cộng `S3` khi điều kiện nền vẫn đúng.
- (Lần 3, FQ-7) `shared_recommendations` lưu `source_assessment_id`, `source_version`, `source_recommendations_sha256`,
  `confirmed_faithful_at`; API nhận `sourceVersion` + `confirmFaithful: true`, lệch phiên bản → `409 source_changed`.
- (Lần 3, FQ-3) Ở bước kiểm tra lô, trường S2 của dòng thiếu M1 bị loại khỏi `raw`/`normalized` trước khi ghi staging;
  `import_rows.rejected_fields` chỉ lưu `[{column, field, code}]`. Idempotent khi nhập lại: bỏ qua mục S2 trùng
  (trẻ + `kind` + nội dung đã chuẩn hóa).
- (Lần 3, FQ-5) Tệp mới lưu khóa `org/{orgId}/quarantine/{uuid}`; `clean` → chuyển sang khóa chính thức; `scan_status`
  dùng `failed` (thay `error`); `files.scan` có timeout (mặc định 60 giây/tệp) và `CLAMD_MAX_CONCURRENCY` (mặc định 1).
- (Lane C, US5) Giáo viên (`profile.add_quick_items`) chỉ sửa/kết thúc **mục nhanh do chính mình tạo** (sở thích, điểm
  mạnh, động lực, cách hỗ trợ hữu ích, mốc) với nguồn "Giáo viên quan sát" — theo FR-047 "sửa mốc giữ lịch sử"; mọi mục khác
  chỉ Chuyên gia được phân công (`profile.edit_items`) sửa.
- (Lane C, US5) Mong muốn của gia đình (tạo/sửa) và trạng thái nhóm `family_priorities` chỉ Chuyên gia **phụ trách**
  (FR-044); cờ "chia sẻ với giáo viên" do Chuyên gia phụ trách, QL chi nhánh hoặc Chủ TT đặt.
- (Lane C, US5) Trạng thái nhóm "Có thông tin" không đặt tay được — suy ra từ mục đang áp dụng (FR-043 "không suy đoán");
  người có quyền chỉ đặt "Chưa biết / Chưa đánh giá / Chưa có thông tin" và "Không có lưu ý" (chỉ lưu ý an toàn); không
  đặt được khi nhóm còn mục hiệu lực (409).
- (Lane C, FR-018c nhóm 2) Sau khi rút/mâu thuẫn M2, lưu ý an toàn có nội dung sức khỏe (`details.hasHealthContent`) không
  thuộc nhóm 1 (thiết yếu + căn cứ đã xác nhận) bị ẩn khỏi mọi người trừ Chủ TT và người xử lý (người còn `S3M`). Vì RLS giữ
  mục này ở S2, quy tắc chạy ở tầng dịch vụ bằng **một hàm dùng chung** (`healthNotesHidden` + `hiddenHealthNote` trong
  `records/profile-items.ts`) cho danh sách mục, góc nhìn chuyên gia, thẻ trẻ của giáo viên và data contract.
- (Lane C, web) Các tab của trang trẻ dùng tham số `?tab=<slug tiếng Việt>` trong `student-detail.tsx` (thiết kế sẵn của
  T055, Lane A), không tạo `page.tsx` riêng cho từng tab như đường dẫn ghi trong tasks.md; thành phần tab nằm ở
  `apps/web/components/students/records/` và gọi API thật (client riêng như consent của Lane B).

- (Triển khai Phase 1–2A, 2026-12-03) Các quyết định chi tiết khi viết migration 0014–0020 và T019:
  - Hàm mức truy cập: `app_student_levels_compute(student, apply_consent)` (definer, không cấp quyền) + hai vỏ
    `app_student_levels` (có rút đồng ý) và `app_student_base_levels` (mức nền, không trừ theo đồng ý — dùng cho ngoại lệ
    FR-018c, `students_teacher_contact`, `consent_purpose_state`, `students_relationship_can_consent`); trạng thái đồng ý tính
    bằng `consent_state_internal` (không cấp quyền cho role ứng dụng). Hàm phụ trợ policy: `app_acting_as`,
    `app_acting_in_branch`, `app_has_care_role`, `app_guardian_visible`, `app_is_own_parent_link`,
    `app_student_purpose_blocked` — đều kiểm tra lại membership + role đang giữ.
  - Trạng thái đồng ý tạm tính trên quan hệ có quyền đồng ý và `status <> 'ended'` (chờ T012 chốt bằng test).
  - Miễn trừ khi rút đồng ý (Chủ TT + người xử lý yêu cầu `withdrawal_followup`) áp dụng cho cả M1 (S2/S2F) và M2 (S3M/S3).
  - INSERT `students`/`guardians` không thể kiểm tra theo mức (dòng mới chưa thấy được) → `students`: vai trò
    owner/branch_manager/admin_staff phủ chi nhánh đích; `guardians`: vai trò owner/branch_manager/admin_staff. Service
    KHÔNG dùng `RETURNING` khi chèn `students`, `guardians` và các bảng S3.
  - `students` SELECT cho `S0` hoặc `P0` (trang tối thiểu của phụ huynh); `branch_transfers` đọc/duyệt được bởi QL chi nhánh
    đích (FR-079) dù chưa thấy dữ liệu trẻ; `section_states` nhóm `environment_factors`, `family_priorities` là S2F.
  - `external_assessment_documents` thêm `organization_id`, `student_id` để policy theo trẻ không cần join.
  - `import_batches` thêm cột `purged_at`; `undo_deadline` do trigger đặt (= `completed_at + 48h`; biểu thức timestamptz
    không immutable nên không dùng cột sinh). `imports_job_purge()` trả `(batch_id, source_file_id)` để job xóa nội dung tệp.
  - Kiểm tra dữ liệu thật: trigger `students_real_data_guard` (ERRCODE P0021 `real_data_locked`); `consent_records_guard`
    kiểm tra quan hệ trực tiếp (không gọi hàm có kiểm tra `session_user`) để cả seed quản trị cũng bị ràng buộc.
  - `guardian_relationship_reverify` tách thành trigger BEFORE (đặt lại xác minh) + AFTER definer (hạ liên kết tài khoản).
  - Trigger chỉ-thêm (`append_only_guard`) chặn mọi UPDATE/DELETE; xóa theo FR-064 ở lane A phải qua hàm definer riêng.
  - Thu hồi `shared_recommendations` tự động khi rút M2 cần hàm definer (lane B/C); hiện policy SELECT đã ẩn ngay.
  - Job tenant (R2-03): `JobDefinition.requireActiveRole` (mặc định false). Job 002 bật cờ → actor mất vai trò đã ký thì
    từ chối `role_revoked` (có audit). Job 001 (không bật) vẫn chạy nhưng **không** có vai trò trong ngữ cảnh DB (fail-closed
    với RLS theo trẻ) và tự kiểm tra quyền như trước (export → `not_allowed`) — giữ tương thích hợp đồng 001.
  - Test danh mục: policy chỉ-INSERT chỉ có `WITH CHECK`; test giả mạo org ở tầng DB áp cho bảng theo trẻ (bảng chỉ-tenant
    dựa vào kiểm tra ngữ cảnh API của 001); phần "route 002 từ chối ngữ cảnh giả mạo" của T008 chuyển sang T035 (chưa có route).
  - `archiver@8` không có default export → dùng `ZipArchive`. `pdfkit` ghim 0.20.2 (0.21.0 phát hành < 2 tuần).

- (Triển khai Phase 2 đợt B2 — T017, T018, T030–T033, 2026-12-04):
  - **Ảnh chỉ đọc được sau khi đã chuẩn hóa (an toàn hơn):** `files.scan` với kết luận sạch cho ảnh của mục đích có
    `normalizeImages` giữ `scan_status = pending` + ghi `scanned_at` (đã có kết luận sạch) và vẫn cách ly; chỉ
    `files.normalize_image` (mã hóa lại, bỏ EXIF/GPS, HEIC → JPEG) mới chuyển sang `clean` và rời vùng cách ly. Nhờ vậy ảnh
    gốc có GPS không bao giờ đọc được, CHECK `file_objects_quarantine_state` giữ nguyên. Job chuẩn hóa chỉ chạy khi đã có kết
    luận sạch (`scanned_at` khác NULL) — tương đương "chỉ sau clean".
  - Lỗi/timeout quét → `failed` (vẫn cách ly), thử lại tối đa 3 lần qua job mới `files.scan` (khóa `fileId:attempt`), hết
    lượt → thông báo người tải lên; không bao giờ `clean`. Giới hạn đồng thời: `limitScanner(CLAMD_MAX_CONCURRENCY)` trong
    tiến trình + timeout mỗi tệp; worker nên chạy hàng đợi `files.scan` với cùng `localConcurrency`.
  - `infected` → xóa nội dung, giữ dòng, audit `file.malware_detected`, thông báo người tải lên `file.malware_detected`,
    hook `onMalware` cho cảnh báo vận hành.
  - Ảnh trẻ: `registerFilePurpose(..., openImageConsentCheckpoint)` — module `students` cài đặt bằng
    `consent.openConsentCheckpoint(ctx, studentId, ["M3_CHILD_PHOTO"])` (platform không import consent để tránh vòng phụ
    thuộc). Mở trước khi đọc, `assertStillAllowed()` ngay trước khi ghi; dừng → `failed`, xóa nội dung cách ly, thông báo
    `file.processing_stopped` (`stopped_consent`). Việc gọi hàm thật được kiểm ở T175.
  - Tải lên: đuôi tên tệp khai báo phải khớp định dạng nhận diện theo nội dung (đuôi thuộc danh sách đã biết) — từ chối khi
    lệch. `storeUploads` kiểm tra hết ≤ 10 tệp trước khi lưu tệp nào. `canRead(trx, ctx, file, { now })` nhận đồng hồ dịch vụ
    (thêm tham số thứ tư so với contract để giữ hành vi 001 dùng đồng hồ tiêm được).
  - `FileNotReadyError` = 409 mã `conflict` + `errors[0].message = "file_not_ready"` vì `ErrorCode` (packages/contracts)
    chưa có `file_not_ready` — cần bổ sung mã này ở contract chung (ngoài lane).
  - Logo 001 và `data_export` đăng ký vào registry với đúng quy tắc cũ (`not_required`, không quét, không đổi quyền).
  - Gói xuất: job tên chung `export.bundle` (thay `export.student_bundle` trong bảng job) vì platform không biết `students`;
    `requireActiveRole: true`; `data_exports.format` thêm `zip` — sửa migration 0014 (thiếu sót: mục đích
    `student_bundle_export` đã có nhưng định dạng `zip` chưa có), không tạo migration mới. Tham số job chỉ là mã/ID.
  - Dòng thời gian: tài liệu dùng 3 loại theo nhóm mức (`student.document.added` S1, `student.work.added` S2,
    `student.health_document.added` S3M) để sự kiện không lộ hơn siêu dữ liệu tài liệu; thêm `student.profile.family_updated`
    (S2F) và `student.milestone.revised`. `queryTimeline` lấy mức bằng `getStudentLevels` của access (trước đây `app_student_levels`; đã chuyển sau
    khi T028 chốt) + RLS; không trả tổng số.

- (Triển khai Phase 2B — B1, 2026-12-04: T009–T013, T027–T029)
  - **Grant 002 (T027):** ô ma trận có nhiều phương án ("PC; B (chỉ S0)", "PCL; PCT+R") lưu đủ trong `grantRuleFor()`
    (`GrantCell` = các phương án, mỗi phương án là tích các grant + qualifier `s0_only|own_child|source_branch|target_branch`);
    `grantFor()` của 001 giữ chữ ký, trả grant đầu tiên ("theo mức" của `document.read` → `PC`). `can()` cho
    `PC/PCL/PCT/LK/R` qua ở mức vai trò; quyết định theo trẻ ở `assertStudentLevel` + RLS. Thêm `requiresRecentAuth()` (🔐) và
    MFA cho `student.merge`, `student.delete_mistaken`, `guardian.verify_relationship`, `guardian_link.decide`. `ACTIONS` có
    thêm action 002 → danh sách `permissions` của phiên dài thêm (cộng thêm, không breaking).
  - **Bộ nạp sự kiện quyền (T028):** role ứng dụng không đọc được `students`/phân công/đồng ý trước khi biết mức (RLS theo trẻ)
    → thêm hàm `app_student_access_facts(student)` (definer, chỉ trả sự kiện thô của **người gọi** + trạng thái trẻ, không tên/nội
    dung; không thêm gì khi vai trò không phủ chi nhánh của trẻ) vào **migration 0019** (sửa migration đã có, không tạo mới).
    Quy tắc tính mức chạy độc lập trong TS. `assertStudentLevel(db, ctx, studentId, level)` nhận `db` (Kysely) vì cần
    transaction riêng + audit tách rời; lỗi khi nạp → từ chối (404) + audit `access.denied` (target = trẻ); lỗi ném có cờ
    `audited: true` để hook `onError` của route (lane route, T035) bỏ qua, tránh ghi trùng.
  - **Đăng ký lúc khởi động** (`registerStudentAccessProvider(db)`, `registerConsentSubjectDirectory`) chưa nối vào
    `students/index.ts`/composition root (ngoài phạm vi thư mục của đợt B1) — làm ở T033/lane B. Không có directory → gate từ chối mọi thứ.
  - **Trạng thái đồng ý (T012, chọn phương án an toàn hơn):** quyết định mới nhất của từng quan hệ có thẩm quyền chưa
    `ended`; **"granted" chỉ được tính khi quan hệ hiện vẫn `active` + `verified`** (quan hệ chuyển `restricted` hoặc bị đưa về
    chưa xác minh do đổi loại quan hệ → đồng ý cũ không còn cho phép xử lý); từ chối/rút vẫn được tính. Quan hệ `ended` bị
    bỏ hẳn (để người giám hộ còn lại có thể ghi đồng ý mới). `formVersionId` = phiên bản của lần đồng ý được tính mới nhất
    (FR-019: đồng ý cũ giữ hiệu lực). Sửa `consent_state_internal` trong **migration 0017** cho khớp, và thêm
    `consent_decision_facts(student, purpose)` (definer, kiểm tra người gọi như `consent_purpose_state`) để TS tự tính.
  - **Consent gate (T029):** TS tính trạng thái từ `consent_decision_facts` và đối chiếu với `consent_purpose_state` (SQL);
    lệch → `unknown` (fail-closed). Không cache; `openConsentCheckpoint` đọc lại mỗi lần. M5: `real_data_locked` khi khóa dữ liệu
    thật tắt và trẻ không giả lập (kiểm trước trạng thái đồng ý); trẻ giả lập có M5 `granted` → cho phép (đúng FR-017a).
    Mã lỗi `consent_required`/`real_data_locked` chưa có trong `ErrorCode` của `@sea/contracts` → ép kiểu tạm trong
    `consent/domain/errors.ts`, T036 bổ sung vào enum. `getConsentStates` chỉ kiểm tra `consent.read_state` ở mức vai trò;
    grant theo trẻ (PC/LK/B) do route gọi `assertStudentLevel` trước (consent không được import students).
  - **Mã thao tác PURPOSE_GUARDS:** `profile.write_s2`, `profile.write_s2f`, `milestone.add`, `prior_assessment.create`,
    `assignment.specialist_start`, `student.set_status_active`, `import.apply_s2_fields` (M1); `s3.create`,
    `document.upload_s3`, `profile.safety_note_health` (M2); `student.photo_set`, `files.normalize_child_photo` (M3);
    `guardian.online_sharing` (M4); `ai.processing` (M5).

- (Triển khai Phase 2 đợt 2c — nối khởi động, T034–T037, T008 route, T175, 2026-12-04)
  - **Nối khởi động:** `registerFeature002` (`apps/api/src/startup.ts`) gọi từ cả `main.http.ts` và `main.worker.ts`:
    `registerStudentsModule` (provider "student", `ConsentSubjectDirectory` thật, mục đích `student_photo`), `registerFileJobs`
    (`ClamdScanner` từ `CLAMD_*`; `MALWARE_SCANNER=fake` chỉ nhận ở development/test — staging cũng từ chối), `registerBundleJobs`.
    API đăng ký cùng định nghĩa job để kiểm payload khi đưa vào hàng đợi; chỉ worker chạy handler. Worker chạy hàng đợi
    `files.scan` với `localConcurrency = CLAMD_MAX_CONCURRENCY`. `registerStudentsModule` gọi lần hai là no-op.
  - **`ConsentSubjectDirectory` thật** (`students/guardians/consent-directory.ts`): "trong phạm vi" = dòng `students` thấy được
    qua RLS trong transaction của gate (không chép lại quy tắc quyền); `relationshipCanConsent` = hàm
    `students_relationship_can_consent` **và** quan hệ thuộc đúng trẻ. `onPurposeWithdrawn` **ném lỗi** cho tới khi T075/T093/T179
    cài phần xử lý sau rút (an toàn hơn no-op: ghi rút đồng ý không thể âm thầm bỏ qua bước thu hồi). Lane B thay thế khi làm T075.
  - **`student_photo`** đăng ký tạm ở `students/documents/photo-purpose.ts` (T094 có thể siết, không nới): quét + chuẩn hóa,
    20 MB, chỉ ảnh; checkpoint M3 lấy ngữ cảnh từ cài đặt DB của job (`app_current_org/user/role` do `runJob` đặt từ phong bì đã
    ký), không lấy từ dòng tệp; trẻ sở hữu ảnh = `students.photo_file_id` hoặc `student_documents` loại `student_photo` thấy được
    qua RLS; `canRead` = thấy trẻ qua RLS **và** M3 đang `granted`. Gate mở transaction riêng trên kết nối của tiến trình
    (đọc trạng thái mới nhất, không dùng snapshot của job).
  - **Route 002 (T035):** route khai báo `config.resource` (`res("student" | "file" | "notification" | "export")`); hook
    `onRoute` làm hỏng khởi động nếu route thuộc tiền tố 002 (`ROUTE_PREFIXES_002`) không khai báo. `TENANT_ROUTES` ghi thêm
    `resource` (cộng thêm, không breaking). Route matrix điền tham số bằng tài nguyên cùng loại của tổ chức khác
    (`crossOrgResources`); route 001 (`branches`, `members`, `invitations`, `org`) giữ nguyên contract. Hook `onError` tách thành
    `auditRefusedAccess` và bỏ qua lỗi có `audited: true`.
  - **T036:** `ErrorCode` thêm cuối danh sách `consent_required`, `real_data_locked`, `file_not_ready` (test hồi quy giữ nguyên thứ
    tự mã 001); `FileNotReadyError` dùng mã `file_not_ready` (giữ `errors[0].message` cũ); `ErrorCode` vào `openapi.json`.
    Web chưa có thông điệp tiếng Việt cho 3 mã mới (rơi về thông điệp chung) — việc của agent web.
  - **T034:** khóa chứa "code" luôn bị module audit loại (`NEVER`), nên danh sách trắng dùng `reason`, `domain`, `purpose`…;
    `recordStudentView` dùng UPSERT có điều kiện với đồng hồ truyền vào (không `now()` của DB) để test được 15 phút.
  - **T037:** seed trẻ ở tổ chức giả lập riêng "Trung tâm Sao Mai (giả lập)" (không đổi seed 001); id tất định (UUID v8 từ
    sha256(seed, khóa)); chạy trong `db:seed:synthetic`.
    **Đa dạng (founder 2026-12-04):** `BRANCH_PROFILES` cố định hình dạng từng chi nhánh — quy mô 15–25 (141 trẻ), 1–4 giáo
    viên, 1–3 chuyên gia, trọng tâm nhu cầu hỗ trợ riêng, tỷ lệ hồ sơ đầy đủ 20–90% (đầy đủ / một phần / trống); giới tính khác
    nhau; một mẹ có 3 con; trẻ có 3 người giám hộ (có người giám hộ pháp lý); chữ ký hồ sơ không trùng. Sửa lỗi tiềm ẩn: ngày
    sinh tính để tuổi tại REFERENCE_DATE đúng bằng `ageMonths`. Bảng tính nhập liệu nhiều mẫu (A/B/C) do
    `tests/fixtures/imports/build.ts` sinh khi chạy test (không đưa vào seed DB vì là tệp đầu vào của lane D).
  - **Migration (founder 2026-12-04):** xác nhận 0014–0020 **chưa phát hành** ở môi trường nào cần bảo toàn lịch sử (chưa có
    staging/production; chỉ DB phát triển/test tạo lại được) — vì vậy sửa tại chỗ 0014/0017/0019 được chấp nhận, không tạo migration
    bổ sung. Test `tests/integration/migrations-upgrade.test.ts`: 001 (bb6e44f, 0001–0013 không đổi) → HEAD = schema DB mới, giữ dữ
    liệu 001, roundtrip ổn định; checkpoint d9768e0 → HEAD: `migrateToLatest` **không** áp các chỉnh sửa (Kysely theo tên) → DB ở
    checkpoint phải hạ về 0013 bằng migration của chính checkpoint rồi nâng bằng HEAD (đã kiểm: schema trùng khớp). Từ khi có môi
    trường cần bảo toàn: chỉ thêm migration mới, không sửa migration đã phát hành.
  - **T175:** phần `imports.apply` chưa có job — lane D (T126/T132) dùng cùng `openConsentCheckpoint`.
  - **Tệp + export ZIP (founder 2026-12-04):** `tests/security/file-lifecycle-002.test.ts` dùng nối khởi động thật
    (`registerFeature002`): ảnh trẻ chưa quét không có liên kết/nội dung/đọc trong job; phân công kết thúc hoặc rút M3 sau khi tải
    lên → 404 cả liên kết mới lẫn liên kết đã ký trước đó; tổ chức khác 404; rút M3 khi tệp đang trong pipeline → không đọc được.
    Export ZIP: kiểm quyền lúc tạo **và** lúc tải (vai trò hiện hành mất quyền, đồng nghiệp, tổ chức khác, quá 24 giờ → 404); audit
    không chứa nội dung/tham số export. Các ca đuôi giả, quá dung lượng, EICAR, ClamAV lỗi/timeout/không kết nối đã có ở
    `student-files.test.ts`; liên kết giả/hết hạn ở `email-file-access.test.ts`.
    **Khoảng trống ghi nhận (không tự thêm, cần task):** (a) **zip bomb** — nền tảng không nhận tệp ZIP tải lên (ảnh/PDF), tệp
    XLSX của nhập liệu là ZIP nên kiểm tra tỷ lệ nén/số mục/tổng dung lượng giải nén thuộc `imports.inspect` (lane D, T132), phải
    có test khi làm; (b) **dọn dẹp export hết hạn** — 001 chặn tải sau 24 giờ nhưng chưa có job xóa nội dung tệp/`file_objects`
    của export hết hạn (cả CSV/XLSX 001 lẫn ZIP); job hệ thống không đọc được `data_exports` (RLS) nên cần hàm definer
    `platform_job_purge_exports` + migration — đề xuất task mới, cần duyệt vì đụng contract nền tảng; (c) quan hệ/phân công đổi
    khi export trẻ đang chạy: chặn bởi RLS trong `build` + `requireActiveRole`; exporter hồ sơ trẻ (T038) phải gọi
    `openStudentProcessingCheckpoint` trước khi ghi kết quả.
  - **Timeline/audit — append-only ≠ lưu dữ liệu cá nhân mãi (founder 2026-12-04):** test
    `tests/integration/students/correction-trail.test.ts`: đính chính = dòng mới (`corrects_id` + lý do), bản gốc chuyển
    `superseded` không bị sửa; hồ sơ đã xác minh bất biến; `prior_educational_assessments` chỉ thêm. `timeline_events` không có cột
    văn bản tự do (chỉ id, mã, khóa thông điệp, ngày, `summary_params` mã/số — kiểm bằng `information_schema` + ràng buộc), nên
    xóa/hạn chế dữ liệu trẻ không phải viết lại dòng timeline: chỉ cần xóa/ẩn bản ghi được tham chiếu (`ref_id`) và giữ khóa.
    **Điểm thiết kế cần quyết (báo founder, không tự sửa):** `record_revisions.snapshot` (nội dung S2/S2F) và
    `prior_educational_assessments.summary` là **nội dung** nằm trong bảng append-only; trigger `append_only_guard` và chặn
    TRUNCATE áp cho **mọi** vai trò (kể cả `app_owner`), FK từ các bảng này tới `students` cũng chặn xóa trẻ. Runbook xóa theo FR-064
    (yêu cầu giám hộ, hết thời hạn lưu trữ NB-03/014) hiện **không thể** thực hiện mà không tắt trigger. Đề xuất (lane A, cần duyệt
    vì là kiến trúc/quyền riêng tư): hàm `SECURITY DEFINER` duy nhất `students_erase_subject(student_id, request_id)` do
    `app_owner` sở hữu, chỉ gọi từ runbook có yêu cầu dữ liệu (FR-018a) đã duyệt; guard cho phép DELETE/UPDATE-xóa-nội-dung khi
    biến phiên giao dịch cục bộ do chính hàm đó đặt; thay nội dung bằng dấu "đã xóa theo yêu cầu <id>" (giữ khung dấu vết: ai, khi
    nào, loại), audit `student.erased` chỉ với mã. Chưa triển khai trong đợt 2c.
- (Triển khai Lane A đợt 2 — T050, US2 T059–T067, 2026-12-06)
  - **T050 — lịch dọn nháp hằng ngày:** job **nền tảng** `students.purge_drafts_daily` (không tổ chức, actor `scheduler`,
    `app_job`), worker xếp hàng mỗi giờ với khóa idempotent theo ngày (cùng cơ chế `audit.verify_chain`, vì pg-boss schedule bị
    tắt do role runtime không có quyền DDL) → chạy một lần/ngày dù nhiều worker. Job chỉ gọi hàm `SECURITY DEFINER` hẹp
    `students_platform_purge_drafts()` (migration 0022): chỉ `app_job`, **bắt buộc không có** ngữ cảnh tổ chức, lặp qua từng tổ
    chức xóa nháp `expires_at < now()`, trả về số lượng (không ID, không nội dung). Job tenant `students.purge_drafts` giữ lại để
    chạy theo yêu cầu cho một tổ chức. Chọn một hàm lặp thay vì job nền tảng xếp N job tenant vì handler không có hàng đợi trong
    ngữ cảnh và việc xóa nháp không cần ngữ cảnh người dùng. Test: `drafts.test.ts` (2 tổ chức, trùng ngày bị bỏ),
    `rls-fail-closed.test.ts` (`app_user` bị từ chối, `app_job` có ngữ cảnh tổ chức bị từ chối).
  - **T063 — thẻ trẻ (`GET /students/{id}/teacher-card`):** cần `student.read_minimal` + S0 (không có → 404 + audit như trẻ
    ngoài phạm vi). Phần hồ sơ cần S2 **và** `profile.read`; người chỉ có S0 (chuyên gia phạm vi chi nhánh chưa phân công, HC,
    hoặc khi M1 bị rút) nhận `profileVisible: false`, danh sách rỗng, vẫn thấy người phụ trách — để tab Tổng quan không lỗi
    và giao diện nói rõ "chỉ xem được thông tin cơ bản" thay vì "Chưa có thông tin". Nội dung theo FQ-1: lưu ý an toàn (tất cả,
    thiết yếu trước), 3 sở thích ("rất thích" trước rồi mới nhất), 3 điểm mạnh, 3 động lực, 3 cách hỗ trợ hữu ích, 3 hoạt
    động/phương pháp đã áp dụng (+ `counts` tổng số), nhu cầu hỗ trợ đang áp dụng (tất cả, trần 20), lĩnh vực phát triển có
    thông tin (`does_well`/`difficulties`, không `current_description`), tối đa 3 khuyến nghị đã chia sẻ chưa thu hồi (không
    `source`), người phụ trách, tên liên hệ chính (GV qua `students_teacher_contact`; người có S1 đọc trực tiếp dưới RLS) + cờ
    "Hạn chế". Không truy vấn S2F (lọc thêm `sensitivity = 'S2'`), S1 khác, S3M/S3; mục `needs_review`/`closed_hidden` (FR-018c)
    không lên thẻ. Audit gộp `student.section.viewed` mục `teacher_card`. "Thêm ghi nhận nhanh" (FR-083) thuộc lane C (mục hồ
    sơ), chưa có nút. Danh sách "Học sinh" của GV dùng `POST /students/search` (RLS đã giới hạn trẻ được phân công);
    `GET /me/students` dành cho 005.
  - **Thẻ trẻ ở 360 px (FR-083 "một màn hình"):** trên điện thoại 360x740, lưu ý an toàn + **3 mục quan trọng nhất** (sở thích
    đầu, điểm mạnh đầu, nhu cầu hỗ trợ đầu — khối "Điều quan trọng nhất", chỉ hiện dưới `sm`) phải nằm trọn trên màn hình đầu,
    tính tới mép trên thanh điều hướng dưới (~675 px); các phần đầy đủ (có nguồn) nằm tiếp theo và được cuộn. Để đạt: nhãn
    nguồn của lưu ý an toàn nằm cùng dòng khi đủ chỗ, giảm padding thẻ trên điện thoại, ghi chú "Bản thử giao diện" (chỉ bản
    giả lập) chuyển xuống cuối trang chi tiết, câu cảnh báo "Hạn chế" rút gọn. Kiểm bằng `stub-teacher-card.spec.ts` với trẻ
    mẫu có 2 lưu ý an toàn + cảnh báo "Hạn chế". **Giới hạn:** 3 lưu ý an toàn dài + cảnh báo "Hạn chế" có thể đẩy khối "Điều
    quan trọng nhất" xuống dưới mép (bản production không có ghi chú giả lập nên dư ~57 px); đo lại ở kiểm chứng 7 chi nhánh.
  - **T065 web:** `listAssignments` gọi `?includeEnded=true` (Chủ TT/QL thấy lịch sử, vai trò khác vẫn chỉ hiệu lực);
    phản hồi phân công/người có thể phân công/thẻ trẻ được kiểm bằng schema Zod của `packages/contracts`.
  - **US7 nhập Excel (lane D, T121–T137):**
    - Khối áp dụng = 1 job = 1 giao dịch ≤ 100 dòng, savepoint mỗi dòng; dòng lỗi → `row_failed`, không ghi log giá trị.
      Chạy lại an toàn nhờ `students.import_row_id` UNIQUE + `import_rows.applied_at` (test giao lại job, mất dấu dòng).
    - Điểm kiểm tra M1 (FR-017b) cho các trẻ nhận trường S2 được đọc mới **ở đầu mỗi khối, trước khi khối ghi bất cứ gì**:
      gate ghi `consent.gate.denied` trong giao dịch riêng, nếu gọi sau khi khối đã ghi audit sẽ chờ khóa chuỗi audit của
      chính job (deadlock). Không cache giữa các khối.
    - Hủy khi đang nhập: không có cột `cancel_requested` → dùng `import_batches.failure_code = 'cancel_requested'`, kiểm
      ở đầu mỗi khối; kết thúc `partially_completed` (đã có dòng áp dụng, hoàn tác được) hoặc `cancelled`.
    - Báo cáo lỗi CSV sinh tại chỗ khi tải (BOM UTF-8, trung hòa `= + - @ tab CR`, không chứa giá trị S2), hết hạn 24 giờ
      sau `mapping_confirmed_at`; không lưu tệp báo cáo.
    - `imports.purge`: chưa có hàm fan-out đa tổ chức của nền tảng → mỗi lần người dùng mở danh sách/lô, enqueue job purge
      của tổ chức (khóa idempotent theo ngày). Cần lịch hằng ngày toàn nền tảng khi có hàm fan-out.
    - Sửa ô / chọn cách xử lý trùng tăng `import_batches.version` → xác nhận bằng phiên bản cũ bị 409 `version_conflict`.
    - Hoàn tác: trường đã bổ sung được làm trống, mục S2/quan hệ nhập được kết thúc; **hồ sơ mới tạo chưa gỡ được** (bảng
      `students` không có quyền DELETE, `timeline_events` chỉ ghi thêm) → liệt kê "xử lý tay" với lý do
      `removal_unavailable`/`edited`/... Cần hàm SECURITY DEFINER hẹp của lane C (đã báo coordinator).
    - Mẫu ánh xạ: chưa có xóa (bảng không có quyền DELETE). Mục S2 nhập: id lưu ở `import_rows.result_refs` vì
      `student_profile_items.import_row_id` UNIQUE chỉ cho 1 mục/dòng.
    - Web: luồng 5 bước dùng lớp dữ liệu riêng `components/students/import/import-data.ts` (schema Zod contracts; adapter
      giả lập chỉ ở bản dev/test). Các phương thức nhập cũ của `StudentDataSource` (bản thử) không còn dùng.
- **Lane A2 (2026-12-07) — D-35, D-36, US10** (migration `0026_students_controlled_maintenance`):
  - Cửa sổ bảo trì: bảng `maintenance_windows` (không vai trò ứng dụng nào đọc/ghi được) + `app_maintenance_active()`.
    Trigger chỉ-ghi-thêm/bất biến (`append_only_guard`, `consent_immutable`, `ea_verifier_guard`, `ea_contents_immutable`)
    chỉ cho qua khi một hàm definer hẹp mở cửa sổ cho đúng transaction của nó (đặt GUC không đủ để giả mạo).
  - Gộp (`students_merge`): chuyển toàn bộ dữ liệu con (giám hộ, đồng ý, yêu cầu dữ liệu, hồ sơ khám + nội dung + tài
    liệu, khuyến nghị, đánh giá trước, mục hồ sơ, phiên bản, dòng thời gian, phân công, phiên mở có lý do). Quy tắc xung
    đột: quan hệ giám hộ trùng người → bản của hồ sơ bị gộp chuyển sang "ended"; chỉ giữ một liên hệ chính; liên kết phụ
    huynh của quan hệ được chuyển → `pending`; phân công trùng/lead thứ hai → kết thúc (`manual`); lĩnh vực / trạng
    thái mục (mỗi trẻ một dòng): hồ sơ giữ lại thắng, chỉ lấy nội dung của hồ sơ bị gộp khi hồ sơ giữ lại chưa có dữ
    liệu — dòng còn lại vẫn đọc được trên hồ sơ "Đã gộp" (chỉ đọc). Đoạn theo học của hồ sơ bị gộp đóng `merged`, không
    chuyển (tránh chồng đoạn); đề nghị chuyển chi nhánh đang mở bị hủy. Lý do là **mã** (`duplicate_profile` …) vì
    audit không chứa nội dung.
  - Xóa hồ sơ tạo nhầm (`students_delete_mistaken`): ≤ 7 ngày (theo `created_at` của DB), chặn khi có đồng ý, hồ sơ
    khám/đánh giá trước, tài liệu, mục hồ sơ hoặc lĩnh vực có dữ liệu, khuyến nghị, yêu cầu dữ liệu, đề nghị chuyển,
    liên kết phụ huynh, ảnh, hồ sơ khác đã gộp vào → `409 has_dependent_data` (mã lý do trong `errors`). Phân công,
    người giám hộ (xóa nếu không còn quan hệ nào) và dòng thời gian được xóa cùng.
  - Hoàn tác nhập (`imports_undo_created_student`): chỉ `app_job` với vai trò đã ký của người nhập, đúng lô, lô chưa
    hoàn tác; hạn 48 giờ kiểm ở API (đồng hồ dịch vụ) trước khi xếp job. Chặn thêm khi có phân công, quan hệ không do
    dòng nhập tạo, hồ sơ đã sửa. Audit `student.deleted` lý do `import_undo`.
  - Mẫu ánh xạ: policy DELETE + quyền DELETE cho `app_user`; người tạo hoặc Chủ TT xóa.
  - Dọn export hết hạn: job nền tảng `export.cleanup_expired_daily` (worker lên lịch hằng ngày) → xóa nội dung trong
    storage rồi đánh dấu `expired`/`deleted_at`; audit nền tảng chỉ có số lượng.
  - Chuyển chi nhánh: áp dụng trong DB (`students_transfer_apply_internal`) — dùng chung cho API (người duyệt, ngày
    hiệu lực ≤ hôm nay), job hằng ngày `students.transfers_daily` (hết hạn 14 ngày, áp dụng đề nghị đã duyệt tới ngày)
    và hàm job cũ. Thông báo nhắc cấp vai trò Phụ huynh (FR-079) gửi người duyệt, nội dung cố định. Mã lý do theo màn
    hình: `family_moved|closer_to_home|schedule|branch_closing|other`. Lịch sử: `GET /students/{id}/transfers` (FR-080).
  - D-36: `branches` (001) không có cột mã → `GET /branches?purpose=transfer_target` trả `{ id, name }` (câu hỏi mở).
- **Lane I (2026-12-08) — T195 gộp có xem trước** (migration `0030_students_merge_preview`, FR-006a, D-40):
  - Phân loại trường do **một** hàm DB `students_merge_plan_internal` quyết định (xem trước và gộp gọi chung): `same`
    (giống/cả hai trống) · `kept` (chỉ hồ sơ giữ lại có) · `fill` (hồ sơ giữ lại trống → đề xuất bổ sung, bỏ chọn được)
    · `conflict` (khác nhau → bắt buộc chọn). Trường so sánh: `full_name` (kèm `name_search`), `preferred_name`,
    `date_of_birth` (kèm độ chính xác + `birth_month`), `gender` (`unspecified` = trống), `home_language`,
    `group_label`, `admin_note`, và mỗi lĩnh vực hồ sơ phát triển `domain.<mã>` (nội dung khi `has_data`). Chi nhánh
    hiện tại, mã học sinh, bí danh luôn theo hồ sơ giữ lại (không phải giá trị người dùng nhập để chọn).
  - "Dấu vân tay" (md5) gồm phiên bản hai hồ sơ + chi tiết, trạng thái, chi nhánh, quan hệ giám hộ (id, phiên bản,
    trạng thái, xác minh), phân công (id, ngày kết thúc), lĩnh vực (id, phiên bản), hồ sơ khám (id, xác minh), số lượng
    lịch sử. `previewToken` = HMAC-SHA256 (khóa ký liên kết tệp, nhãn miền riêng `sea.merge-preview.v1`) của tổ chức,
    người dùng, hai id, dấu vân tay, danh sách trường mâu thuẫn/bổ sung; hết hạn 15 phút. Hàm gộp khóa hai hồ sơ
    `FOR UPDATE` theo id, tính lại kế hoạch; khác dấu vân tay → `P0033` → `409 merge_preview_stale`. Hàm cũ
    `students_merge(uuid, uuid)` bị xóa: không còn đường gộp không xem trước.
  - Quan hệ giám hộ trùng người: giữ quan hệ của hồ sơ giữ lại, trạng thái xác minh **thấp hơn** (liên kết phụ huynh
    tương ứng về "Chờ xác minh" qua trigger có sẵn); tự quyết thêm: nếu bản của hồ sơ bị gộp đang **Hạn chế** thì quan hệ
    giữ lại cũng chuyển Hạn chế (giữ mã lý do) — không để gộp làm mất hạn chế. Bản trùng chuyển "ended" (đồng ý cũ vẫn
    trỏ tới nó, không sửa). Phân công: trùng người + vai trò giữ một; người phụ trách chính thứ hai kết thúc; người không
    còn vai trò Giáo viên/Chuyên gia ở chi nhánh của hồ sơ giữ lại → kết thúc (`transferred`) — không mở rộng quyền.
  - Trạng thái mục (`student_profile_section_states`) không phải trường người dùng chọn: đi theo mục đã chuyển (hồ sơ bị
    gộp `has_data` → hồ sơ giữ lại `has_data`, kể cả khi trước đó "không có lưu ý an toàn"), còn lại như D-35.
  - Lĩnh vực không được chọn ở lại hồ sơ "Đã gộp" (chỉ đọc). Giá trị hiển thị ở xem trước đọc qua RLS (S1; nội dung lĩnh
    vực chỉ khi có S2, nếu không hiện "không hiển thị"). Audit `student.merged` (hồ sơ giữ lại): `movedCounts`,
    `takenFromMerged`, `keptOwn`, `skippedFill` — chỉ tên trường.
- **Lane I (2026-12-08) — T196/T197 (không có migration):**
  - T196 màn gộp: `/hoc-sinh/[id]/gop-ho-so` (3 bước), qua cổng `StudentDataSource.mergePreview/merge`; xem trước cũ
    (409 `merge_preview_stale`) → nút "Xem trước lại".
  - T197 tab Người giám hộ: không thêm luồng nghiệp vụ mới. `POST /guardians/lookup` nhận thêm `name` (khóa
    `name_search`, bỏ ký tự `%`/`_`, tối thiểu 2 ký tự): **chỉ** tìm trong phạm vi RLS; tìm theo tên không bao giờ trả
    `existsOutOfScope=true` (chỉ số điện thoại/email chính xác mới được báo "đã có trong tổ chức"). Đọc mới
    `GET /guardian-relationships/:id/history` (quyền `guardian.manage` + chi nhánh như các thao tác quan hệ): audit
    `guardian.relationship.*` / `guardian.link.*` (thành công) có `relationshipId` trong before/after, tối đa 100 mục,
    chỉ `change` (created/updated/verified/unverified/restricted/ended/account_link), tên người làm, thời điểm.
  - Web: ô người giám hộ của bước 2 tạo hồ sơ tách thành `GuardianFields` dùng chung cho hộp "Thêm người giám hộ";
    bước xác minh của luồng tiếp nhận tách thành `VerifyFields` dùng cho nút "Xác minh quan hệ" (quan hệ chưa xác minh
    mà không mở luồng tiếp nhận, ví dụ không có quyền đồng ý). Sửa/hạn chế/kết thúc/xác minh/thêm/tìm/lịch sử đi qua
    cổng `StudentDataSource` (adapter giả lập làm theo cùng quy tắc), liên kết tài khoản phụ huynh vẫn chỉ API thật.

## Đợt hoàn thiện 2026-12-08 (D-37 → D-41)

- **Contract 001 (bổ sung tương thích ngược):** `branches.code` (citext, UNIQUE `(org_id, lower(code))`, CHECK `^[A-Za-z0-9-]{2,20}$`), tự sinh `CN` + 3 chữ số; trường `code` thêm vào phản hồi chi nhánh (không bỏ trường cũ). Không làm khóa chính, không dùng làm khóa ngoại.
- **Export (FR-065a):** bảng `data_exports` thêm `scope_stamp` (jsonb: người yêu cầu, chi nhánh/trẻ, mức dữ liệu, căn cứ đồng ý, phiên bản quyền). Một hàm `assertExportStillAllowed(export, actor, stage)` dùng chung cho 4 bước; job và route tải gọi cùng hàm; lỗi `export_scope_changed` (409).
- **Gộp (FR-006a):** xem trước tính ở service (đọc qua `app_student_levels`), `preview_token` = HMAC(phiên bản hai hồ sơ + danh sách lựa chọn hợp lệ, hết hạn 15 phút); hàm definer `students_merge` nhận `choices jsonb`, khóa `FOR UPDATE` hai hồ sơ theo thứ tự id, so phiên bản trước khi ghi.
- **Người giám hộ (FR-011a):** dùng lại `POST /students/:id/guardians`, `PATCH /guardian-relationships/:id`, luồng tiếp nhận; thêm đọc lịch sử thay đổi quan hệ từ audit (chỉ loại thay đổi, người, thời điểm).
- **Thời gian (FR-086a):** điều kiện ghi/kiểm tại DB dùng `now()` của DB; app chỉ dùng đồng hồ cho hiển thị và cho điều kiện không ghi xuống DB. Bảng luồng → nguồn thời gian do Lane K điền dưới đây.
- **Nháp offline (FR-073):** khóa lưu theo user id; giới hạn: không xóa từ xa khi thiết bị mất mạng — giảm thiểu bằng hạn 7 ngày, xóa khi đăng nhập tài khoản khác, không lưu S3/tệp, kiểm lại quyền khi đồng bộ.
- **CI (D-37):** job riêng `e2e-full-002`, chỉ `pull_request`; repo công khai → runner chuẩn miễn phí.
- **Ghi chú triển khai Lane J (T191):** cột `code` lưu kiểu `text` + UNIQUE `(organization_id, lower(code))` + CHECK
  thay cho kiểu `citext` — cùng bảo đảm "duy nhất không phân biệt hoa thường" mà không cần cài extension (chưa có
  extension nào; hàm tổng hợp của `citext` làm hỏng phép so sánh catalog của test nâng cấp migration). Mã tự sinh bằng
  trigger `BEFORE INSERT` (`CN` + số lớn nhất hiện có + 1, tối thiểu 3 chữ số, khóa tư vấn theo tổ chức) nên mọi đường
  tạo chi nhánh (API, seed, fixture) đều có mã. Audit dùng khóa `branchCode` vì danh sách cho phép của audit luôn bỏ
  khóa chứa "code" (mã kích hoạt/khôi phục); chỉ riêng `branchCode` được giữ.
- **Ghi chú triển khai Lane J (T193):** `scope_stamp` lưu `{ v, requestedBy, role, scope: "org" | [branchId…],
  branchId?, exportKey, subjects? }`; `subjects` = các trẻ có trong tệp kèm mức dữ liệu đã dùng cho từng trẻ (mức mã hóa
  căn cứ đồng ý: S2/S2F ← M1), do job ghi một lần. Trigger `data_exports_stamp_write_once` bảo đảm phần yêu cầu không đổi
  và `subjects` chỉ ghi một lần. `assertExportStillAllowed` (platform/export/scope.ts) chạy ở yêu cầu, job, cấp link
  (`GET /exports/{id}/download?mode=link`, bổ sung) và khi đọc tệp thật (`/files/blob`). Lý do audit
  `export.scope_changed`: `<bước>:<role_switched|role_lost|branch_out_of_scope|scope_narrowed|subjects|no_stamp|…>`.
  Từ chối bên trong transaction được ghi audit tách rời (transaction bị hoàn tác). Bản xuất danh sách chỉ dùng S0–S1
  nên rút đồng ý M1 không chặn; hồ sơ/ẩn danh/gói một trẻ dùng S2 nên bị chặn. Người dùng mất hết vai trò bị chặn sớm
  hơn ở bước dựng ngữ cảnh tenant (403, quy tắc 001). Job gói của người đã mất vai trò bị bộ chạy job từ chối
  (`requireActiveRole`) nên đứng ở `queued` cho tới khi hết hạn — hành vi có sẵn, không bao giờ tạo tệp.
- **Ghi chú triển khai Lane J (T194):** migration 0034 thay thân `app_student_levels_compute` (cùng chữ ký): trẻ
  `withdrawn` → `admin_staff` không còn mức nào; Chủ TT và QL chi nhánh hiện tại của hồ sơ (= chi nhánh của đoạn theo
  học cuối, vì không chuyển chi nhánh được trẻ đã nghỉ) giữ mức, vẫn bị gỡ theo rút đồng ý từng mục đích (FR-018c; Chủ
  TT giữ như quy tắc hiện có). GV/CG (kể cả từng phụ trách) và phụ huynh vốn đã bị từ chối ở 0019; phụ huynh bị từ chối
  cả khi liên kết được xác minh lại (chặt hơn FR-007a, vì FR-007/FR-026 thu hồi liên kết khi nghỉ). Hàm TS
  `computeStudentLevels` đổi cùng commit (parity T010). Audit: mỗi lần xem hồ sơ trẻ đã nghỉ đều ghi `student.viewed` /
  `student.section.viewed` kèm `enrollmentStatus: "withdrawn"` (không gộp 15 phút); export đã có audit riêng. Hành
  chính chuyển trẻ sang "Đã nghỉ" vẫn được: ghi trạng thái là lệnh cuối của transaction và phản hồi chỉ gồm trạng thái
  mới (`accessEnded: true`).

### Nguồn thời gian theo luồng (FR-086a, Lane K T200 — rà soát 2026-12-09)

Quy tắc: điều kiện được **ghi và kiểm tại DB** dùng `now()` của DB; điều kiện chỉ ghi/kiểm ở API dùng đồng hồ API
(`deps.clock`). Lưu `timestamptz` (UTC); web hiển thị theo `Asia/Ho_Chi_Minh` (`apps/web/lib/format.ts`). Chỉ sửa nơi
một luồng **ghi bằng một đồng hồ và kiểm bằng đồng hồ khác** (cột "Sửa").

| # | Luồng | Ghi hạn (nguồn) | Kiểm ở đâu (nguồn) | Sửa |
|---|---|---|---|---|
| 1a | Phiên đăng nhập 001 (access/refresh, idle, tuyệt đối, xác thực lại 15 phút) | `identity/infra/sessions.ts` (API) | `authenticate`, `requireRecentAuth` (API); DB không kiểm | Không — một nguồn |
| 1b | Phiên mở S3 có lý do (30 phút) | `sensitive_access_sessions` DEFAULT `now()` (DB) | `app_student_levels*`, RLS, CHECK (DB) | **Có:** lý do kết thúc "expired" trước dùng `Date.now()` → tính bằng SQL `expires_at <= now()` |
| 2 | Khôi phục MFA / mã khôi phục / token đặt lại mật khẩu, mở khóa, đổi email, lời mời | `identity/*`, `tenancy/*` (API) | cùng service (API) | Không — một nguồn |
| 3 | Hết hạn đồng ý | 002 không có hạn theo giờ (đồng ý có hiệu lực tới khi rút; thời hạn pháp lý chờ NB-03). Rút đồng ý: trạng thái trong DB; `signed_on <= current_date` (DB) | `app_consent_*`, gate (DB, theo trạng thái) | Không |
| 4a | Lưu giữ tệp nhập 7 ngày | `import_batches.purge_after` DEFAULT `now() + 7 days` (DB) | `imports_job_purge()` (DB) | Không |
| 4b | Báo cáo lỗi nhập 24 giờ | `mapping_confirmed_at` (API) | `errorReport` (API) | Không — một nguồn |
| 4c | Hoàn tác nhập 48 giờ | trước: `completed_at` (API) → `undo_deadline` (trigger DB) | trước: chỉ route/service (API) | **Có (T199, 0036):** `completed_at = now()`; kiểm ở `imports_undo_request` / `_begin` / `_finish` / `imports_undo_created_student` + trigger (DB); `canUndo` theo DB |
| 5a | Hết hạn export 24 giờ (001 + 002) | trước: `completed_at`, `expires_at` (API) | trước: xem/tải/cấp link (API) **và** job dọn `platform_expired_export_files` (DB) | **Có:** ghi `now()` / `now() + 24 h`; xem, tải, cấp link, đọc tệp so `expires_at <= now()` trong SQL |
| 5b | Link tải ký 5 phút | `signDownload` (API) | `verifyDownload` (API) | Không — một nguồn |
| 6 | Dọn tệp (export hết hạn, tệp nhập, tệp nhiễm) | `platform_mark_exports_expired`, `imports_job_purge` (DB) | cùng hàm (DB) | Không |
| 7 | Hết hạn đề nghị chuyển 14 ngày | trước: `expires_at` (API) | trước: chấp nhận/xem (API) **và** job ngày `students_platform_transfers_daily` (DB) | **Có:** ghi bằng DEFAULT `now() + 14 days`; chấp nhận/`canDecide` so trong SQL |
| 8 | Lịch job | khóa idempotency `tên:ngày/giờ` theo đồng hồ worker (chỉ chống chạy trùng) | điều kiện trong job dùng `now()`/`current_date` (DB) | Không — job chạy chậm vẫn quyết định theo thời điểm chạy (test) |
| 9a | Nháp hồ sơ trên máy chủ 7 ngày | DEFAULT + trigger `now() + 7 days` (DB) | purge ngày (DB); trước: danh sách/sửa không lọc | **Có:** danh sách/sửa lọc `expires_at > now()` |
| 9b | Nháp offline trên thiết bị 7 ngày | đồng hồ thiết bị (web) | web, chỉ để **xóa** (không cấp quyền) | Không (T201: máy chủ kiểm lại khi đồng bộ) |
| 10 | Hạn yêu cầu dữ liệu | `due_on` = ngày UTC (`todayOf`, API) + N ngày | nhắc hạn `due_on <= current_date + N` (DB, ngày UTC) | Không — cùng "ngày UTC" |

Ghi chú: "hôm nay" ở API (`todayOf`) và DB (`current_date`, máy chủ UTC) đều là **ngày UTC** — nhất quán giữa app và DB,
nhưng 00:00–07:00 giờ Việt Nam là ngày hôm trước (ảnh hưởng hạn yêu cầu dữ liệu, ngày hiệu lực chuyển chi nhánh, ngày
phân công). Đổi sang ngày theo múi giờ tổ chức là thay đổi ngữ nghĩa → trình founder, chưa sửa. Web hiển thị cố định
`Asia/Ho_Chi_Minh`, chưa theo cài đặt `organizations.timezone`.
Test: `apps/api/tests/integration/clock-sources.test.ts` (sát hạn 2 s trước / 1 s sau, đồng hồ app lệch ±hàng trăm
ngày so với DB, job ngày chạy trễ), `apps/api/tests/integration/imports/undo-db-time.test.ts` (hoàn tác).

### Nháp offline — giới hạn và giảm thiểu (FR-073, Lane K T201)

Đã làm (`apps/web/lib/offline/drafts.ts`, `draft-sync.ts`, `sync.ts`, wizard tạo hồ sơ):
- **Gắn tài khoản:** lưu IndexedDB theo khóa `userId:id`, chỉ liệt kê cho người đã lưu; khi tài khoản khác đăng nhập
  trên cùng thiết bị, shell đã đăng nhập chạy `claimDevice` → **xóa** nháp của mọi tài khoản khác (không chỉ ẩn).
- **Xóa:** khi đăng xuất (toàn bộ thiết bị), đổi tài khoản, 7 ngày sau lần lưu cuối chưa đồng bộ (kiểm mỗi lần đọc,
  đồng hồ thiết bị — chỉ dùng để xóa, không cấp quyền), mất quyền với trẻ (`GET /me/student-access`), máy chủ từ chối khi
  đồng bộ (mất quyền / thiếu đồng ý: 403, 404, `role_required`, `consent_required`), và sau khi đồng bộ xong.
- **Nội dung:** chỉ S0–S2 cho thao tác đang làm; mức S2F/S3M/S3/P0 bị từ chối; chỉ giá trị JSON thuần — tệp, Blob,
  dữ liệu nhị phân, chuỗi `data:`/`blob:` bị từ chối; không lưu token/phiên.
- **Đồng bộ qua endpoint thường:** không có đường riêng cho offline; máy chủ kiểm lại quyền + đồng ý ở từng yêu cầu như
  mọi thao tác (test API hiện có: `consent_required`, mất phân công/đổi vai trò → 403/404).
- **Xung đột không ghi đè:** nháp ghi lại phiên bản bản ghi gốc (`base` = id + `updatedAt`); trước khi gửi so phiên bản,
  máy chủ trả `version_conflict`/`conflict` cũng tính là xung đột → giữ nháp, hiện hai bản cạnh nhau, người dùng chọn
  "Giữ bản trên máy này" (gửi có chủ đích, vẫn bị máy chủ kiểm) hoặc "Dùng bản trên máy chủ" (xóa nháp trên máy).
  401 (hết phiên) không xóa nháp — đăng nhập lại rồi gửi.

Giới hạn (không cam kết): **không xóa từ xa được nháp trên thiết bị đang mất mạng** — thiết bị bị mất/bị thu hồi quyền
khi offline vẫn giữ nháp tới khi có mạng hoặc hết 7 ngày; người cầm máy đang đăng nhập có thể đọc nháp trên màn hình
trong thời gian đó; người có quyền truy cập hệ điều hành/trình duyệt có thể đọc IndexedDB (không mã hóa riêng).
Giảm thiểu: chỉ S0–S2, không tệp, không S3; hạn 7 ngày; xóa khi đăng xuất / đổi tài khoản / mất quyền ngay khi có mạng;
máy chủ không tin dữ liệu từ thiết bị (kiểm lại quyền + đồng ý, không ghi đè); thu hồi phiên (001, `ops:revoke-sessions`)
chặn gửi lên; hướng dẫn vận hành: báo mất thiết bị → thu hồi phiên + đổi mật khẩu. Chưa mã hóa IndexedDB bằng khóa
phiên (khóa phải nằm ngoài IndexedDB — 001 cấm lưu token ở đó); có thể cân nhắc sau nếu founder yêu cầu.

## Rủi ro và cách giảm thiểu

| Rủi ro | Mức | Giảm thiểu |
|---|---|---|
| Sai lệch giữa quyền ở service và hàm `app_student_levels` làm lộ S2F/S3 | Cao | Parity test TS↔SQL trên ma trận đầy đủ; levels-matrix sinh từ permissions.md; S3 truy vấn trực tiếp trả 0 dòng (TC-21); rà soát NB-04 |
| Hiệu năng RLS theo dòng gọi hàm `SECURITY DEFINER` | Trung bình | Đo SC-012 với seed 1.400 trẻ; index phân công/liên kết; lọc phạm vi trong truy vấn ứng dụng; tối ưu sau đo, không đoán |
| Tệp độc hại / ZIP bomb qua nhập Excel hoặc tài liệu | Cao | Quét ClamAV trước khi đọc; tiền kiểm ZIP (yauzl) + bộ đếm byte; chỉ `.xlsx/.csv`; worker giới hạn thời gian; không thực thi công thức |
| `exceljs` ít bảo trì, phụ thuộc cũ | Trung bình | `pnpm audit` CI; interface `SpreadsheetReader` để thay thư viện; tiền kiểm độc lập |
| ClamAV tốn RAM, vượt cấu hình VM pilot | Trung bình | Hàng đợi + `CLAMD_MAX_CONCURRENCY` (mặc định 1); benchmark T176 (RAM, CPU, thời gian, p95 API); so `clamd` với `clamscan` theo lô; không nâng RAM khi chưa có số đo và founder duyệt |
| Phạm vi FQ-1/FQ-2 làm giáo viên/chuyên gia tư vấn thiếu thông tin | Thấp | Kiểm chứng 7 chi nhánh; đổi được bằng ma trận (permissions.md §3) không đổi schema, cần founder duyệt |
| Job đang chạy tiếp tục ghi sau khi rút đồng ý | Cao | `ConsentCheckpoint` kiểm tra tại đầu job, trước mỗi khối, trước bước ghi cuối (FR-017b); test T175 |
| Lưu ý an toàn thiết yếu bị ẩn lúc chờ rà soát | Trung bình | Mục "Cần rà soát" đứng đầu danh sách việc QL; người chịu trách nhiệm ghi sẵn; quy tắc pháp lý chờ NB-03 trước G3 |
| Nhập S2 × đồng ý M1 (FQ-3) giảm giá trị nhập ban đầu | Thấp | Trường bị từ chối hiện rõ ở xem trước + báo cáo kết quả (không lưu giá trị); nhập lại sau khi có đồng ý, idempotent |
| Quy trình xác minh giám hộ/đồng ý chưa được pháp lý xác nhận | Cao (trước G3) | Chỉ dữ liệu giả lập; khóa dữ liệu thật ở DB; V2/hàng loạt khóa; runbook đánh dấu "chờ NB-03" |
| Nhiều agent sửa cùng module `students` | Trung bình | Lane theo thư mục con, contract nội bộ chốt ở Phase 2; integration + isolation khi ghép |
| Thay đổi contract 001 làm hỏng 001 | Trung bình | Thay đổi cộng thêm; chạy lại toàn bộ test 001 |

## Điều kiện trước `/speckit-implement`

1. ✅ Founder đã trả lời FQ-1 → FQ-7, UX 002 và đồng ý định hướng 7 thay đổi contract 001 (2026-12-03, D-33/D-34); không
   cần duyệt lại toàn bộ plan vì không có thay đổi quan trọng ngoài các quyết định đó.
2. ✅ 001 đã merge vào `main` (commit `bb6e44f`, PR #1). Bộ test 001 chạy lại ở T039 trước khi mở lane (ghi kết quả thật).
3. ✅ `/speckit-analyze` lần 3 (sau FQ): không còn CRITICAL/HIGH chặn (analysis-report.md "Lần 3").
4. Contracts 002 (`contracts/`) merge trước khi các lane chạy song song (feature-dependencies §5).
5. Thay đổi contract 001 nào trở thành breaking change hoặc đổi chính sách bảo mật đã duyệt → dừng, trình founder.

## Complexity Tracking

Không có vi phạm Hiến chương cần biện minh. Độ phức tạp đã chấp nhận:

| Thành phần | Vì sao cần | Phương án đơn giản hơn bị loại vì |
|---|---|---|
| Hàm `app_student_levels` + RLS theo trẻ trên mọi bảng 002 | FR-033b: thực thi S0–S3 ở tầng dữ liệu | Chỉ kiểm tra ở service trái FR-033b và Hiến chương VI |
| Hai cài đặt quy tắc quyền (TS + SQL) + parity test | Lớp ứng dụng chạy trước, DB là lớp hai độc lập | Ứng dụng gọi hàm SQL thay vì tự kiểm: mất lớp phòng thủ độc lập |
| Tách bảng theo mức (`students`/`student_details`, `external_assessments`/`…_contents`, `shared_recommendations`) | RLS theo dòng đủ thực thi S-level | Quyền theo cột/view theo vai trò khó kiểm thử, dễ lệch |
| `app.active_role` trong ngữ cảnh DB | Người nhiều vai trò; DB phải theo vai trò đang chọn | Suy ra từ role_assignments sai với người nhiều vai trò |
| Container ClamAV (hạ tầng mới) | FR-051/FR-056a quét mã độc bắt buộc, không gửi tệp ra ngoài | Không quét trái 001/FR-031a; dịch vụ đám mây gửi tệp trẻ ra ngoài |
| Staging `import_rows` + 5 job nhập | Xem trước, sửa ô, idempotent, phục hồi sau gián đoạn, hoàn tác | Nhập đồng bộ trong request không phục hồi được và không xem trước toàn bộ |
| Cổng `ConsentSubjectDirectory` | Tránh phụ thuộc vòng students ↔ consent | Gộp consent vào students: consent gate (dùng bởi 004–014) dính vào module lớn |
| Thư viện mới `yauzl`, `heic-decode`, `pdfkit`, `archiver` | Tiền kiểm ZIP, HEIC (FR-051), PDF tóm tắt và gói (FR-066) | Tự viết parser ZIP/HEIC/PDF rủi ro cao hơn; Chromium headless nặng |
| `record_revisions` dùng chung | FR-041 phiên bản cho nhiều loại đối tượng | Bảng lịch sử riêng từng loại nhân đôi policy/migration |
| `in_app_notifications` ở platform | FR-030, FR-060 cần thông báo trong ứng dụng | Chờ module thông báo của 005/009 làm 002 thiếu yêu cầu |
