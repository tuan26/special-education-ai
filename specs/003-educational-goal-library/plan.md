# Implementation Plan: Thư viện giáo dục — hệ thống kiến thức chuyên môn có kiểm định

**Branch**: `agent/003-spec` (thư mục `specs/003-educational-goal-library`) | **Date**: 2026-12-08 | **Spec**: [spec.md](./spec.md)

**Input**: spec 003 (Clarifications 2026-12-08, quyết định founder D-42 → D-45); nghiên cứu `docs/research/003-*.md`.

**Trạng thái**: Plan chờ founder duyệt cùng spec. **Chưa chạy `/speckit-implement`.** Triển khai bắt đầu sau khi PR Feature
002 được founder duyệt (003 dùng kho tệp, khung nhập/xuất và danh mục của 001/002).

## Summary

003 thêm module backend `library` và các màn hình "Thư viện" cho một hệ thống kiến thức có cấu trúc: nhóm kỹ năng → kỹ năng
(đồ thị kỹ năng nền không chu trình) → mục tiêu mẫu → hoạt động → định nghĩa chỉ số. Mỗi mục có phiên bản bất biến khi đã
duyệt, vòng đời 6 trạng thái (Draft → Review Requested → Approved → Published → Deprecated → Archived), kiểm định độc lập,
nguồn + nhóm giấy phép + mức bằng chứng A–D. **Một bộ bảng** chứa cả thư viện chung (`organization_id IS NULL`, quản lý bởi
vai trò nền tảng — D-42) và thư viện riêng (theo tenant, RLS). Tìm kiếm tiếng Việt bằng cột chuẩn hóa không dấu + `pg_trgm`
của PostgreSQL. Contract chỉ đọc `LibraryQuery` cho 004/010 (chỉ Published, A–C, đúng tenant — D-43). 003 không có dữ liệu trẻ,
không có AI, không dịch vụ ngoài, không chi phí hạ tầng mới.

## Technical Context

**Language/Version**: TypeScript 6.0.x, Node.js 22 LTS (giữ nguyên).

**Primary Dependencies**: giữ toàn bộ stack 001/002 (Fastify 5, Zod 4, Kysely, pg-boss, exceljs, Next 16, React 19, Tailwind 4).
**Không thêm thư viện mới.** Extension PostgreSQL `pg_trgm` (contrib, có sẵn trong image `postgres:16`) — bật ở `db:bootstrap`
(cần superuser), migration chỉ tạo index.

**Storage**: PostgreSQL 16 (RLS ENABLE+FORCE); kho tệp 001 cho tài liệu nội bộ (mục đích `library_document`, quét ClamAV như
002 — chỉ `clean` được đọc).

**Testing**: Vitest unit; Vitest + Testcontainers (integration, isolation, security); Playwright + axe (360/1280 px);
dependency-cruiser cho ranh giới module `library`.

**Target Platform**: như 001/002 (PWA trên điện thoại + máy tính).

**Project Type**: Web application trong monorepo hiện có.

**Performance Goals**: tìm kiếm trung vị ≤ 1 giây với 2.000 mục trên 4G mô phỏng (SC-003); API tìm kiếm p95 < 300 ms ở quy mô
pilot; trang hoạt động dùng được ≤ 2 giây trên 4G.

**Constraints**: không dữ liệu trẻ trong mọi bảng 003; không gọi dịch vụ ngoài/AI; không sao chép nội dung thương mại; nội
dung mẫu là Draft có nhãn; hạ tầng không đổi.

**Scale/Scope**: thư viện chung ~150–250 kỹ năng, 100–150 mục tiêu, 80–120 hoạt động (thiết kế cho ≥ 2.000 mục/tổ chức);
~11 màn hình; 1 module backend; 3 migration (0040–0042).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.* Đối chiếu Hiến chương v1.2.0. Kết quả trước và sau
thiết kế: **ĐẠT**.

