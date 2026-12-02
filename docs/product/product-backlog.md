# Product Backlog — Special Education AI SaaS

**Phiên bản:** 0.2 — cấu trúc Release/Feature đã duyệt (D-01, D-03); feature 014 còn Pending (D-02)
**Ngày:** 2026-12-01
**Nguồn:** `docs/product/master-requirements-v2.0.md` (Master Requirements v2.0)
**Liên quan:** `mvp-scope.md`, `feature-dependencies.md`, `../decisions/decisions-for-approval.md`

Định hướng (D-28, 2026-12-02): xây **sản phẩm thương mại đầy đủ chức năng** theo Master Requirements, triển khai theo từng feature/release độc lập bằng Spec-Kit; kiểm chứng liên tục với 7 chi nhánh **và** với trung tâm độc lập.

Nguyên tắc: **không loại bỏ chức năng nào** của Master Requirements. Mọi FR đều có vị trí trong
một feature và một release. FR nào bị lùi release so với giai đoạn ghi trong Master Requirements
đều có cột "Lý do".

---

## 1. Cấu trúc Release và Feature

Giữ nguyên tên và số thứ tự 13 feature trong mục 8.4 của Master Requirements để tránh nhầm lẫn,
bổ sung một feature mới (014) cho quản trị quyền riêng tư. **Thứ tự triển khai đi theo Release,
không theo số feature** (ví dụ 006 triển khai sau 007, 008 vì Release 1 phải chạy được khi chưa có AI).

| Release | Mục tiêu | Feature (thứ tự triển khai) | Dùng được bởi |
|---|---|---|---|
| **R0 — Nền tảng** | Repo, Spec-Kit, CI, auth, tenant, bảo mật nền | 001-foundation-auth-tenancy | Nội bộ, demo |
| **R1 — Giáo dục cốt lõi (không AI)** | Quy trình hồ sơ → IEP → buổi học → tiến bộ → báo cáo tuần, nhập thủ công | 002-student-profile → 003-educational-goal-library → 004-iep-management → 005-teaching-sessions → 007-progress-tracking → 008-weekly-report | Chi nhánh design partner |
| **R2 — AI giọng nói** | Ghi âm → STT → trích xuất → giáo viên xác nhận | 006-voice-observation | Design partner + pilot |
| **R3 — Phụ huynh** | Cổng phụ huynh, báo cáo đã duyệt, phản hồi, hoạt động tại nhà, quyền dữ liệu | 009-parent-portal, 014-privacy-data-rights *(mới — đề xuất, chờ D-02)* | Pilot 2 chi nhánh |
| **R4 — AI hỗ trợ chuyên môn** | AI nháp IEP, phân tích tiến bộ, đề xuất, cảnh báo | 010-specialist-recommendations | Pilot mở rộng |
| **R5 — Thương mại** | Vận hành đa chi nhánh, học phí, gói SaaS, onboarding | 011-multi-branch-operations, 012-commercial-billing, 013-saas-subscriptions | 7 chi nhánh + trung tâm độc lập |

**MVP thử nghiệm thực tế = R0 + R1 + R2 + R3** (xem `mvp-scope.md`).

---

## 2. Ma trận truy vết FR → Feature → Release

Ký hiệu ưu tiên (MoSCoW trong phạm vi release): **M** = Must, **S** = Should, **C** = Could.
"Giai đoạn gốc" là giai đoạn ghi trong Master Requirements.

### EPIC 01 — Quản lý tổ chức và chi nhánh (gốc: nền tảng MVP, hoàn thiện Commercial V1)

| FR | Nội dung | Feature | Release | Ưu tiên | Ghi chú / Lý do |
|---|---|---|---|---|---|
| FR-001 | Quản lý tổ chức | 001 (tạo/cấu hình, thông tin, bật/tắt module) · 013 (gói dịch vụ) · 014 (quy định lưu trữ dữ liệu) | R0 / R3 / R5 | M | Gói dịch vụ chỉ có ý nghĩa khi bán thương mại (R5); quy định lưu trữ đi cùng quản trị quyền dữ liệu (R3) |
| FR-002 | Quản lý chi nhánh | 001 (tạo chi nhánh, phân công quản lý, chuyên gia nhiều chi nhánh) · 002 (trẻ theo chi nhánh, chuyển trẻ, lịch sử chuyển) | R0 / R1 | M | Chuyển trẻ cần entity Student nên ở 002 |
| FR-003 | Tài khoản và phân quyền | 001 (toàn bộ) · 002 (gán quyền theo từng trẻ) | R0 / R1 | M | Khung phân quyền theo trẻ có ở 001; dữ liệu phân công trẻ ở 002 |

