# Implementation Plan: Hồ sơ trẻ và kết quả đánh giá

**Branch**: `002-student-profile` (thư mục spec; chưa tạo nhánh git) | **Date**: 2026-12-03 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/002-student-profile/spec.md` (quyết định founder Q1–Q3 2026-12-03 + Clarifications lần 2)

**Trạng thái**: Chờ founder duyệt plan (kèm thay đổi contract 001 ở §"Thay đổi contract 001" và câu hỏi FQ-1 → FQ-5; FQ-6, FQ-7 phát sinh từ `/speckit-analyze` — xem `analysis-report.md`).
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
đồng/tháng (ClamAV có thể cần thêm RAM — FQ-5).

**Scale/Scope**: 1 tổ chức pilot, 7 chi nhánh, ~150–1.400 trẻ (≤ 200/CN), ~100–300 người dùng; ~22 màn hình mới
(danh sách/tạo/chi tiết 7 tab, thẻ trẻ, nháp, giám hộ/xác minh, đồng ý, yêu cầu dữ liệu, hồ sơ khám, mở có lý do, nhập
5 bước, chuyển chi nhánh, lịch sử truy cập, "Con của tôi", cài đặt); 3 module backend; 7 migration; 33 bảng tenant + 1
platform + 3 global.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.* Đối chiếu Hiến chương **v1.2.0**. Kết quả trước
và sau thiết kế: **ĐẠT**, với điều kiện founder duyệt các thay đổi contract 001 (§ dưới) và các mặc định FQ-1 → FQ-4.

| # | Nguyên tắc | Cách plan đáp ứng | Kết quả |
|---|---|---|---|
| I | An toàn của trẻ | Hồ sơ khám chép **nguyên văn**, nhãn "Theo [cơ sở], ngày", không trường/đường nào tạo hay suy diễn chẩn đoán (TC-09, R2-08); hồ sơ lấy trẻ làm trung tâm (9 lĩnh vực, điểm mạnh, sở thích, động lực); trạng thái "Chưa biết/Chưa đánh giá/Chưa có dữ liệu"; lưu ý an toàn nổi bật và không tự ẩn khi rút M2 (FQ-4) | Đạt |
| II | Privacy by Design | Đánh giá dữ liệu cá nhân data-model §6; S-level là thuộc tính kiến trúc (tách bảng + hàm DB); tối thiểu hóa (bằng chứng xác minh chỉ lưu loại; staging xóa sau 7 ngày; nháp thiết bị S0–S2); đồng ý theo mục đích trước xử lý; không dữ liệu thật (FR-069 trigger DB); bí danh hóa ghi rõ "không phải ẩn danh"; quét mã độc cục bộ | Đạt |
| III | Con người phê duyệt AI | Không AI trong 002; consent gate chặn M5; nguồn N6 khóa; "góc nhìn tối thiểu cho AI" chỉ trả khi gate cho phép | Đạt (không áp dụng xử lý AI) |
| IV | Bằng chứng | 002 không có nội dung chuyên môn; chỉ lưu **tên** công cụ đánh giá, không bộ câu hỏi/thang điểm có bản quyền; không đánh giá hiệu quả phương pháp | Đạt |
| V | Trải nghiệm giáo viên | Thẻ trẻ một màn hình, ≤ 2 chạm; thêm sở thích ≤ 30 giây (1 trường + chọn nhanh, nguồn mặc định N3); tạo trẻ 3 bước/4 trường, lưu nháp; nhập Excel thay vì nhập lại; mobile-first 360 px; trạng thái tải/rỗng/lỗi/offline. Giảm việc cho giáo viên: không bắt giáo viên nhập hành chính | Đạt |
| VI | Tenant isolation 11 kênh | Xem bảng "Tách biệt tenant theo kênh" bên dưới; mọi bảng mới RLS ENABLE+FORCE, phân loại trong registry (TC-45); `app_user`/`app_job` không BYPASSRLS; ngữ cảnh thiếu/sai/giả mạo → từ chối (TC-06); test chéo tenant + chéo chi nhánh + chéo trẻ; job mang ngữ cảnh đã ký | Đạt |
| VII | Test-first | Thứ tự tasks: test quyền theo trẻ, parity, RLS, consent gate, chuyển chi nhánh, nhập viết **trước** triển khai; TC-01 → TC-28 | Đạt |
| VIII | Đơn giản | Modular monolith, **3 module** (không vòng phụ thuộc nhờ cổng `ConsentSubjectDirectory`); một bảng mục có cấu trúc + một bảng phiên bản; trạng thái đồng ý tính khi đọc; không Redis/search engine/pg_trgm; ClamAV là hạ tầng duy nhất thêm, có lý do (Complexity Tracking) | Đạt |
| IX | Truy vết | Audit append-only của 001 với danh mục action 002 (api-v1 §10); xem S3/tải tệp ghi từng lần; S1–S2 gộp 15 phút; phiên bản cho hồ sơ phát triển/mục/khuyến nghị; hồ sơ khám đã xác minh bất biến; lịch sử truy cập theo trẻ | Đạt |
| X | Chi phí, không khóa nhà cung cấp | Không dịch vụ trả phí; thư viện mã nguồn mở; `MalwareScanner`, `SpreadsheetReader`, `FileStorage` qua interface; ClamAV có thể cần thêm RAM (FQ-5, ước tính +100–250 nghìn đồng/tháng) | Đạt — chờ FQ-5 cho chi phí hạ tầng |
| XI | Không dữ liệu giả mạo | Seed 140 trẻ giả lập có cờ, chặn production; tệp nhập/hồ sơ khám/tệp mẫu đánh dấu GIẢ LẬP; hệ thống không tự điền/suy đoán (FR-043) | Đạt |
| XII | Tăng dần | Chỉ tạo bảng của 002; điểm mở rộng 003–010 là interface/loại sự kiện, không bảng/màn hình của feature khác; lát cắt US1 → US11 dùng/kiểm thử độc lập | Đạt |
| XIII | Xuất dữ liệu | Exporter `students.*` vào khung 001; trọn bộ một trẻ (JSON+CSV+PDF+tệp gốc); xác thực lại, audit, 24 giờ, chống formula injection | Đạt |
| — | Ưu tiên sản phẩm (M-2) | Các mặc định thận trọng (FQ-1 → FQ-4) chọn phương án an toàn/riêng tư hơn khi chưa có quyết định; UX được tối ưu trong phạm vi đó | Đạt |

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

## Thay đổi contract 001 (cần founder duyệt cùng plan — CLAUDE.md "thay đổi contract chung cần plan được duyệt")

1. `withDbContext` thêm `activeRole` → `app.active_role`; hàm `app_current_role()` (R2-03). Cộng thêm, tương thích ngược.
2. `authz`: thêm loại grant `PC/PCL/PCT/LK/R`, action 002 vào ma trận; `permissions.md` 001 §5 đã cho phép.
3. `platform/files`: `registerFilePurpose` có `canRead` + `scan`; `file_objects.scan_status`; `MalwareScanner`; `storeUpload`
   chung cho PDF/ảnh/HEIC (thay `sanitizeImage` chỉ cho logo — logo giữ nguyên hành vi).
4. `platform/export`: `registerBundleExporter` (ZIP).
5. `platform`: `in_app_notifications` + `notifyUser`.
6. `audit`: thêm index `(organization_id, target_type, target_id, created_at DESC)`; không đổi bảng.
7. Danh sách trắng tác nhân job `system:*` mới.

Mỗi thay đổi có test hồi quy của 001 chạy lại (bộ isolation + security + E2E 001) trước khi merge.

## Project Structure

### Documentation (this feature)

```text
specs/002-student-profile/
├── spec.md              # đã cập nhật Clarifications lần 2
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