| # | Nguyên tắc | Cách plan đáp ứng | Kết quả |
|---|---|---|---|
| I | An toàn của trẻ | Không trường chẩn đoán/độ tuổi chuẩn (FR-006); danh mục an toàn + nội dung cấm + điều kiện dừng bắt buộc (FR-015, FR-016); mục hành vi/cảm giác cần kiểm định chuyên ngành (FR-018, D-44, D-45) | Đạt |
| II | Privacy by Design | Không lưu dữ liệu trẻ; contract nhận thuộc tính khái quát, không định danh trẻ (FR-062); cảnh báo không nhập tên trẻ (FR-072) | Đạt |
| III | Con người phê duyệt AI | Không AI trong 003; contract chỉ đọc; Approved ≠ Published; AI không ghi thư viện (FR-064) | Đạt |
| IV | Bằng chứng | Nguồn + nhóm giấy phép + mức bằng chứng + giới hạn + người kiểm định bắt buộc; chỉ Published A–C vào contract AI; cam kết biên soạn độc lập; không sao chép công cụ thương mại (FR-057 → FR-060) | Đạt |
| V | Trải nghiệm giáo viên | Tìm không dấu, bộ lọc nhanh, trang hoạt động một cột, an toàn đầu trang, 360 px; không thư mục lồng nhau (FR-050 → FR-056) | Đạt |
| VI | Tenant isolation | Bảng lớp `shared_catalog` có RLS; thư viện chung chỉ đọc khi Published; tham chiếu chéo tổ chức bị chặn bằng trigger; contract AI lọc ở hàm DB | Đạt |
| VII | Test-first | Test RLS/isolation, vòng đời, độc lập kiểm định, bất biến phiên bản, DAG, contract AI viết trước | Đạt |
| VIII | Đơn giản | Một module; một bộ bảng cho thư viện chung và riêng; tìm kiếm bằng PostgreSQL; phiên bản = hàng bất biến | Đạt (xem Complexity Tracking) |
| IX | Truy vết | Audit append-only cho chuyển trạng thái, công bố, ngừng dùng, danh mục; lịch sử phiên bản so sánh theo trường | Đạt |
| X | Chi phí | Không thư viện/dịch vụ mới; `pg_trgm` có sẵn | Đạt |
| XI | Không dữ liệu giả | Nội dung mẫu Draft có cờ `is_sample`; không seed vào Published | Đạt |
| XII | Tăng dần | Chỉ bảng của 003; IEP, buổi học, AI là contract/sự kiện cho 004/005/010 | Đạt |
| XIII | Xuất dữ liệu | Xuất thư viện riêng CSV/XLSX/JSON qua khung xuất 001 | Đạt |

### Tách biệt tenant theo kênh (Hiến chương VI)

| Kênh | Cách tách trong 003 |
|---|---|
| (1) Database | Bảng `library_*` có `organization_id uuid NULL`. RLS `app_user`/`app_job`: đọc khi `organization_id = app_current_org()` **hoặc** (`organization_id IS NULL` và phiên bản `published`/`deprecated`); ghi chỉ khi `organization_id = app_current_org()`. Thư viện chung ghi qua `app_platform` với vai trò thư viện nền tảng. Trigger chặn tham chiếu (kỹ năng nền, liên kết mục tiêu–hoạt động, `derived_from`) tới mục riêng của tổ chức khác |
| (2) API | Route tổ chức qua `tenantRoutes`; route thư viện hệ thống qua route nền tảng + `platform_library_roles`; 404 ngoài phạm vi |
| (3) Object storage | Tài liệu nội bộ khóa `org/{orgId}/library_document/{uuid}`; chỉ `clean` |
| (4) Tác vụ nền | Job nhập/xuất thư viện riêng chạy với ngữ cảnh tổ chức đã ký (khung 001) |
| (5) Bộ nhớ đệm | Không cache máy chủ; service worker không cache `/api/*` |
| (6) Xử lý AI | Không có; contract `LibraryQuery` lọc tenant + Published + A–C trong hàm DB |
| (7) RAG/vector | Không dùng ở 003 (010 chỉ mục hóa đúng tập contract trả) |
| (8) Nhập/xuất | Lô gắn tổ chức + người nhập; dòng vào Draft |
| (9) Thông báo | Hàng chờ kiểm định qua `in_app_notifications` theo tổ chức |
| (10) Log và nhật ký | Audit theo tổ chức; thư viện chung ghi audit nền tảng |
| (11) Sao lưu | Theo 001 |