### EPIC 02 — Hồ sơ trẻ (gốc: MVP)

| FR | Nội dung | Feature | Release | Ưu tiên | Ghi chú |
|---|---|---|---|---|---|
| FR-010 | Hồ sơ cơ bản | 002 | R1 | M | |
| FR-011 | Hồ sơ khám và chẩn đoán | 002 | R1 | M | Kèm ghi nhận sự đồng ý cơ bản (FR-112 phần lõi) |
| FR-012 | Hồ sơ phát triển cá nhân | 002 | R1 | M | 13 lĩnh vực theo dõi |
| FR-013 | Dòng thời gian phát triển | 002 (khung + sự kiện hồ sơ) · mỗi feature sau bổ sung loại sự kiện | R1→R4 | M | Tăng dần theo feature |
| FR-014 | Nhập và xuất dữ liệu | 002 (import Excel/CSV học sinh, xuất theo quyền) | R1 | M | Cần để onboard 7 chi nhánh |

### EPIC 03 — Thư viện kiến thức giáo dục (gốc: nền tảng MVP, mở rộng Commercial V1)

| FR | Nội dung | Feature | Release | Ưu tiên | Ghi chú |
|---|---|---|---|---|---|
| FR-020 | Phân loại kỹ năng | 003 | R1 | M | |
| FR-021 | Thư viện mục tiêu | 003 | R1 | M | |
| FR-022 | Thư viện hoạt động | 003 | R1 | M | Đánh dấu "phù hợp tại nhà" phục vụ FR-083 |
| FR-023 | Thư viện riêng của trung tâm | 003 | R1 | S | Chia sẻ liên tổ chức: không làm (dữ liệu tenant tách biệt) |
| FR-024 | Quản lý chất lượng nội dung | 003 | R1 | M | Bắt buộc trước khi AI dùng nội dung (R4) |
| FR-025 | Tìm kiếm kiến thức | 003 (tìm theo bộ lọc) | R1 | M | Tìm kiếm ngữ nghĩa/retrieval cho AI ở 010 (R4) |

### EPIC 04 — Chương trình giáo dục cá nhân IEP (gốc: MVP)

| FR | Nội dung | Feature | Release | Ưu tiên | Ghi chú / Lý do |
|---|---|---|---|---|---|
| FR-030 | Đánh giá giáo dục đầu vào | 004 | R1 | M | |
| FR-031 | AI hỗ trợ xây dựng IEP | **010** | **R4** | M | **Lùi từ MVP.** Lộ trình mục 10 đặt "AI đề xuất IEP" ở Release 4 và Release 1 phải chạy không AI. Ở R1, chuyên gia xây IEP thủ công với gợi ý **dựa trên quy tắc** từ thư viện đã kiểm định (lọc mục tiêu theo lĩnh vực/kỹ năng nền) |
| FR-032 | Chỉnh sửa IEP | 004 | R1 | M | |
| FR-033 | Phê duyệt chương trình | 004 | R1 | M | |
| FR-034 | Quản lý phiên bản | 004 | R1 | M | |
| FR-035 | Vòng đời mục tiêu | 004 | R1 | M | Nhắc lịch đánh giá quá hạn (quy tắc) ở R1 |

### EPIC 05 — Quản lý buổi học (gốc: MVP)

| FR | Nội dung | Feature | Release | Ưu tiên | Ghi chú / Lý do |
|---|---|---|---|---|---|
| FR-040 | Lịch học hằng ngày | 005 (lịch buổi học cá nhân lặp lại tối thiểu) | R1 | M | Lịch đầy đủ (lớp, phòng, nhóm, calendar) ở 011/R5 — đề xuất, chờ D-07 |
| FR-041 | Không gian làm việc buổi học | 005 | R1 | M | |
| FR-042 | Nhập kết quả nhanh | 005 (thủ công) · 006 (giọng nói) | R1 / R2 | M | |
| FR-043 | Lưu nháp và xác nhận | 005 | R1 | M | Lưu nháp offline trên thiết bị |
| FR-044 | Kiểm tra chất lượng dữ liệu | 005 (quy tắc) · 006 (dữ liệu AI chưa xác nhận) | R1 / R2 | M | |

