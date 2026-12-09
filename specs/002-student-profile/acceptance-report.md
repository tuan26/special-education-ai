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

## Lane H — sửa các phát hiện của Lane G (2026-12-07)

- **Nhánh:** `agent/002-lane-h`, tách từ commit tích hợp `83f6104`. Không thêm migration.
- **Dữ liệu:** chỉ dữ liệu giả lập (GIẢ LẬP).

### Xử lý từng phát hiện

| # | Kết quả | Cách sửa | Commit |
|---|---|---|---|
| (a) | Đã sửa | Spec 002 ghi "Hồ sơ trẻ thuộc module lõi `core` (luôn bật); 002 không thêm khóa module mới". Vì vậy không thêm khóa `students` vào catalog. Mục "Học sinh" và "Yêu cầu dữ liệu" chuyển sang `module: null` (core), vẫn chặn theo quyền (`student.read_minimal`, `dsr.*`). Bỏ câu SQL bật module trong `global-setup-002.ts`; TC-19 bước 4 mở "Học sinh" từ menu thật. | `0afcc4a` |
| (b) | Đã sửa | Bước 2 của wizard có ô "Người này có quyền đồng ý thay trẻ" và "Trung tâm được liên hệ với người này" (contract `GuardianInput` thêm 2 trường tùy chọn, mặc định giữ như cũ). Read model người giám hộ trả `version` (thêm vào contract). Thẻ người giám hộ có nút "Sửa quan hệ": loại quan hệ, quyền đồng ý, liên hệ, liên hệ chính; gửi `PATCH /guardian-relationships/:id` kèm `version`; cảnh báo khi đổi sẽ làm mất trạng thái đã xác minh. Luồng tiếp nhận (T082) làm trọn qua giao diện. | `4513b76` |
| (c) | Đã sửa | Tab "Hồ sơ khám" có form "Thêm hồ sơ khám" 2 bước (≤ 7 trường mỗi bước): loại hồ sơ, chuyên ngành, cơ sở, loại cơ sở, ngày khám, nguồn tài liệu; rồi kết quả chép nguyên văn, khuyến nghị gốc, tài liệu đính kèm (chỉ chọn được tệp "Hồ sơ khám" đã quét sạch; có tải lên ngay trong form). Hồ sơ tạo ra luôn "Chờ xác minh"; người thêm không thấy nút xác minh; server vẫn kiểm M2, S3M, người xác minh thứ hai. T097 làm trọn qua giao diện. | `9dc150c` |
| (d) | Đã sửa | `StudentErrorState` dùng cho mọi màn hình hồ sơ trẻ: 409 `consent_required` hiện tiêu đề "Cần đồng ý của gia đình" kèm thông điệp đồng ý, không có "Đã có lỗi xảy ra", không có nút thử lại (`real_data_locked` tương tự). Chuyên gia mở tổng quan trẻ chưa có M1: vẫn thấy lưu ý an toàn, phần tổng quan chuyên gia hiện thông điệp đồng ý. | `14ee382` |
| (e) | Đã sửa | Seed ghi nội dung tiếng Việt ("Cần hỗ trợ kỹ năng tự phục vụ (GIẢ LẬP)"). Test seed kiểm không còn mã dạng `a_b` trong nội dung. Lịch sử ở tổng quan chuyên gia hiện nhãn loại hồ sơ ("Đánh giá phát triển") thay vì mã. Seed là idempotent (`on conflict do nothing`), nên CSDL dev đã seed trước đó cần seed lại để thấy nội dung mới. | `a05c813` |
| (g) | Đã sửa | Xem sheet, chọn sheet, gợi ý ánh xạ, xác nhận ánh xạ: lô không còn tệp gốc (không có `source_file_id` hoặc mất blob) trả 409 `invalid_transition` "Không còn tệp gốc của lô nhập này…"; tệp không đọc được trả 400. Không còn 500. Fixture test gắn tệp gốc cho lô nhập. Test mới `imports/missing-source.test.ts`. | `63a46af` |
| (h) | Đã sửa | Các nút lọc sổ yêu cầu dữ liệu xuống dòng thay vì bị cắt; spec a11y kiểm mọi nút nằm trong màn 360 px. | `270a871` |
| (i) | Đã sửa | Job `e2e` trong `.github/workflows/ci.yml` build web với `NEXT_PUBLIC_APP_ENV=test` và `NEXT_PUBLIC_STUDENT_DATA_SOURCE=mock`. Không thêm job hay service. | `7a772a6` |
| (f) | Không thuộc Lane H | Đã xử lý ở Lane F (T118). | — |
| (j) | Còn mở | Vẫn không có job CI chạy `playwright.full-002.config.ts`. Thêm job làm tăng chi phí CI, cần founder duyệt. | — |

