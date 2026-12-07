# Mô hình đe dọa — 002 Hồ sơ trẻ (STRIDE rút gọn, bổ sung cho 001)

**Ngày:** 2026-12-07 · Task: T162 (DoD 7) · Người rà soát: NB-04 (chưa rà soát)

Tài liệu này **bổ sung** cho [`specs/001-foundation-auth-tenancy/threat-model.md`](../001-foundation-auth-tenancy/threat-model.md).
Các mối đe dọa TH-01 → TH-21 của 001 vẫn giữ nguyên. Ở đây chỉ ghi bề mặt mới của 002 và cách 002 thay đổi rủi ro cũ.
Tác nhân dùng lại T1 → T7 của 001.

## 1. Tài sản mới

| Mã | Tài sản | Mức nhạy cảm |
|---|---|---|
| A7 | Hồ sơ trẻ, định danh (S0–S1): họ tên, ngày sinh, mã học sinh, chi nhánh | Rất cao |
| A8 | Hồ sơ phát triển và yếu tố gia đình (S2, S2F): điểm mạnh, nhu cầu, lưu ý an toàn | Rất cao |
| A9 | Hồ sơ khám bên ngoài, kết quả nguyên văn, tệp y tế (S3, S3M) | Đặc biệt nhạy cảm |
| A10 | Người giám hộ: họ tên, SĐT, quan hệ, trạng thái xác minh, đồng ý M1–M5 | Rất cao |
| A11 | Lô nhập Excel: tệp gốc, các dòng, báo cáo lỗi | Cao |
| A12 | Gói xuất: danh sách, bản bí danh hóa, trọn bộ một trẻ | Rất cao |
| A13 | Lịch sử truy cập và dòng thời gian của trẻ | Cao |

## 2. Mối đe dọa và biện pháp

| Mã | STRIDE | Mối đe dọa | Tác nhân | Biện pháp (yêu cầu / cơ chế) | Test |
|---|---|---|---|---|---|
| TH-22 | Information disclosure | Giáo viên hoặc chuyên gia đọc trẻ không được phân công, hoặc đọc mức cao hơn vai trò cho phép (S2F, S3) | T3, T7 | Ma trận mức `app_student_levels` trong DB dùng cho RLS, cùng ma trận ở service; parity TS↔SQL; mất quyền ngay khi kết thúc phân công | TC-01, TC-02, TC-05, TC-29; `student-levels-parity`, `student-access-loss`, `route-matrix` (isolation) |
| TH-23 | Information disclosure | Đọc S3 bằng truy vấn trực tiếp, bỏ qua service | T7 | RLS S3 chỉ trả dòng khi có phiên mở có lý do còn hạn; không vai trò ứng dụng nào đọc thẳng được | TC-21; `s3-direct-query`, `sensitive-access-no-grant` |
| TH-24 | Elevation / Repudiation | Chủ TT hoặc quản lý lạm quyền mở hồ sơ khám | T4 | Không lý do chỉ thấy siêu dữ liệu. Mở nội dung cần mã lý do, phiên 30 phút, audit `student.sensitive_access`. Lịch sử truy cập hiển thị cho Chủ TT, không chứa nội dung | TC-14, TC-21; e2e `full-002-student-flow` bước 5 |
| TH-25 | Tampering | Chuyên gia tự xác minh hồ sơ khám của mình; sửa hồ sơ đã xác minh | T3, T4 | Trigger `ea_verifier_guard` (người thứ hai), `ea_contents_immutable`; chỉ sửa qua đính chính; khuyến nghị đã chia sẻ tự thu hồi khi đính chính | TC-04, TC-08, TC-33; `scenario-002` (tự xác minh bị từ chối) |
| TH-26 | Tampering / Elevation | Tệp y tế hoặc tài liệu độc hại, giả đuôi, quá lớn, ảnh có GPS | T3 | Tệp vào trạng thái cách ly; ClamAV (`clamd`, `MALWARE_SCANNER=fake` chỉ dev/test); kiểm tra magic bytes; loại bỏ EXIF; không phục vụ tệp `pending`/`failed`/`infected` | TC-12, TC-32; `student-files`, `file-lifecycle-002` (security) |
| TH-27 | Information disclosure | Liên kết tải tệp y tế hoặc gói xuất bị chuyển tiếp | T2, T3 | Liên kết ký, hạn 5 phút (`DOWNLOAD_LINK_TTL_MS`); kiểm tra lại quyền khi tải; tệp S3 cần phiên mở có lý do | TC-12, TC-13; `email-file-access` |
| TH-28 | Denial of service / Tampering | Nhập Excel: `.xlsm`, macro, ZIP bomb, công thức, liên kết ngoài | T3 | Tiền kiểm ZIP trước khi thư viện đọc (≤ 2.000 mục, ≤ 50 MB sau giải nén, tỉ lệ nén ≤ 100, đếm byte thực tế); từ chối macro và `.xlsb`; chỉ đọc giá trị, không thực thi công thức; CSV báo cáo trung hòa `= + - @` | TC-24; test imports (integration, security) |
| TH-29 | Information disclosure | Nhập S2 cho trẻ chưa có M1; giá trị bị từ chối vẫn lưu hoặc vào log | T7 | Dòng S2 bị từ chối chỉ ghi mã, không lưu giá trị (FQ-3); kiểm tra lại M1 ngay trước khi áp dụng | TC-31; `leak-scan` (giá trị S2 bị từ chối không xuất hiện ở `import_rows`, log, hàng đợi) |
| TH-30 | Spoofing / Elevation | Phụ huynh tự liên kết với trẻ không phải con mình (trùng SĐT, chưa xác minh) | T1, T3 | Liên kết phụ huynh `pending` cho đến khi người thứ hai xác minh; chưa xác minh không thấy trẻ; thu hồi có hiệu lực ngay | TC-03, TC-23; `parent-access` (isolation) |
| TH-31 | Spoofing | Ghi đồng ý từ quan hệ chưa xác minh hoặc không có thẩm quyền | T3, T7 | `422 relationship_not_verified`; V2 và ghi hàng loạt bị khóa (chờ NB-03); `consent_immutable` | TC-28 |
| TH-32 | Information disclosure | Gói xuất chứa quá phạm vi, định danh trong bản bí danh hóa, hoặc S3 trong gói trọn bộ | T3, T4 | Phạm vi theo chi nhánh của người xuất; bí danh hóa bỏ định danh và văn bản tự do; gói trọn bộ không có S3 khi không mở có lý do; dọn export hết hạn hằng ngày | TC-13 |
| TH-33 | Tampering / Elevation | Hàm bảo trì `SECURITY DEFINER` (D-35: gộp, xóa hồ sơ tạo nhầm, hoàn tác nhập, xử lý sau rút đồng ý) bị dùng làm đường ghi chung | T7, T4 | Cửa sổ bảo trì chỉ mở trong transaction của hàm (bảng `maintenance_windows` không vai trò nào đọc/ghi; đặt GUC không giả mạo được); mỗi hàm phạm vi một trẻ, một tổ chức, xác thực lại người gọi, audit chỉ ghi mã | `maintenance-definer`, `withdrawal-followup-definer` (isolation) |
| TH-34 | Information disclosure | Dữ liệu trẻ lọt vào log, audit, thông báo, email, hàng đợi job, URL, báo lỗi | T7 | Logger chỉ ghi route template; audit và thông báo dùng mã, mẫu cố định, không tham số; `summary_params` không chứa định danh; tham số query không nhận PII | TC-17; `leak-scan` (17 test), `student-pii-surfaces` (7 test) |
| TH-35 | Information disclosure | Job tiếp tục ghi sau khi rút đồng ý | T7 | `ConsentCheckpoint` ở đầu job, trước mỗi khối, trước bước ghi cuối | TC-30 |
| TH-36 | Information disclosure | Dữ liệu thật đi vào môi trường không phải production | T7 | Khóa "dữ liệu thật" ở DB (`real_data_locked`); seed chỉ chạy khi `APP_ENV` khác production; mọi trẻ seed có `is_synthetic = true` | TC-20 |
| TH-37 | Information disclosure | Nháp offline trên thiết bị dùng chung | T6 | Nháp chỉ chứa trường tối thiểu, xóa khi đăng xuất hoặc mất quyền, hết hạn 7 ngày (Lane F) | TC-18 |