### EPIC 06 — AI ghi chú bằng giọng nói (gốc: MVP, ưu tiên UX cao nhất)

| FR | Nội dung | Feature | Release | Ưu tiên | Ghi chú |
|---|---|---|---|---|---|
| FR-050 | Ghi âm | 006 | R2 | M | |
| FR-051 | Speech-to-Text | 006 | R2 | M | |
| FR-052 | AI trích xuất có cấu trúc | 006 | R2 | M | |
| FR-053 | Kiểm tra tính chính xác | 006 | R2 | M | |
| FR-054 | Màn hình xác nhận | 006 | R2 | M | |
| FR-055 | Hiệu năng và trải nghiệm | 006 | R2 | M | Đo thời gian AI, thời gian chỉnh sửa, tỷ lệ trích xuất sai |

> EPIC 06 thuộc MVP nhưng là **Release 2** theo lộ trình mục 10; vẫn nằm trong MVP thử nghiệm (R0–R3).

### EPIC 07 — Theo dõi tiến bộ (gốc: MVP)

| FR | Nội dung | Feature | Release | Ưu tiên | Ghi chú |
|---|---|---|---|---|---|
| FR-060 | Đo lường theo mục tiêu | 004 (định nghĩa loại chỉ số) · 005 (ghi nhận) · 007 (tính toán) | R1 | M | Loại chỉ số được chốt trong 004 |
| FR-061 | Biểu đồ tiến bộ | 007 | R1 | M | |
| FR-062 | Đánh giá hằng tuần | 008 | R1 | M | Bản nháp R1 tổng hợp **theo quy tắc** (số liệu, không LLM). Phần tóm tắt bằng ngôn ngữ tự nhiên do AI ở 010 (R4) |
| FR-063 | Đánh giá hằng tháng | 008 | R1 | S | Như trên |
| FR-064 | Phân loại nguồn dữ liệu | 005/007 (lõi) · 009 (dữ liệu phụ huynh) · 006 (AI) | R1→R3 | M | Trường "nguồn" bắt buộc trên mọi quan sát từ R1 |

### EPIC 08 — AI đề xuất điều chỉnh chương trình (gốc: Commercial V1)

| FR | Nội dung | Feature | Release | Ưu tiên | Ghi chú |
|---|---|---|---|---|---|
| FR-070 | Phân tích tiến bộ | 010 | R4 | M | |
| FR-071 | Đề xuất cá nhân hóa | 010 | R4 | M | |
| FR-072 | Giải thích đề xuất | 010 | R4 | M | |
| FR-073 | Quy tắc an toàn | 010 (và áp dụng cho mọi tính năng AI từ 006) | R2/R4 | M | |
| FR-074 | Cảnh báo cần xem xét | 004 (quá hạn đánh giá — quy tắc) · 010 (còn lại) | R1 / R4 | M | Quy trình an toàn khẩn cấp do con người xử lý: định nghĩa ở 005 (nút "báo sự việc") — xem D-12 |

### EPIC 09 — Cổng thông tin phụ huynh (gốc: MVP)

| FR | Nội dung | Feature | Release | Ưu tiên | Ghi chú |
|---|---|---|---|---|---|
| FR-080 | Trang chủ phụ huynh | 009 | R3 | M | |
| FR-081 | Báo cáo tuần | 008 (soạn, duyệt) · 009 (công bố, hiển thị) | R1 / R3 | M | R1 có thể in/xuất PDF báo cáo đã duyệt để gửi tay |
| FR-082 | Phản hồi của phụ huynh | 009 | R3 | M | |
| FR-083 | Hoạt động tại nhà | 009 | R3 | M | |
| FR-084 | Thông báo | 005 (thông báo trong ứng dụng tối thiểu cho "Báo sự việc") · 009 (trong ứng dụng + Web Push + email giao dịch không chứa dữ liệu trẻ) · 011 (Zalo OA/ZNS, SMS) | R1 / R3 / R5 | M/S | Kênh ngoài cần đồng ý + hợp đồng xử lý dữ liệu — đề xuất, chờ D-10 |

### EPIC 10 — Quản lý vận hành trung tâm (gốc: Commercial V1)