### Kết quả chạy thật (HEAD `agent/002-lane-h`)

| Kiểm tra | Lệnh | Kết quả |
|---|---|---|
| Kiểm kiểu | `pnpm typecheck` | Đạt |
| Lint | `pnpm lint` | Đạt, 0 lỗi |
| Ranh giới module | `pnpm depcruise` | Không có vi phạm (262 module, 1.361 phụ thuộc) |
| Định dạng | `pnpm format:check` | Đạt (sau khi xóa tệp trạng thái `tests/full/.auth-002-*.json`, `.state.json` do lượt chạy full-002 sinh ra; các tệp này đã nằm trong `.gitignore` nhưng prettier vẫn quét) |
| API unit | `vitest run --project unit` | 229/229 test, 21 tệp |
| API integration | `vitest run --project integration` | 476/476 test, 84 tệp |
| Cách ly tenant | `vitest run --project isolation` | 112/112 test, 16 tệp |
| Bảo mật | `vitest run --project security` | 82/82 test, 14 tệp |
| Web unit | `pnpm --filter @sea/web test:unit` | 144/144 test, 19 tệp |
| E2E giả lập, giống CI | `NEXT_PUBLIC_APP_ENV=test NEXT_PUBLIC_STUDENT_DATA_SOURCE=mock next build`, rồi `test:e2e -- --trace off` | 174 đạt, 2 bỏ qua, 0 lỗi |
| TC-19 (T161), toàn hệ thống | `NEXT_PUBLIC_APP_ENV=test next build`, rồi `playwright.full-002.config.ts`, spec `full-002-student-flow` | **7/7 bước đạt ở 360 px, tất cả qua giao diện**, không gọi API trực tiếp, không SQL (ngoài đọc tên nhân sự để chọn trong danh sách). Desktop bỏ qua theo thiết kế. |
| a11y (T160) | `a11y-students.spec.ts`, axe WCAG 2.0/2.1/2.2 A và AA | 0 vi phạm; 19 đạt, 7 bỏ qua (TC-19 chỉ chạy bản mobile). Có thêm form "Thêm hồ sơ khám", hộp thoại "Sửa quan hệ" và kiểm bộ lọc 360 px. |

### Kịch bản quickstart §3 cập nhật

- **#2** (xác minh V1 + đồng ý M1+M2 một lượt): **Đạt** trên UI thật (TC-19 bước 1–2), không còn đi vòng qua API.
- **#5** (CG thêm hồ sơ khám kèm PDF; CG không tự xác minh): **Đạt** trên UI thật (TC-19 bước 5): tải PDF, chờ quét sạch, đính kèm, lưu; người thêm không có nút xác minh; chủ TT xác minh sau khi mở có lý do.

### Còn mở sau Lane H

- (j) chưa có job CI cho full-002 (cần founder duyệt chi phí).
- Trẻ tạo mà bỏ qua bước người giám hộ: web chưa có form "Thêm người giám hộ" (API `POST /students/:id/guardians` đã có). Không nằm trong danh sách (a)–(i).

## Lỗ hổng phụ thuộc — đợt 2026-12-08 (T202)

`pnpm audit --prod` ngày 2026-12-08 báo 2 mục; một mục **high mới công bố** (sẽ làm job CI `static` thất bại) đã được vá.

