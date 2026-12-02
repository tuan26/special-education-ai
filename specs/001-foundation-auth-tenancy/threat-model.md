# Mô hình đe dọa — 001 Foundation (STRIDE rút gọn)

**Ngày:** 2026-12-02 · Yêu cầu: FR-035d · Người rà soát: NB-04 (chưa rà soát)
Cập nhật khi thêm feature mới hoặc khi thay đổi luồng dữ liệu.

## 1. Tài sản cần bảo vệ

| Mã | Tài sản | Mức nhạy cảm |
|---|---|---|
| A1 | Dữ liệu của từng tổ chức (nhân sự, cấu hình; từ 002 trở đi là hồ sơ trẻ) | Rất cao |
| A2 | Thông tin xác thực: mật khẩu, secret MFA, mã khôi phục, token phiên | Rất cao |
| A3 | Nhật ký kiểm toán | Cao |
| A4 | Bản sao lưu | Rất cao |
| A5 | Bí mật hệ thống (khóa mã hóa, mật khẩu DB) | Rất cao |
| A6 | Tệp xuất dữ liệu | Cao |

## 2. Tác nhân đe dọa

- **T1:** Người ngoài không có tài khoản.
- **T2:** Người dùng hợp lệ của tổ chức khác.
- **T3:** Người dùng hợp lệ cùng tổ chức nhưng vượt phạm vi (giáo viên, quản lý chi nhánh khác, phụ huynh chưa xác minh).
- **T4:** Quản trị viên tổ chức lạm quyền.
- **T5:** Quản trị viên SaaS hoặc người vận hành lạm quyền, hoặc tài khoản của họ bị chiếm.
- **T6:** Kẻ chiếm được thiết bị của người dùng.
- **T7:** Lỗi lập trình, hoặc AI agent sinh code sai.

## 3. Mối đe dọa và biện pháp