| FR | Nội dung | Feature | Release | Ưu tiên |
|---|---|---|---|---|
| FR-090 | Quản lý nhân sự | 011 | R5 | M |
| FR-091 | Quản lý lớp và lịch học | 011 | R5 | M |
| FR-092 | Điểm danh | 011 (đầy đủ) · 005 (trạng thái "vắng" của buổi học) | R1 / R5 | M |
| FR-093 | Học phí và thanh toán | 012 | R5 | M |
| FR-094 | Báo cáo quản lý | 005 (tỷ lệ hoàn thành nhật ký) · 011 (đầy đủ) | R1 / R5 | M |
| FR-095 | Nguyên tắc quản lý | Áp dụng mọi dashboard (Hiến chương V) | R1→ | M |

### EPIC 11 — Nền tảng kinh doanh SaaS (gốc: Commercial V1)

| FR | Nội dung | Feature | Release | Ưu tiên | Ghi chú |
|---|---|---|---|---|---|
| FR-100 | Quản lý gói dịch vụ | 013 | R5 | M | |
| FR-101 | Quản lý chi phí AI | 006 (ghi nhận usage, hạn mức cứng, rate limit) · 013 (theo gói, cảnh báo ngân sách) | R2 / R5 | M | Đo chi phí AI ngay từ lần gọi đầu tiên |
| FR-102 | Onboarding khách hàng | 001 (tạo tổ chức bởi admin, mời nhân sự) · 002 (import) · 013 (tự đăng ký, checklist) | R0/R1/R5 | M | |
| FR-103 | Hoạt động thương mại | 013 | R5 | S | |

### EPIC 12 — Bảo mật và độ tin cậy (gốc: bắt buộc từ MVP)

| FR | Nội dung | Feature | Release | Ưu tiên | Ghi chú |
|---|---|---|---|---|---|
| FR-110 | Xác thực và phân quyền | 001 | R0 | M | |
| FR-111 | Bảo vệ dữ liệu nhạy cảm | 001 (TLS, mã hóa, log an toàn, hạ tầng file) · 002 (file hồ sơ khám) | R0 / R1 | M | |
| FR-112 | Quyền riêng tư và sự đồng ý | 002 (hồ sơ đồng ý, mục đích xử lý — **bắt buộc trước dữ liệu thật**) · 014 (yêu cầu truy cập/xuất/xóa, chính sách lưu trữ, hồ sơ bên xử lý) | R1 / R3 | M | Trong R1–R2, yêu cầu xuất/xóa xử lý theo quy trình thủ công có runbook |
| FR-113 | Quản trị dữ liệu AI | 006 | R2 | M | Phải xong trước khi gửi dữ liệu thật tới AI provider |
| FR-114 | Nhật ký kiểm toán | 001 (hạ tầng + sự kiện quyền) · mỗi feature thêm sự kiện | R0→ | M | |
| FR-115 | Độ tin cậy hệ thống | 001 (backup/restore, giám sát lỗi, job queue idempotent) · mỗi feature | R0→ | M | |
| FR-116 | Kiểm định trước production | Cổng quy trình (không phải feature): trước pilot dữ liệu thật | Trước pilot | M | Xem `mvp-scope.md` §4 |

**Kiểm đếm:** 63/63 FR có feature và release (kiểm tra tự động bằng script ở cuối tài liệu).

---

## 3. Backlog theo Feature

Mỗi mục backlog (PBI) có mã `PB-<feature>-<số>`. User story chi tiết, acceptance criteria, edge
cases, data contracts, test cases sẽ nằm trong `specs/<feature>/spec.md` khi chạy `/speckit-specify`.

