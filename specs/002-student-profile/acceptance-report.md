# Báo cáo nghiệm thu — Feature 002 (Hồ sơ trẻ)

Tài liệu ghi kết quả chạy thật. Chỉ có dữ liệu giả lập; không gọi dịch vụ ngoài.

## Hồi quy 001

- **Task:** T039 (Phase 2, đợt 2c).
- **Ngày chạy:** 2026-12-05.
- **Nhánh / commit:** `agent/002-foundation-wiring` @ `f6a671a`. Riêng báo cáo này nằm ở commit kế tiếp.
- **Môi trường:** PostgreSQL 16 qua testcontainers; hàng đợi job trong bộ nhớ cho test API; E2E đầy đủ chạy `main.http.ts` và `main.worker.ts` thật.

### Kết quả từng bộ kiểm

| Bộ kiểm | Lệnh | Kết quả |
| --- | --- | --- |
| Kiểm kiểu | `pnpm typecheck` (api + web) | Đạt |
| Lint | `pnpm lint` | Đạt, 0 lỗi |
| Ranh giới module | `pnpm depcruise` | Không có vi phạm (177 module, 736 phụ thuộc) |
| Định dạng mã | `pnpm format:check` | Đạt |
| API unit | `vitest --project unit` | 153/153 test, 15 tệp |
| API integration | `vitest --project integration` | 211/211 test, 35 tệp |
| Cách ly tenant | `vitest --project isolation` | 80/80 test, 9 tệp |
| Bảo mật | `vitest --project security` | 65/65 test, 13 tệp |
| Web unit | `pnpm --filter @sea/web test:unit` | 43/43 test, 6 tệp |
| E2E giả lập | `pnpm --filter @sea/web test:e2e -- --trace off` | 142/142 test |
| E2E đầy đủ (US1, US2, US4 của 001) | `test:e2e:full -- --trace off` | 16/16 test |

### Kết luận