## Thay đổi contract 001/002 (bổ sung tương thích ngược)

| # | Contract cũ | Contract mới | Lý do | Tương thích ngược |
|---|---|---|---|---|
| 1 | `TableClass = tenant \| user \| platform \| global` | Thêm lớp **`shared_catalog`**: `organization_id NULL` (thư viện chung) hoặc khác NULL (riêng), RLS bắt buộc, isolation test riêng | Một bộ bảng cho thư viện chung + riêng (R3-01) | Có: lớp mới, lớp cũ giữ nguyên |
| 2 | Vai trò nền tảng chỉ có `platform_admins` | Thêm `platform_library_roles` (biên soạn / kiểm định / quản lý thư viện hệ thống; gán theo người dùng; audit; MFA bắt buộc) | D-42 | Có: bảng mới |
| 3 | Ma trận quyền tổ chức | Thêm action `library.read`, `library.author`, `library.review`, `library.publish`, `library.manage`, `library.import`, `library.export`; vai trò bổ sung "Biên soạn thư viện", "Kiểm định thư viện" (gán thêm cho thành viên) | FR-031, ma trận quyền | Có |
| 4 | `registerFilePurpose` (002) | Thêm mục đích `library_document` (`canRead` theo phạm vi chia sẻ; quét bắt buộc) | FR-040 | Có |
| 5 | Khung xuất 001; đọc bảng tính 002 | Thêm exporter `library.*`; bộ nhập thư viện riêng dùng lại `spreadsheetReader` + quét tệp | FR-043 | Có |

Không có thay đổi breaking. Regression 001 + 002 chạy ở task nền trước khi mở lane.

## Project Structure

### Documentation (this feature)

```text
specs/003-educational-goal-library/
├── spec.md
├── plan.md              # file này
├── research.md          # R3-01 → R3-10
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── api-v1.md
│   └── library-query.md # contract chỉ đọc cho 004/005/007/010
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
apps/api/src/
├── db/migrations/0040_library_core.ts      # bảng, RLS, trigger tham chiếu chéo, bất biến phiên bản
├── db/migrations/0041_library_search.ts    # cột chuẩn hóa + index trgm, hàm tìm kiếm
├── db/migrations/0042_library_query.ts     # hàm SECURITY DEFINER cho LibraryQuery, sự kiện phiên bản
├── db/seed/library-sample.ts               # 15 mục mẫu Draft (cờ is_sample)
└── modules/library/
    ├── index.ts                             # interface công khai: LibraryQuery, đăng ký route/job
    ├── domain/                              # vòng đời, kiểm tra tự động, DAG, chỉ số, chuẩn hóa tìm kiếm
    ├── application/                         # biên soạn, kiểm định, công bố, sao chép, nhập/xuất, phản hồi
    ├── infra/                               # repo Kysely, exporter, importer
    └── http/                                # routes tổ chức + nền tảng
packages/contracts/src/v1/library/            # schema Zod → OpenAPI
apps/web/app/(app)/thu-vien/                  # tìm kiếm, mục tiêu, hoạt động, kỹ năng, biên soạn, kiểm định, lịch sử
apps/web/app/(platform)/thu-vien-he-thong/    # quản lý thư viện chung (vai trò nền tảng)
```

**Structure Decision**: một module `library`, phụ thuộc `authz`, `audit`, `platform` (tệp, xuất, thông báo) qua `index.ts`; đọc
danh mục 002 (`development_domains`, nhóm sở thích, nhóm nhu cầu hỗ trợ) qua interface `students` — không import nội bộ.