### 001-foundation-auth-tenancy — R0 *(spec đã soạn: `specs/001-foundation-auth-tenancy/spec.md`)*
- PB-001-01 Quản trị viên SaaS tạo tổ chức và mời chủ trung tâm (FR-001, FR-102)
- PB-001-02 Chủ trung tâm cập nhật thông tin tổ chức; Quản trị viên SaaS bật/tắt module theo tổ chức, Chủ trung tâm xem (FR-001)
- PB-001-03 Tạo/sửa/ngừng hoạt động chi nhánh; phân công quản lý chi nhánh (FR-002)
- PB-001-04 Mời người dùng, gán vai trò theo phạm vi tổ chức/chi nhánh; một người nhiều vai trò (FR-003)
- PB-001-05 Đăng nhập bằng email hoặc tên đăng nhập do quản lý cấp (D-11), đăng xuất, khôi phục tài khoản C1/C2 + thay thế tài khoản, C3 chưa kích hoạt (D-24 ✅), MFA bắt buộc cho QT SaaS/Chủ TT/người phân quyền (D-16), thông báo bảo mật (FR-003, FR-110)
- PB-001-06 Quản lý phiên: xem/thu hồi phiên, hết hạn theo vai trò, xoay vòng token, session/access/refresh token, "ghi nhớ thiết bị" (D-17c ✅), thu hồi khi đổi mật khẩu/rủi ro, cảnh báo thiết bị mới (FR-003)
- PB-001-07 Kích hoạt/vô hiệu hóa tài khoản, thu hồi phiên tức thì (FR-003)
- PB-001-08 Tách biệt tenant hai lớp trên 11 kênh (D-15), danh mục phân loại bảng + kiểm tra role/FORCE RLS, test ngữ cảnh thiếu/sai/giả mạo, ký payload job (FR-110, Hiến chương VI)
- PB-001-15 Vai trò Phụ huynh mặc định không có quyền xem trẻ (D-27); cơ chế quyền theo đối tượng mặc định từ chối
- PB-001-09 Nhật ký kiểm toán append-only cho sự kiện xác thực và phân quyền (FR-114)
- PB-001-10 Bảo mật nền: TLS, mã hóa lưu trữ, log không chứa dữ liệu nhạy cảm, rate limit (FR-111)
- PB-001-11 Hạ tầng tin cậy: backup tự động + thử restore, giám sát lỗi, job queue (FR-115)
- PB-001-12 Khung giao diện theo vai trò (menu riêng 4 nhóm vai trò), PWA shell, tiếng Việt (mục 5)
- PB-001-13 CI: lint, type-check, test, migration check; dữ liệu giả lập cho demo (mục 8.5, 14)
- PB-001-14 Xuất dữ liệu quản trị tổ chức CSV/XLSX + khung xuất dữ liệu dùng chung cho các feature sau (Hiến chương XIII)

### 002-student-profile — R1
- PB-002-01 Tạo/sửa hồ sơ cơ bản trẻ, mã học sinh, trạng thái học tập (FR-010)
- PB-002-02 Người giám hộ và quan hệ giám hộ; nhiều người giám hộ/trẻ (FR-010)
- PB-002-03 Ghi nhận sự đồng ý của người giám hộ theo mục đích xử lý; chặn xử lý khi chưa đồng ý (FR-112 lõi)
- PB-002-04 Phân công giáo viên/chuyên gia phụ trách → quyền theo từng trẻ (FR-003, FR-010)
- PB-002-12 **Xác minh quan hệ giám hộ** giữa tài khoản phụ huynh và trẻ (D-27): người xác minh, bằng chứng đã đối chiếu, trạng thái chờ/đã xác minh/thu hồi; chỉ sau khi xác minh mới cấp quyền xem trẻ; quy trình thu hồi (khi thay đổi giám hộ, theo yêu cầu, khi trẻ nghỉ); audit đầy đủ; không cấp quyền ngoài trẻ và chi nhánh đã xác nhận. Quy trình xác minh và giấy tờ cần chuyên gia/luật sư xác nhận
- PB-002-05 Tải lên hồ sơ khám, lưu cơ sở khám/ngày/kết quả/khuyến nghị, xác minh, lịch sử (FR-011)
- PB-002-06 Hồ sơ phát triển cá nhân 13 lĩnh vực, điểm mạnh, sở thích, mong muốn gia đình (FR-012)
- PB-002-07 Dòng thời gian phát triển (khung chung cho các feature sau) (FR-013)
- PB-002-08 Import Excel/CSV: ánh xạ cột, kiểm tra, phát hiện trùng, xem trước, lỗi theo dòng (FR-014)
- PB-002-09 Xuất dữ liệu theo quyền (FR-014)
- PB-002-10 Chuyển trẻ giữa chi nhánh + lịch sử + audit (FR-002, FR-114)
- PB-002-11 Audit truy cập hồ sơ nhạy cảm (FR-114)