- Toàn bộ test của 001 vẫn đạt khi có các thay đổi contract chung của 002 (thay đổi #1–#4, khai báo `resource` cho route 002, 3 mã lỗi mới thêm vào cuối `ErrorCode`). Không phát hiện breaking change.
- Các job của 001 giữ hành vi đã nghiệm thu: `runJob` vẫn kiểm phong bì đã ký, tổ chức, người thực hiện và vai trò.
- Mỗi thay đổi contract chung có test hồi quy riêng:
  - `contracts-002.test.ts`: thứ tự `ErrorCode` của 001 giữ nguyên.
  - `route-matrix.test.ts`, `forged-context.test.ts`: route và ngữ cảnh.
  - `migrations-upgrade.test.ts`: nâng cấp từ 001 (bb6e44f) và từ checkpoint d9768e0 lên HEAD, kèm roundtrip.

### Còn mở (không chặn hồi quy 001)

- `apps/web` chưa có thông điệp tiếng Việt cho 3 mã lỗi mới `consent_required`, `real_data_locked`, `file_not_ready`; hiện hiển thị thông điệp chung. Việc này thuộc agent web.
- Ba khoảng trống ghi trong `plan.md` (đợt 2c), cần task hoặc quyết định:
  - dọn dẹp tệp export đã hết hạn;
  - chống zip bomb trong `imports.inspect`;
  - đường xóa dữ liệu cá nhân trong các bảng append-only (FR-064).

## Nghiệm thu 002 — Lane G (T157–T165, T182–T189)

- **Ngày chạy:** 2026-12-07.
- **Nhánh:** `agent/002-lane-g`, tách từ commit tích hợp `7ff73c9`.
- **Môi trường:** máy dev 4 vCPU, RAM 15 GB, Docker.
- **Dữ liệu:** chỉ dùng dữ liệu giả lập (seed `pnpm db:seed:synthetic`, tổ chức "Trung tâm Sao Mai (giả lập)", 7 chi nhánh, 141 trẻ). Riêng phần đo SC-012 bổ sung lên 1.400 trẻ.
- **Hệ thống thật dùng cho E2E 002:** cấu hình `apps/web/playwright.full-002.config.ts`. Gồm PostgreSQL 16 trong Docker, Mailpit, API và worker thật (`MALWARE_SCANNER=fake`), web chạy bản build production.

### T164 — Kiểm tra kho mã

| Kiểm tra | Lệnh | Kết quả thật |
|---|---|---|
| Roundtrip migration | `pnpm db:bootstrap && pnpm db:migrate:roundtrip`, trên PostgreSQL 16 tạm trong Docker | Đạt: `migrate roundtrip: ok`. Chạy up → down về 0 → up, đủ 26 migration, migration cuối là `0026_students_controlled_maintenance`. |
| Ranh giới module | `pnpm depcruise` | Không có vi phạm (258 module, 1.350 phụ thuộc). |
| Lỗ hổng phụ thuộc | `pnpm audit --prod` | 1 lỗ hổng mức **moderate**: `glob` ≤ 14.0.5 (GHSA-c6wh-w8c3-cv3g), đi qua đường `exceljs > archiver > archiver-utils > glob`. Không có lỗ hổng mức high hoặc critical, nên ngưỡng CI (`--audit-level high`) đạt. Mã ứng dụng không gọi `glob` với đường dẫn do người dùng nhập. Theo dõi cùng rủi ro `exceljs` đã ghi trong plan. |
| Quét secret | `gitleaks` v8.24.2 qua Docker, đúng lệnh trong CI: `docker run … zricethezav/gitleaks:v8.24.2 git /repo --redact` | Đạt: `no leaks found` (170 commit, khoảng 7,4 MB). Máy không cài sẵn binary gitleaks và không được phép tải binary. Chỉ chạy được qua image Docker của CI. |

### T163 — quickstart §2 (bộ test tự động)

| Bộ kiểm | Lệnh | Kết quả thật |
|---|---|---|
| Roundtrip | xem T164 | Đạt |
| API unit | `vitest run --project unit` | 229/229 test, 21 tệp |
| API integration | `vitest run --project integration` | 458/458 test, 78 tệp |
| Cách ly tenant | `vitest run --project isolation` | 104/104 test, 14 tệp |
| Bảo mật | `vitest run --project security` | 82/82 test, 14 tệp |
| Web unit | `pnpm --filter @sea/web test:unit` | 123/123 test, 15 tệp |
| E2E giả lập, bản build mock | `NEXT_PUBLIC_APP_ENV=test NEXT_PUBLIC_STUDENT_DATA_SOURCE=mock next build`, rồi `test:e2e` | 172 đạt, 2 bỏ qua, 0 lỗi (174 test, 360 px và 1280 px) |
| E2E giả lập, bản build thường | `NEXT_PUBLIC_APP_ENV=test next build`, rồi `test:e2e` | **144 đạt, 28 lỗi**, 2 bỏ qua. Cả 28 lỗi đều thuộc `stub-students*.spec.ts` và `stub-teacher-card.spec.ts`. Các spec này cần adapter giả lập, xem mục "Phát hiện". |
| TC-19, toàn hệ thống | `playwright.full-002.config.ts`, spec `full-002-student-flow` | 7/7 bước đạt ở 360 px. Desktop bỏ qua theo thiết kế. Có 2 bước phải đi vòng qua API, xem khoảng trống (b) và (c). |
| a11y (T160) | `a11y-students.spec.ts`, axe theo WCAG 2.0/2.1/2.2 A và AA | 0 vi phạm trên mọi màn hình 002, ở cả 6 vai trò, cả 360 px và 1280 px. Kết quả: 19 đạt, 7 bỏ qua (TC-19 chỉ chạy bản mobile). |
| Hiệu năng SC-012 (T159) | `tests/perf/student-list-load.spec.ts`, `SEED_1400=1` | Đạt. Mọi trung vị dưới 3 s, từ 1,9 đến 2,5 s. Chi tiết ở `validation/hieu-nang-sc012.md`. |
| Rò rỉ dữ liệu (T157, T158, T182) | `leak-scan`, `student-pii-surfaces`, `ui-copy-002` | 17/17, 7/7, 9/9 |

### T163 — quickstart §3 (kịch bản thủ công, dữ liệu giả lập)

Không có người thật thao tác. Mỗi kịch bản được chạy bằng E2E trên hệ thống thật, hoặc được phủ bằng test API. Cách kiểm chứng ghi trong cột "Bằng chứng".

| # | Kịch bản | Kết quả | Bằng chứng |
|---|---|---|---|
| 1 | Tạo trẻ trên 360 px; tạo lại tên khác dấu thì có cảnh báo trùng | Đạt | TC-19 bước 1 trên UI thật. Cảnh báo trùng có ở `duplicates.test.ts`, `scenario-002` (API) và stub e2e "quick create" (UI, adapter giả lập). Chưa chạy lại phần tạo trùng trên UI thật. |
| 2 | Xác minh V1 và ghi đồng ý M1+M2 trong một lượt | **Đạt một phần** | Luồng một lượt chạy được, cả API lẫn UI. Nhưng trẻ tạo từ UI không có thẩm quyền đồng ý, nên phải PATCH qua API. Xem khoảng trống (b). |
| 3 | Hành chính ghi đồng ý từ quan hệ chưa xác minh thì nhận `422` | Đạt (API) | `consent/record-consent.test.ts` |
| 4 | Phân công GV và CG; GV chỉ thấy trẻ được phân công, thẻ trẻ ≤ 2 chạm | Đạt | TC-19 bước 3 và 4; `teacher-visibility.test.ts` |
| 5 | CG thêm hồ sơ khám kèm PDF; CG tự xác minh thì bị từ chối | **Đạt một phần** | Từ chối tự xác minh: `scenario-002` và `external-assessment-integrity.test.ts`. Tệp đi qua `pending` rồi `clean`: `file-lifecycle-002`. Riêng việc **thêm** hồ sơ khám chưa có UI, chỉ làm qua API. Xem khoảng trống (c). |
| 6 | Chủ TT mở hồ sơ khám: không lý do, có lý do, hết hạn 30 phút | Đạt | TC-19 bước 5 trên UI thật; phần hết hạn ở `sensitive-access.test.ts` (đồng hồ test) |
| 7 | Chia sẻ khuyến nghị; GV thấy "Theo …"; đính chính thì bản chia sẻ bị thu hồi | Đạt | TC-19 bước 6 trên UI thật; phần đính chính và thu hồi ở `shared-recommendations.test.ts` |
| 8 | Rút M2 | Đạt (API) | `consent/withdrawal.test.ts`, `essential-safety.test.ts`. Chưa chạy trên UI thật. |
| 9 | Liên kết phụ huynh: chưa xác minh, xác minh, rồi thu hồi | Đạt (API) | `guardian-links.test.ts`, isolation `parent-access`. Màn hình "Con của tôi" đạt axe nhưng thiếu người phụ trách, xem khoảng trống (f). |
| 10 | Nhập 3 tệp 150 dòng, nhập lại, hoàn tác | Đạt (API) | `imports/batch-flow.test.ts`, `idempotency-undo.test.ts`. Đã chạy UI 5 bước trên adapter giả lập và chụp ảnh. Chưa đo ≤ 20 phút với người thật (SC-002, `validation/phieu-ghi.md`). |
| 11 | Nhập `.xlsm`, tệp có công thức, ZIP vượt giới hạn | Đạt (API) | Test imports trong integration và security |
| 12 | Chuyển CN1 sang CN3 | Đạt (API) | `transfers.test.ts`; stub e2e "transfer" |
| 13 | Xuất danh sách, bản bí danh hóa, trọn bộ không có S3 | Đạt (API) | `exports.test.ts`, `bundle-export.test.ts` |
| 14 | Chủ TT xem "Lịch sử truy cập" | Đạt, sau khi sửa | Lượt chạy a11y đầu tiên phát hiện màn hình hiện mã thô `student_level:S2`. Đã sửa nhãn (commit `772b421`) và kiểm lại. Thêm `access-log.test.ts`. |

### Phát hiện (chưa sửa; cần task hoặc quyết định)

- **(a)** Module `students` chưa đăng ký trong catalog module, và seed cũng chưa bật module này. Vì vậy mục "Học sinh" bị ẩn với mọi vai trò. E2E phải bật bằng SQL.
- **(b)** Wizard tạo hồ sơ luôn lưu `hasConsentAuthority: false`, và web chưa có chỗ nào đổi được giá trị này. Read model người giám hộ cũng không trả `version`. Kết quả là luồng tiếp nhận của TC-19 không làm trọn được chỉ bằng UI.
- **(c)** Chưa có UI thêm hồ sơ khám bên ngoài. Câu chữ giao diện đã có, nhưng web client chưa có lệnh tạo.
- **(d)** Chuyên gia mở tổng quan của trẻ chưa có M1 thì thấy lỗi chung "Đã có lỗi xảy ra", thay vì thông điệp về đồng ý.
- **(e)** Nội dung seed hiện mã danh mục thô, ví dụ "Cần hỗ trợ daily_living (GIẢ LẬP)".
- **(f)** Màn hình "Con của tôi" của phụ huynh chưa hiện người phụ trách (T118, Lane F).
- **(g)** Lô nhập trong fixture không có blob, nên route xem sheet trả 500 thay vì một lỗi có kiểm soát.
- **(h)** Các tab lọc ở sổ yêu cầu dữ liệu bị cắt ngang trên màn 360 px. Mức nhẹ.
- **(i)** Job E2E trong CI build web không đặt `NEXT_PUBLIC_APP_ENV=test NEXT_PUBLIC_STUDENT_DATA_SOURCE=mock`. Với bản build đó, 28 test stub của 002 sẽ lỗi. Cần sửa `.github/workflows/ci.yml`, hoặc cho các spec này tự build bản mock. Lane G không sửa CI vì đây là cấu hình chung.
- **(j)** Không có job CI nào chạy `playwright.full-002.config.ts` (a11y, TC-19, SC-012, ảnh chụp hệ thống thật). Hiện phải chạy tay.

### Kiểm tra cuối của Lane G (chạy thật, 2026-12-07, trên HEAD của `agent/002-lane-g`)

| Kiểm tra | Kết quả |
|---|---|
| `pnpm typecheck` (api + web) | Đạt |
| `pnpm lint` | Đạt, 0 lỗi |
| `pnpm depcruise` | Không có vi phạm (258 module, 1.350 phụ thuộc) |
| `pnpm format:check` | Đạt |
| API unit / integration / isolation / security | 229/229 · 458/458 · 104/104 · 82/82 |
| Web unit | 123/123 (15 tệp) |