| Mã | STRIDE | Mối đe dọa | Tác nhân | Biện pháp (yêu cầu) | Test |
|---|---|---|---|---|---|
| TH-01 | Information disclosure | Đọc dữ liệu tổ chức khác qua API bằng ID đoán được hoặc giả mạo ngữ cảnh | T2 | FR-021, FR-022b, FR-023, FR-024 | TC-04, TC-44 |
| TH-02 | Information disclosure | Lỗi code thiếu điều kiện lọc tổ chức | T7 | FR-022, FR-022a (RLS FORCE, role không BYPASSRLS) | TC-05, TC-45 |
| TH-03 | Information disclosure / Tampering | Tác vụ nền xử lý dữ liệu sai tổ chức; payload job bị sửa | T5, T7 | FR-021a(4), FR-022b (ký HMAC, bắt buộc actor) | TC-30, TC-42, TC-43, TC-58 |
| TH-04 | Elevation of privilege | Quản lý chi nhánh tự nâng quyền hoặc gán quyền ngoài phạm vi | T3, T4 | FR-010, FR-010a | TC-06, TC-18 |
| TH-05 | Elevation of privilege | Phụ huynh xem trẻ không phải con mình | T3 | FR-008a (+ xác minh giám hộ ở 002) | TC-46 |
| TH-06 | Spoofing | Dò mật khẩu, mã MFA, mã kích hoạt, mã khôi phục | T1 | FR-012, FR-018 | TC-50 |
| TH-07 | Spoofing | Chiếm tài khoản qua quy trình "hỗ trợ khôi phục" (lừa quản trị viên, deepfake) | T1, T4 | C2 chỉ cho tài khoản thường một tổ chức, gặp trực tiếp, biên bản, thông báo (FR-013b); tài khoản đặc quyền/nhiều tổ chức không có luồng khôi phục danh tính cũ (FR-013c) | TC-33, TC-48 |
| TH-08 | Spoofing | Đánh cắp token (XSS, thiết bị, mạng) | T6 | FR-017: access token 15 phút, refresh token dùng một lần + phát hiện reuse, cookie HttpOnly/Secure/SameSite, không lưu token ở nơi JS đọc được; thu hồi từ xa | TC-51 |
| TH-09 | Tampering | Giả mạo request từ trang khác (CSRF) | T1 | SR-3; R-05 | TC-57 |
| TH-10 | Repudiation / Tampering | Sửa hoặc xóa nhật ký để che dấu vết | T4, T5 | FR-028, FR-028a | TC-36, TC-54 |
| TH-11 | Information disclosure | QT SaaS đọc dữ liệu trẻ (trực tiếp, hoặc gián tiếp bằng cách chiếm tài khoản Chủ TT) | T5 | FR-025, FR-025a (ngữ cảnh nền tảng); QT SaaS không có chức năng đặt lại thông tin xác thực (FR-013c(c)); role `app_platform` | TC-20, TC-33, TC-59 |
| TH-12 | Information disclosure | Liên kết tải tệp bị chia sẻ; tệp xuất bị lộ | T2, T3 | FR-031 (5 phút, kiểm tra quyền, 24 giờ, chỉ người yêu cầu) | TC-23, TC-52 |
| TH-13 | Tampering / Elevation | Tải lên tệp độc hại | T3 | FR-031a | TC-53 |
| TH-14 | Information disclosure | Bí mật hoặc dữ liệu nhạy cảm trong log, URL, báo lỗi | T7 | FR-029, FR-032, FR-032a | TC-12, TC-39 |
| TH-15 | Information disclosure | Lộ bí mật hệ thống (repo, máy chủ) | T5, T7 | FR-035b; gitleaks | TC-56 |
| TH-16 | Information disclosure | Lộ bản sao lưu | T5 | FR-033 (mã hóa, quyền khôi phục hạn chế) | TC-55 |
| TH-17 | Denial of service | Cố ý khóa tài khoản quản trị | T1 | FR-018 (khóa theo cặp, mở khóa qua email) | TC-50 |
| TH-18 | Denial of service | Mất dữ liệu do sự cố | — | FR-033 (RPO 15 phút, RTO 4 giờ) | TC-13, TC-55 |
| TH-19 | Elevation of privilege | Lỗ hổng thư viện phụ thuộc | T1 | FR-035c | TC-56 |
| TH-20 | Mọi loại | Phản ứng chậm khi có sự cố | — | FR-035a | TC-55 (tabletop) |
| TH-21 | Elevation of privilege | Người có quyền hạ tầng (hiện là founder) sửa trực tiếp dữ liệu xác thực hoặc dữ liệu trong DB | T5 | Truy cập DB production qua break-glass có log; neo chuỗi hash audit ra ngoài DB (FR-028a); C3 chỉ kích hoạt khi có ≥ 2 người vận hành tách biệt (FR-013c(d)) | TC-54 (phát hiện sửa audit) |

## 4. Rủi ro còn lại (chấp nhận hoặc chuyển feature sau)

- Thiết bị cá nhân bị mất khi đang "ghi nhớ thiết bị": giảm thiểu bằng thu hồi từ xa và trần 30 ngày; không loại bỏ hoàn toàn được.
- Quy trình xác minh danh tính trực tiếp (C2) phụ thuộc con người: cần đào tạo và mẫu biên bản (NB-03).
- **Rủi ro người có quyền hạ tầng (TH-21):** chỉ giảm thiểu được, không loại bỏ được, khi một người vừa là QT SaaS vừa có quyền hạ tầng. Chấp nhận trong pilot; xem lại khi có thêm người vận hành.
- Kênh AI, RAG/vector, thông báo đa kênh: chưa có trong 001; phải bổ sung mối đe dọa khi plan 006, 009, 010.

## 5. Tình trạng sau triển khai 001 (cập nhật 2026-12-02, T111)