| Mục | Gói / phiên bản | Đường phụ thuộc | Điều kiện khai thác | Bản vá | Xử lý |
|---|---|---|---|---|---|
| GHSA-2756-j7rr-9464 / CVE-2026-59972 (**high**) — Zip Slip, ghi tệp tùy ý qua kiểm tra tiền tố đường dẫn | `unzipper` 0.10.14 | `apps/api > exceljs 4.4.0 > unzipper` | Chỉ khi giải nén ra đĩa bằng `unzipper.Extract`. Ứng dụng đọc XLSX bằng `ExcelJS.stream.xlsx.WorkbookReader` (dùng `unzipper.Parse` trong bộ nhớ, không ghi đĩa), nên thực tế không khai thác được; vẫn vá để không phụ thuộc vào điều đó | ≥ 0.12.4 | **Đã vá**: override `"exceljs>unzipper": "0.12.4"` trong `pnpm-workspace.yaml`. Đã chạy lại: API unit 229/229, integration nhập Excel 30/30 (7 tệp). |
| GHSA-c6wh-w8c3-cv3g / CVE-2026-144291 (moderate) — mẫu `ignore` tuyệt đối bị bỏ qua khi `root`/`cwd` chứa dấu ngoặc nhọn | `glob` 7.2.3 | `apps/api > exceljs 4.4.0 > archiver 5 > archiver-utils > glob` | Cần gọi `glob` với `ignore` tuyệt đối và `cwd` chứa `{}`. `archiver` chỉ dùng `glob` trong phương thức `archive.glob()`; exceljs chỉ dùng `archiver` để **ghi** XLSX (`append`), không gọi `glob()`; ứng dụng không truyền đường dẫn của người dùng | `glob` ≥ 14.0.6 | **Chưa vá**: bản vá là major 14 (API promise), không tương thích `archiver-utils` (API callback của glob 7) — ép phiên bản có thể làm hỏng xuất XLSX. Giảm thiểu: không gọi `archive.glob()`; ngưỡng CI `--audit-level high` vẫn đạt; theo dõi exceljs bản mới (thay `archiver` 5) hoặc thay thư viện ghi XLSX trước G3. |

Sau khi vá: `pnpm audit --prod` → 1 moderate, 0 high, 0 critical.

Kiểm tra lại 2026-12-09 sau khi ghép Lane I/J/K: `pnpm audit` (gồm cả phụ thuộc dev) → 1 moderate (`glob` GHSA-c6wh-w8c3-cv3g, cùng đường `exceljs > archiver > archiver-utils > glob`), 0 high, 0 critical. Không có lỗ hổng mới.

## Nghiệm thu đợt 2026-12-08 (T203)

Chạy thật ngày 2026-12-09 trên commit `2cafe41` của nhánh tích hợp `claude/clever-cray-ox09a3`. Chỉ dùng dữ liệu giả lập.

| Hạng mục | Kết quả |
|---|---|
| Static (typecheck, lint, depcruise, format) | Đạt |
| API unit | 241/241 |
| API integration | 520/520, exit 0. Trước khi sửa pool: 520/520 nhưng exit 1 vì lỗi 57P01 không xử lý |
| Tenant isolation | 115/115 |
| Security | 92/92 |
| Web unit | 173/173 |
| Build web (`NEXT_PUBLIC_APP_ENV=test`) | Đạt |
| E2E toàn hệ thống `full-002` (frontend, API, worker, PostgreSQL, ClamAV thật) | 23 đạt, 7 bỏ qua theo thiết kế: luồng đầy đủ chỉ chạy trên mobile-360 |
| Nâng cấp migration `83f6104` → HEAD (29 → 35) trên dữ liệu giả lập | Đạt: giữ nguyên 141 trẻ, 12/12 chi nhánh được cấp mã |
| `pnpm audit` | 1 moderate (`glob`, xem T202), 0 high, 0 critical |

### `/speckit-analyze` (chỉ đọc)

- 119 FR và 16 SC. Mọi SC đều có task.
- 8 FR không được nhắc tên trong tasks.md: FR-027a, FR-035, FR-036, FR-039a, FR-040a, FR-048, FR-052, FR-079. Đã kiểm tra trong code và test, cả 8 đều đã có:
  - FR-035, FR-036: `external-assessment-integrity.test.ts`
  - FR-048: `timeline.test.ts`
  - FR-052: liên kết ≤ 5 phút, `student-files.test.ts`
  - FR-079: `transfers.test.ts`
  - FR-027a: `guardian-links.test.ts`
  - FR-039a, FR-040a: loại mục `motivator` / `applied_approach` trong `profile-items`

  Đây là thiếu sót truy vết, mức LOW.
- `plan.md` còn ghi "TODO chuyển sang `getStudentLevels`", nhưng `timeline.ts` đã dùng `getStudentLevels` rồi. Ghi chú này đã cũ, mức LOW, đã sửa.
- Không có Critical, High hay Medium mới.

### Còn mở

- **HUMAN:** T085, T167–T169, T171–T173.
- **T170:** làm sau T168 và T169.
- **T190, T203:** CI của PR tuan26/special-education-ai#2 trên commit `369acc7` xanh 8/8 job (gồm `Full-stack E2E Feature 002 (TC-19 + axe)`, migration roundtrip, quét image, test API, E2E 001) ngày 2026-12-09 → đã đánh dấu.