## Kế hoạch triển khai theo giai đoạn (đầu vào `/speckit-tasks`)

1. **Nền (một agent):** contract #1–#4, migration 0040–0042, registry, RLS/isolation test cho lớp `shared_catalog`, vòng đời +
   kiểm tra tự động + DAG ở domain, chỉ số; viết test trước.
2. **Song song:** lane A — biên soạn/kiểm định/công bố/phiên bản/danh mục (US3, US4, US7); lane B — tìm kiếm + trang giáo
   viên/chuyên gia (US1, US2); sau đó lane C — thư viện riêng, tài liệu, nhập/xuất (US5) và contract `LibraryQuery` (US6).
3. **Nạp 15 mục mẫu** (Draft) và thử quy trình với chuyên gia (người thật, không chặn).
4. **Ghép:** isolation + regression 001/002 + E2E + ảnh giao diện.

## Ghi chú triển khai (quyết định chi tiết do agent tự quyết — CLAUDE.md)

- Phiên bản là **hàng riêng** `(item_id, version)`; hàng Approved/Published/Deprecated bất biến (trigger); chuyển trạng thái chỉ
  qua hàm `library_transition(...)` kiểm tra vai trò, độc lập tác giả–kiểm định, kiểm tra tự động.
- "Một Published hiện hành mỗi mục": partial UNIQUE index `(item_id) WHERE status = 'published'`; công bố bản mới chuyển bản
  cũ sang `deprecated` (lý do `superseded`) trong cùng transaction.
- DAG: kiểm tra chu trình bằng CTE đệ quy khi gửi kiểm định và khi công bố (đồ thị nhỏ, < 1.000 cạnh/tổ chức).
- Chuẩn hóa tìm kiếm: hàm TypeScript dùng chung (bỏ dấu, `đ→d`, chữ thường, gộp khoảng trắng); cột `search_text` ghi khi lưu;
  index GIN `gin_trgm_ops`; xếp hạng: khớp mã > similarity tên > mô tả.
- Từ đồng nghĩa: danh mục `library_terms` (đã duyệt) mở rộng truy vấn ở service.
- Sự kiện phiên bản: bảng append-only `library_version_events`; 004 đọc qua `LibraryQuery.listVersionEventsSince`.
- Nội dung mẫu: seed `db:seed:library-sample`, chặn production, trạng thái Draft, cờ `is_sample`.

## Rủi ro và cách giảm thiểu

| Rủi ro | Giảm thiểu |
|---|---|
| Bảng hỗn hợp chung/riêng làm sai RLS | Isolation test riêng cho lớp `shared_catalog` (đọc/ghi chéo, mục chung chưa công bố, tham chiếu chéo); hàm DB cho contract AI |
| Thiếu chuyên gia kiểm định → thư viện rỗng khi pilot | Nạp 15 mục mẫu để thử quy trình sớm; đo thời gian kiểm định (SC-007) để chốt D-09 |
| Sao chép vô tình từ công cụ thương mại | Cam kết biên soạn độc lập, checklist bản quyền, cảnh báo đoạn văn dài từ nguồn hạn chế |
| Tìm kiếm tiếng Việt kém (phương ngữ, đồng nghĩa) | Danh mục từ đồng nghĩa do chuyên gia duyệt; đo SC-001 trong buổi thử |
| D-18 đổi tên/mức hỗ trợ | Mã + thứ tự cố định, tên hiển thị cấu hình được |

## Điều kiện trước `/speckit-implement`

1. Founder duyệt spec + plan 003 (gồm thay đổi contract #1–#5).
2. PR Feature 002 được duyệt.
3. `/speckit-tasks` + `/speckit-analyze` không còn Critical/High.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| Lớp bảng mới `shared_catalog` | Thư viện chung và riêng dùng chung cấu trúc, tìm kiếm, contract | Hai bộ bảng giống hệt nhau gấp đôi migration, test, truy vấn hợp nhất và dễ lệch nhau |