### 003-educational-goal-library — R1
- PB-003-01 Cấu trúc phân cấp Lĩnh vực → Nhóm kỹ năng → Kỹ năng → Mục tiêu → Hoạt động → Tiêu chí (FR-020)
- PB-003-02 Thư viện mục tiêu đủ 14 trường (FR-021)
- PB-003-03 Thư viện hoạt động đủ 11 trường, cờ "phù hợp tại nhà" (FR-022)
- PB-003-04 Thư viện riêng của trung tâm, chia sẻ trong tổ chức theo quyền (FR-023)
- PB-003-05 Quy trình kiểm định: Nháp → Chờ duyệt → Đã duyệt → Ngừng → Lưu trữ, có phiên bản (FR-024)
- PB-003-06 Nguồn khoa học, mức bằng chứng, điều kiện, giới hạn cho mỗi nội dung (FR-021, Hiến chương IV)
- PB-003-07 Tìm kiếm theo 8 tiêu chí (FR-025)
- PB-003-08 Bộ nội dung khởi tạo do chuyên gia biên soạn độc lập (workstream nội dung, không phải code) — D-09

### 004-iep-management — R1
- PB-004-01 Đánh giá giáo dục đầu vào theo lĩnh vực, mức hỗ trợ, bằng chứng (FR-030)
- PB-004-02 Tạo IEP thủ công: mục tiêu dài hạn/ngắn hạn từ thư viện hoặc tự viết (FR-032)
- PB-004-03 Gợi ý mục tiêu theo quy tắc (không AI) từ kết quả đánh giá + thư viện (thay thế tạm FR-031)
- PB-004-04 Định nghĩa chỉ số đo, tiêu chí đạt, người phụ trách, lịch đánh giá (FR-032, FR-060)
- PB-004-05 Luồng phê duyệt: Nháp → Chờ duyệt → Đã duyệt → Đang áp dụng → Yêu cầu điều chỉnh → Lưu trữ (FR-033)
- PB-004-06 Phiên bản, so sánh, lịch sử phê duyệt, lý do điều chỉnh, phiên bản đã duyệt bất biến (FR-034)
- PB-004-07 Vòng đời mục tiêu và nhắc đánh giá quá hạn (FR-035, FR-074 phần quy tắc)
- PB-004-08 In/xuất IEP đã duyệt (PDF) (FR-014)

### 005-teaching-sessions — R1
- PB-005-01 Lịch buổi học cá nhân lặp lại (giáo viên–trẻ–khung giờ) tối thiểu (FR-040)
- PB-005-02 Màn hình "Hôm nay": buổi học, trẻ, mục tiêu, buổi chưa ghi nhận (FR-040)
- PB-005-03 Không gian làm việc buổi học (FR-041)
- PB-005-04 Nhập nhanh: số lần, thời lượng, mức độc lập, mức hỗ trợ, kết quả, hoạt động, ghi chú (FR-042)
- PB-005-05 Lưu nháp (kể cả offline), tiếp tục, xem trước, xác nhận, sửa có lịch sử, chống trùng (FR-043)
- PB-005-06 Kiểm tra chất lượng dữ liệu theo quy tắc (FR-044)
- PB-005-07 Trạng thái buổi: đã dạy / trẻ vắng / hủy (FR-092 phần tối thiểu)
- PB-005-08 Tỷ lệ hoàn thành nhật ký theo chi nhánh cho quản lý (FR-094 phần tối thiểu)
- PB-005-09 Báo sự việc cần quan tâm/an toàn → thông báo trong ứng dụng (tối thiểu, module `notifications` bắt đầu từ đây) cho chuyên gia + quản lý chi nhánh (FR-074, FR-084, D-12)
- PB-005-10 Giáo viên ghi nhận trao đổi với phụ huynh trong phạm vi được cấp (vai trò R5 — dạng ghi chú liên lạc; nhắn tin trực tuyến ở 009)

### 007-progress-tracking — R1
- PB-007-01 Tính toán tiến bộ theo loại chỉ số (FR-060)
- PB-007-02 Biểu đồ: dòng thời gian, từng mục tiêu, so sánh giai đoạn, mức hỗ trợ, bằng chứng, chỉ báo thiếu dữ liệu (FR-061)
- PB-007-03 Gắn nhãn nguồn dữ liệu trên mọi điểm dữ liệu (FR-064)

### 008-weekly-report — R1
- PB-008-01 Bản nháp đánh giá tuần tổng hợp theo quy tắc (FR-062)
- PB-008-02 Bản nháp đánh giá tháng (FR-063)
- PB-008-03 Soạn báo cáo cho phụ huynh, chuyên gia duyệt, xuất PDF (FR-081 phần soạn/duyệt)
- PB-008-04 Danh sách "dữ liệu còn thiếu" và "cần chuyên gia xem xét" (FR-062)