| Mã | Đã triển khai | Bằng chứng test (chạy thật) | Giới hạn còn lại |
|---|---|---|---|
| TH-01, TH-02 | RLS ENABLE + FORCE mọi bảng tenant/user; role không BYPASSRLS; ngữ cảnh chỉ từ phiên; 404 cho ngoài phạm vi | `isolation/catalog`, `rls-fail-closed`, `route-matrix` (sinh tự động từ route đã đăng ký), `forged-context` | Chỉ phủ các kênh của 001 (kênh 1, 2, 3, 4, 8, 10); kênh còn lại thuộc feature sau |
| TH-03 | Job ký HMAC, bắt buộc actor, kiểm tra lại tổ chức/actor khi chạy; job xuất dữ liệu kiểm tra lại vai trò | `jobs-tenant`, `export` (thu hồi vai trò → thất bại an toàn), `channels` | Hàng đợi chung `pgboss`; app_user/app_job đọc được bảng hàng đợi (payload không chứa bí mật, đã quét) |
| TH-04 | FR-010/010a dạng hàm thuần + kiểm tra trong giao dịch SERIALIZABLE; trigger DB giữ ≥ 1 Chủ TT | `role-policy` (unit), `role-assignment`, `route-matrix` | — |
| TH-05 | `SubjectAccessProvider` mặc định từ chối; vai trò phụ huynh không có quyền đối tượng | `subject-access` (unit) | Xác minh giám hộ thuộc 002 |
| TH-06, TH-17 | Khóa theo cặp, theo nguồn, chống rải mật khẩu, khóa toàn tài khoản khi ≥ 3 nguồn kèm mở khóa qua email; mã kích hoạt/khôi phục không bị phá bởi người khác | `throttle`, `account-lifecycle`, `mfa`, `branches-staff`, `recovery` | Danh sách mật khẩu phổ biến là danh sách ngắn chọn lọc (không gọi API kiểm tra mật khẩu lộ) |
| TH-07 | C2 chỉ cho tài khoản một tổ chức, không vai trò bắt buộc MFA, gặp trực tiếp, không lưu số giấy tờ, mã 24 giờ; thay thế tài khoản không chuyển quyền; không có C3 | `recovery` | Phụ thuộc quy trình con người (runbook `infra/runbooks/account-recovery.md`); mẫu biên bản chờ NB-03 |
| TH-08 | Access 15 phút, refresh xoay vòng + phát hiện reuse, cookie HttpOnly/Secure/SameSite, refresh giới hạn đường dẫn | `auth-flow`, E2E toàn hệ thống `full-us4-session` (JS chỉ thấy cookie CSRF; storage trống) | Cookie thiết bị không phải yếu tố xác thực |
| TH-09 | Double-submit CSRF + kiểm tra Origin chính xác | `security/csrf` | — |
| TH-10, TH-21 | Ghi nhật ký qua hàm definer có chuỗi hash; trigger chặn sửa/xóa; job kiểm tra hằng ngày + anchor + cảnh báo | `audit-core`, `audit-integrity` (sửa trực tiếp bằng quyền vận hành → phát hiện), `action-catalog` | **Không tuyệt đối:** người có quyền chủ sở hữu DB/hạ tầng có thể sửa bản ghi và tính lại hash; anchor đang nằm trong cùng DB. Cần neo anchor ra ngoài và tách quyền hạ tầng cho ≥ 2 người trước G3 |
| TH-11 | Role `app_platform` không đọc được bảng tenant; `/platform/*` chỉ trong ngữ cảnh nền tảng 1 giờ/8 giờ; không có chức năng đặt lại thông tin xác thực | `platform-admin`, `platform-context` | — |
| TH-12, TH-13 | Liên kết tải ký 5 phút, chỉ người yêu cầu, tệp 24 giờ; tải lên kiểm tra theo nội dung + mã hóa lại ảnh | `export`, `org-settings`, `channels` | Kho tệp hiện là ổ đĩa cục bộ; adapter S3 thêm khi chốt hạ tầng |
| TH-14 | Logger danh sách trắng + redact; audit redaction danh sách trắng | `leak-scan` (quét audit, lỗi vận hành, thông báo, hàng đợi, log, phản hồi lỗi sau một kịch bản đầy đủ) | — |
| TH-15, TH-19 | gitleaks, `pnpm audit`, quét image Trivy trong CI | gitleaks/audit chạy local đạt | Quét image chỉ chạy trên CI (local bị giới hạn tải image) |
| TH-16, TH-18 | Cấu hình pgBackRest mã hóa + WAL 60 giây; diễn tập khôi phục | `infra/scripts/restore-drill.sh` đạt (RTO 2 giây, dữ liệu nhỏ, công cụ gốc PostgreSQL) | Diễn tập bằng pgBackRest + kho mã hóa ở nơi khác phải chạy trên staging trước G3 |
| TH-20 | Runbook sự cố, CLI thu hồi phiên có audit, job cảnh báo lỗi | `error-alert` | Diễn tập tabletop (T109) cần người tham gia — chưa thực hiện |