## Rủi ro và cách giảm thiểu

| Rủi ro | Mức | Giảm thiểu |
|---|---|---|
| Sai lệch giữa quyền ở service và hàm `app_student_levels` làm lộ S2F/S3 | Cao | Parity test TS↔SQL trên ma trận đầy đủ; levels-matrix sinh từ permissions.md; S3 truy vấn trực tiếp trả 0 dòng (TC-21); rà soát NB-04 |
| Hiệu năng RLS theo dòng gọi hàm `SECURITY DEFINER` | Trung bình | Đo SC-012 với seed 1.400 trẻ; index phân công/liên kết; lọc phạm vi trong truy vấn ứng dụng; tối ưu sau đo, không đoán |
| Tệp độc hại / ZIP bomb qua nhập Excel hoặc tài liệu | Cao | Quét ClamAV trước khi đọc; tiền kiểm ZIP (yauzl) + bộ đếm byte; chỉ `.xlsx/.csv`; worker giới hạn thời gian; không thực thi công thức |
| `exceljs` ít bảo trì, phụ thuộc cũ | Trung bình | `pnpm audit` CI; interface `SpreadsheetReader` để thay thư viện; tiền kiểm độc lập |
| ClamAV tốn RAM, vượt cấu hình VM pilot | Trung bình | FQ-5; phương án `clamscan` theo lô (chậm hơn, chi phí 0) |
| Mặc định thận trọng FQ-1/FQ-2 làm giáo viên/chuyên gia tư vấn thiếu thông tin | Trung bình | Kiểm chứng 7 chi nhánh; đổi được bằng ma trận (permissions.md §3) không đổi schema |
| Mâu thuẫn nhập S2 × đồng ý M1 (FQ-3) giảm giá trị nhập ban đầu | Thấp | Cảnh báo rõ theo dòng; nhập lại cột S2 sau khi ghi đồng ý (chế độ "bổ sung trường trống") |
| Quy trình xác minh giám hộ/đồng ý chưa được pháp lý xác nhận | Cao (trước G3) | Chỉ dữ liệu giả lập; khóa dữ liệu thật ở DB; V2/hàng loạt khóa; runbook đánh dấu "chờ NB-03" |
| Nhiều agent sửa cùng module `students` | Trung bình | Lane theo thư mục con, contract nội bộ chốt ở Phase 2; integration + isolation khi ghép |
| Thay đổi contract 001 làm hỏng 001 | Trung bình | Thay đổi cộng thêm; chạy lại toàn bộ test 001 |

## Điều kiện trước `/speckit-implement`

1. Founder duyệt spec 002 (toàn văn, gồm Clarifications lần 2) và plan này, gồm §"Thay đổi contract 001".
2. Founder trả lời hoặc chấp nhận mặc định FQ-1 → FQ-5.
3. 001 đã merge vào main; bộ test 001 đạt trên main.
4. `/speckit-analyze` không còn vấn đề CRITICAL/HIGH.
5. Contracts 002 (`contracts/`) merge trước khi các lane chạy song song (feature-dependencies §5).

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