## 3. Kết quả kiểm chứng Lane G (2026-12-07, chạy thật)

- `leak-scan` có thêm khối "Feature 002 child data": 17/17 đạt. Một kịch bản đầy đủ (`apps/api/tests/security/scenario-002.ts`) đi qua tạo trẻ, giám hộ, đồng ý, phân công, hồ sơ khám, tải tệp, mở có lý do, nhập. Sau đó quét log, audit, `ops_error_events`, thông báo, email, hàng đợi job, `import_rows` và phản hồi lỗi. Có kiểm chứng dương tính để bảo đảm bộ quét không "đạt" vì không tìm gì.
- `student-pii-surfaces`: 7/7 đạt. Không schema query nào có khóa PII. Mọi route GET 002 nhận dữ liệu trẻ ở query mà không lỗi 5xx, không lặp lại, không ghi log. Mẫu thông báo không có placeholder.
- Phát hiện và đã sửa: lịch sử truy cập hiển thị mã nội bộ `student_level:S2`, một lỗi lộ mã (FR-081a). Nay đã có nhãn tiếng Việt cho lý do và mục.

## 4. Rủi ro còn lại và khoảng trống phát hiện

- **Quy trình xác minh giám hộ và đồng ý chưa có xác nhận pháp lý (NB-03).** Chấp nhận vì chỉ dùng dữ liệu giả lập; khóa dữ liệu thật trước G3.
- **Ma trận mức chưa được NB-04 rà soát.** Parity test bảo vệ khỏi lệch giữa TS và SQL, nhưng không bảo vệ khỏi một ma trận sai từ đầu.
- **ClamAV tốn RAM** (xem `validation/clamav-benchmark.md`). Nếu `clamd` hỏng, tệp nằm lại ở `pending` (fail-closed). Cần cảnh báo vận hành.
- **Hoàn tác nhập chỉ có hạn 48 giờ kiểm ở API.** Phần kiểm trong DB phụ thuộc vai trò đã ký của job.
- **Khoảng trống phát hiện khi kiểm chứng.** Không có lỗ bảo mật, nhưng có ảnh hưởng tới vận hành an toàn:
  - Wizard tạo hồ sơ luôn đặt `hasConsentAuthority: false` và giao diện không đổi được. Read model người giám hộ cũng không có `version`. Người dùng sẽ có xu hướng xin hỗ trợ sửa DB hoặc API, nên cần UI chính thức.
  - Module `students` chưa đăng ký trong catalog và seed chưa bật. Hiện phải bật bằng SQL, và việc này không để lại audit.
  - Chưa có UI thêm hồ sơ khám bên ngoài, nên thao tác này chỉ làm được qua API.
  - Lô nhập fixture không có blob, nên route xem sheet trả 500. Không lộ dữ liệu, nhưng cần trả lỗi có kiểm soát.
- Các bề mặt AI (M5), thông báo đa kênh và RAG vẫn chưa có. Cần bổ sung mối đe dọa khi plan 006, 009, 010.