### 006-voice-observation — R2
- PB-006-01 Ghi âm trên điện thoại/máy tính, trạng thái, dừng/hủy/ghi lại, lỗi micro, lỗi mạng (FR-050)
- PB-006-02 Lớp trừu tượng AI provider (STT, LLM), cấu hình theo tổ chức (FR-113, mục 6.1)
- PB-006-03 STT tiếng Việt, hiển thị và sửa transcript (FR-051)
- PB-006-04 Trích xuất có cấu trúc theo schema, chỉ ghép với mục tiêu đang áp dụng (FR-052)
- PB-006-05 Kiểm tra: không bịa số, không bịa mục tiêu, phân biệt quan sát/suy luận, đánh dấu chưa rõ (FR-053)
- PB-006-06 Màn hình xác nhận song song transcript–dữ liệu (FR-054)
- PB-006-07 Giảm thiểu/ẩn danh dữ liệu gửi đi, không lưu audio quá thời hạn (FR-113)
- PB-006-08 Quota AI riêng cho từng trung tâm, đo chi phí theo từng tác vụ, cảnh báo 80%, chặn tác vụ không thiết yếu khi vượt, rate limit (FR-101 lõi, Hiến chương X)
- PB-006-09 Đo thời gian xử lý, thời gian chỉnh sửa, tỷ lệ sửa (FR-055)
- PB-006-10 Bộ đánh giá (eval) trích xuất tiếng Việt bằng dữ liệu giả lập (mục 14.2)
- PB-006-11 Module AI độc lập: contract có phiên bản, ports/adapters, định tuyến model theo **5 loại tác vụ** (STT, trích xuất, tạo báo cáo, đề xuất IEP, phân tích tiến bộ), đổi provider bằng cấu hình (D-04, D-08; `docs/architecture/ai-provider-abstraction.md`)
- PB-006-12 Thực nghiệm E1 (STT) và E2 (trích xuất) bằng dữ liệu giả lập, cập nhật mô hình chi phí trước khi chốt provider (`docs/business/ai-cost-model.md`)

### 009-parent-portal — R3
- PB-009-01 Kích hoạt tài khoản phụ huynh bằng lời mời; liên kết trẻ (FR-080)
- PB-009-02 Trang chủ: hoạt động gần đây, mục tiêu được chia sẻ, tiến bộ nổi bật, báo cáo mới (FR-080)
- PB-009-03 Công bố báo cáo tuần đã duyệt; theo dõi đã xem (FR-081, KPI 50%)
- PB-009-04 Phụ huynh gửi quan sát/kết quả/câu hỏi/thay đổi, gắn nhãn nguồn phụ huynh (FR-082, FR-064)
- PB-009-05 Hoạt động tại nhà đã duyệt + phản hồi tùy chọn (FR-083)
- PB-009-06 Thông báo trong ứng dụng và Web Push (FR-084)
- PB-009-07 Biểu đồ tiến bộ phiên bản dễ hiểu cho phụ huynh (FR-061)
- PB-009-08 Phụ huynh tải lên hồ sơ khám để trung tâm xác minh (vai trò R6, FR-011; ở Release 1 nhân viên tải lên thay)
- PB-009-09 Trao đổi giữa phụ huynh và giáo viên/chuyên gia theo quyền được cấp (vai trò R5, R6)

### 014-privacy-data-rights — R3 *(feature mới — đề xuất, chờ D-02)*
- PB-014-01 Phụ huynh xem/rút sự đồng ý theo mục đích (FR-112)
- PB-014-02 Yêu cầu truy cập/xuất/xóa dữ liệu, quy trình xử lý và thời hạn (FR-112)
- PB-014-03 Chính sách lưu trữ dữ liệu cấu hình theo tổ chức (FR-001, FR-112)
- PB-014-04 Hồ sơ các bên xử lý dữ liệu bên ngoài (FR-112)
- PB-014-05 Xuất **toàn bộ** dữ liệu của trung tâm (CSV/XLSX/JSON + tệp gốc + PDF đã duyệt) theo một yêu cầu, chạy nền, có audit (Hiến chương XIII). Trước R3, mỗi feature tự cung cấp xuất dữ liệu của mình.

### 010-specialist-recommendations — R4
- PB-010-01 Retrieval từ thư viện đã duyệt (FR-025 mở rộng)
- PB-010-02 AI nháp IEP với lý do, nguồn, thông tin còn thiếu (FR-031)
- PB-010-03 Phân tích xu hướng trên dữ liệu đã xác nhận (FR-070)
- PB-010-04 Đề xuất 6 loại điều chỉnh, có giải thích đầy đủ (FR-071, FR-072)
- PB-010-05 Quy tắc an toàn AI và kiểm tra tự động (FR-073)
- PB-010-06 Cảnh báo cần xem xét: thay đổi đáng kể, mất kỹ năng, mâu thuẫn, nhu cầu đánh giá lại (FR-074)
- PB-010-07 Chuyên gia chấp nhận/sửa/từ chối đề xuất, có lý do, truy vết (FR-072, KPI chuyên gia)
- PB-010-08 Tóm tắt ngôn ngữ tự nhiên cho đánh giá tuần/tháng (FR-062, FR-063 mở rộng)

### 011-multi-branch-operations — R5
- PB-011-01 Hồ sơ nhân sự, phân công, thời gian và lịch làm việc (FR-090)
- PB-011-02 Lớp, buổi cá nhân/nhóm, phòng, calendar (FR-091)
- PB-011-03 Điểm danh đầy đủ, nghỉ phép, học bù, lịch sử (FR-092)
- PB-011-04 Dashboard quản lý đầy đủ theo nguyên tắc FR-095 (FR-094, FR-095)
- PB-011-05 Kênh thông báo ngoài (Zalo OA/ZNS, SMS) có đồng ý (FR-084)

### 012-commercial-billing — R5
- PB-012-01 Gói học phí, phí đăng ký, kỳ thanh toán (FR-093)
- PB-012-02 Hóa đơn/biên nhận theo quy định, lịch sử thanh toán, công nợ, xuất dữ liệu (FR-093)
- PB-012-03 Doanh thu/công nợ trên dashboard (FR-094)

### 013-saas-subscriptions — R5
- PB-013-01 Gói Trial/Starter/Pro/Enterprise, đổi gói, hạn mức (FR-100)
- PB-013-02 Chi phí AI theo gói, cảnh báo ngân sách (FR-101)
- PB-013-03 Tự đăng ký tổ chức, wizard thiết lập, checklist đào tạo (FR-102)
- PB-013-04 Quản lý tài khoản khách hàng, thanh toán SaaS, hỗ trợ, retention/churn (FR-103)
- PB-013-05 Chủ trung tâm cấp quyền hỗ trợ có thời hạn (≤ 72 giờ — đề xuất, chờ D-06) cho Quản trị viên SaaS, có audit và thu hồi được (D-06, vai trò R1)

---

## 4. Backlog ngoài phần mềm (bắt buộc để thương mại hóa)

| Mã | Hạng mục | Thời điểm | Nguồn |
|---|---|---|---|
| NB-01 | Phỏng vấn 7 chi nhánh, thu mẫu biểu, đo baseline thời gian ghi chép | Trước R1 | Mục 11 GĐ1, 16 |
| NB-02 | Biên soạn bộ nội dung thư viện khởi tạo (lĩnh vực, mục tiêu, hoạt động) có nguồn và người kiểm định | Song song R1 | FR-020..025 |
| NB-03 | Đánh giá pháp lý bảo vệ dữ liệu cá nhân, mẫu đồng ý, hợp đồng xử lý dữ liệu | Trước khi design partner dùng R1 với dữ liệu thật | FR-112, FR-116 |
| NB-04 | Rà soát bảo mật độc lập | Trước khi design partner dùng R1 với dữ liệu thật | FR-116 |
| NB-05 | Bộ câu hỏi phỏng vấn, nhật ký phản hồi, KPI dashboard, báo cáo Go/No-Go | Suốt pilot | Mục 16 |
| NB-06 | Pháp nhân, hợp đồng, hóa đơn trước khi thu phí | Trước R5 | Mục 13.3 |
| NB-07 | Tiếp cận ≥ 3 trung tâm độc lập | Sau pilot | Mục 11 GĐ5 |

---

## 5. Kiểm tra truy vết tự động

```bash
for fr in $(grep -o '^## FR-[0-9]*' docs/product/master-requirements-v2.0.md | cut -c4-); do grep -q "| $fr |" docs/product/product-backlog.md || echo "THIẾU $fr"; done
```
