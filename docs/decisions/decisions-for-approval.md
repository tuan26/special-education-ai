# Quyết định cần Founder phê duyệt & Câu hỏi còn mở

**Ngày:** 2026-12-01 · Trạng thái mỗi mục: `Chờ duyệt` cho đến khi founder trả lời.
Cách trả lời nhanh: "D-01: đồng ý; D-05: phương án B; …". Mục nào không trả lời sẽ **không** được
coi là đã duyệt.

Chỉ liệt kê những gì thuộc nhóm cần phê duyệt (mục 17 Master Requirements): phạm vi, kiến trúc,
bảo mật & quyền riêng tư, đề xuất giáo dục, tích hợp bên ngoài, ngân sách, production.

---

## Phần A — Quyết định cần phê duyệt

### Nhóm 1 · Phạm vi sản phẩm

| Mã | Quyết định | Đề xuất | Phương án khác | Tác động nếu chọn khác |
|---|---|---|---|---|
| **D-01** | Thứ tự feature và vị trí FR-031 | Giữ tên/số 001–013 như Master Req. nhưng **triển khai theo Release** (006 sau 007/008). FR-031 (AI nháp IEP) chuyển sang **R4**; R1 có gợi ý mục tiêu **theo quy tắc** | Giữ FR-031 trong MVP (R2) | R2 dài thêm ~4 tuần; AI soạn IEP khi thư viện và dữ liệu còn ít → chất lượng thấp, rủi ro chuyên môn |
| **D-02** | Thêm feature **014-privacy-data-rights** (R3): rút đồng ý, yêu cầu xuất/xóa, chính sách lưu trữ, hồ sơ bên xử lý | Đồng ý; phần lõi đồng ý (ghi nhận, chặn xử lý khi chưa đồng ý) nằm trong 002 (R1) | Gộp toàn bộ vào 002 | 002 to và chậm hơn ~2 tuần |
| **D-03** | Định nghĩa MVP | MVP thử nghiệm = R0+R1+R2+R3; R1 dùng tại 1 chi nhánh design partner (`docs/product/mvp-scope.md`) | MVP = R0+R1 | Pilot không có giọng nói và phụ huynh → khó kiểm chứng giá trị cốt lõi và KPI 30%, 50% |
| **D-07** | Lịch học trong R1 | Lịch buổi cá nhân lặp lại **tối thiểu** trong 005; lịch đầy đủ (lớp, phòng, nhóm, calendar, điểm danh) ở 011/R5 | Làm FR-091 đầy đủ ở R1 | R1 dài thêm 3–4 tuần |

### Nhóm 2 · Kiến trúc

| Mã | Quyết định | Đề xuất | Phương án khác | Ghi chú |
|---|---|---|---|---|
| **D-04** | Ngôn ngữ backend | **TypeScript end-to-end** (Next.js + Node/Fastify, PostgreSQL, Kysely, pg-boss) | FastAPI (Python) | So sánh ở `architecture-proposal.md` §2 |
| **D-05** | Vị trí lưu trữ production | **Cloud tại Việt Nam** cho production có dữ liệu trẻ; staging/dev ở đâu cũng được (chỉ dữ liệu giả lập) | Cloud quốc tế (rẻ hơn, nhưng chuyển dữ liệu ra nước ngoài) | Cần ý kiến pháp lý (NB-03) |
| **D-15** | Mô hình tenant | 1 database + cột `organization_id` + **Row-Level Security** + kiểm tra quyền ở ứng dụng | Database riêng mỗi tổ chức | Phương án khác tốn vận hành, không cần ở quy mô hiện tại |

### Nhóm 3 · Bảo mật & quyền riêng tư

| Mã | Quyết định | Đề xuất | Phương án khác |
|---|---|---|---|
| **D-06** | Quyền của Quản trị viên SaaS với dữ liệu trẻ | **Không có quyền đọc**. Hỗ trợ kỹ thuật cần xem dữ liệu → chủ trung tâm cấp quyền hỗ trợ **có thời hạn** (tối đa 72 giờ), ghi audit, chủ trung tâm thấy và thu hồi được (làm ở 013/R5; trước đó hỗ trợ qua chia sẻ màn hình) | (a) Không bao giờ có quyền; (b) quyền đọc ẩn danh |
| **D-11** | Định danh đăng nhập | **Email + mật khẩu** cho mọi vai trò ở R0–R1; người dùng không có email được quản lý cấp **tên đăng nhập + mã kích hoạt** và quản lý đặt lại mật khẩu; đăng nhập bằng số điện thoại/OTP (Zalo/SMS) xem xét ở R3 cho phụ huynh | Số điện thoại + OTP SMS ngay từ R0 (chi phí SMS, phụ thuộc nhà cung cấp) |
| **D-16** | MFA | **Bắt buộc** cho Quản trị viên SaaS và Chủ trung tâm; tùy chọn cho vai trò khác | Bắt buộc cho tất cả (tăng ma sát với giáo viên) |
| **D-17** | Thời hạn phiên | Giáo viên, Chuyên gia, Phụ huynh: hết hạn sau 14 ngày không hoạt động, tối đa 30 ngày; Quản trị viên SaaS, Chủ trung tâm, Quản lý chi nhánh, Hành chính/Kế toán: 12 giờ không hoạt động; người nhiều vai trò áp thời hạn ngắn nhất; thao tác nhạy cảm yêu cầu nhập lại mật khẩu | Phiên ngắn hơn (an toàn hơn nhưng giáo viên phải đăng nhập lại thường xuyên trên điện thoại) |

### Nhóm 4 · Đề xuất giáo dục & nội dung chuyên môn

| Mã | Quyết định | Đề xuất |
|---|---|---|
| **D-09** | Ai biên soạn và kiểm định nội dung thư viện khởi tạo | Chuyên gia của các chi nhánh biên soạn độc lập dựa trên nguồn công khai (WHO, NICE, CDC, NCAEP/AFIRM…), một chuyên gia được chỉ định làm **người kiểm định**; không dùng nội dung thương mại chưa có quyền. Cần founder chỉ định người và thời gian |
| **D-12** | Quy trình sự việc an toàn khẩn cấp | Phần mềm chỉ **ghi nhận và thông báo** (nút "Báo sự việc" ở 005, R1); xử lý theo quy trình hiện có của trung tâm do con người thực hiện. Cần trung tâm cung cấp quy trình và người nhận thông báo |
| **D-18** | Thang mức hỗ trợ (prompt levels) dùng chung | Đề xuất thang 5 mức: Độc lập · Gợi ý lời nói · Gợi ý cử chỉ/hình ảnh · Làm mẫu · Hỗ trợ thể chất; có thể cấu hình theo tổ chức. Cần chuyên gia xác nhận |

### Nhóm 5 · Tích hợp bên ngoài

| Mã | Quyết định | Đề xuất |
|---|---|---|
| **D-08** | AI providers | Lớp trừu tượng provider. STT: chạy eval so sánh 1 provider Việt Nam và 1 provider quốc tế bằng dữ liệu giả lập trước khi chọn. LLM trích xuất: **Claude Haiku 5.5** mặc định (chi phí ~800 đ/trẻ/tháng), nâng lên Sonnet 5.5 chỉ khi eval không đạt. Chỉ gửi dữ liệu thật sau khi pháp lý duyệt |
| **D-10** | Kênh thông báo ngoài (Zalo OA/ZNS, SMS, email) | R3: chỉ thông báo trong ứng dụng + Web Push + email giao dịch không chứa dữ liệu trẻ (chỉ "Bạn có báo cáo mới"). Zalo ZNS xem xét ở R5 sau khi có pháp nhân và đồng ý |
| **D-19** | Giám sát lỗi | Dịch vụ giám sát lỗi có gói miễn phí **với lọc PII bắt buộc**, hoặc tự host nếu pháp lý yêu cầu dữ liệu ở Việt Nam |

### Nhóm 6 · Ngân sách & nguồn lực

| Mã | Quyết định | Đề xuất |
|---|---|---|
| **D-13** | Phân bổ 100 triệu & chi phí công cụ AI | Theo bảng `architecture-proposal.md` §10.3. Cần founder xác nhận: chi phí gói công cụ AI coding (Claude Code…) có tính vào 100 triệu không? |
| **D-14** | Thời gian founder | Lộ trình `mvp-scope.md` §5 giả định toàn thời gian. Nếu bán thời gian, nhân hệ số ~2 |
| **D-20** | Mục tiêu chi phí AI | ≤ 10% giá bán/trẻ/tháng; hạn mức cứng theo tổ chức trong pilot |

### Nhóm 7 · Production

| Mã | Quyết định | Đề xuất |
|---|---|---|
| **D-21** | Cổng trước dữ liệu thật | Checklist FR-116 tại `mvp-scope.md` §4 phải hoàn tất 100% và founder ký duyệt trước khi nhập dữ liệu trẻ thật đầu tiên — tức là **trước khi design partner dùng R1 thật** (NB-03 pháp lý và NB-04 rà soát bảo mật phải xong trong giai đoạn R1) |
| **D-22** | Quy trình Git | Bảo vệ nhánh `main`, mọi thay đổi qua PR có CI xanh; feature branch theo tên spec. (Cần founder bật branch protection trên GitHub) |

---

## Phần B — Câu hỏi nghiệp vụ & chuyên môn còn mở

Không chặn R0. Cần trả lời trong giai đoạn phỏng vấn 7 chi nhánh (NB-01), trước khi chạy
`/speckit-specify` cho feature tương ứng.

| Mã | Câu hỏi | Ảnh hưởng tới |
|---|---|---|
| Q-01 | Mỗi chi nhánh có bao nhiêu trẻ, giáo viên, chuyên gia? Một giáo viên dạy bao nhiêu buổi/ngày? | Ước tính chi phí, hiệu năng, giá |
| Q-02 | Hiện ghi nhật ký buổi học bằng gì (giấy, Excel, Zalo, Google Sheets)? Có mẫu biểu không? Xin bản mẫu (đã xóa thông tin trẻ) | 005, import 002 |
| Q-03 | Buổi học cá nhân và nhóm chiếm tỷ lệ bao nhiêu? Buổi nhóm ghi nhận cho từng trẻ thế nào? | 005, 011 |
| Q-04 | Ai là "chuyên gia có thẩm quyền" duyệt IEP? Có yêu cầu bằng cấp/chứng chỉ? Một người vừa soạn vừa duyệt được không? | 004 (phân tách người soạn/người duyệt) |
| Q-05 | Chu kỳ IEP và đánh giá lại hiện tại (3 tháng? 6 tháng?) | 004 |
| Q-06 | Hiện dùng công cụ đánh giá đầu vào nào? Có bản quyền không? | 004, rủi ro bản quyền |
| Q-07 | Báo cáo cho phụ huynh hiện gửi bao lâu một lần, qua kênh nào? | 008, 009 |
| Q-08 | Phụ huynh dùng điện thoại gì, có email không, có quen dùng ứng dụng web không? | D-11, 009 |
| Q-09 | Trung tâm hiện có quy trình xin đồng ý xử lý dữ liệu/ghi âm không? | 002, 006 |
| Q-10 | Có giáo viên/chuyên gia làm việc cho nhiều tổ chức độc lập không? (thiết kế cho phép, giao diện chuyển tổ chức) | 001 |
| Q-11 | 7 chi nhánh thuộc **một** tổ chức hay nhiều tổ chức/pháp nhân? | 001, dữ liệu pilot |
| Q-12 | Quy định nội bộ về thời gian lưu hồ sơ trẻ sau khi nghỉ học? | 014 |
| Q-13 | Có cần ghi âm buổi học/lưu audio không, hay chỉ ghi chú sau buổi? Audio lưu bao lâu? | 006, chi phí lưu trữ, quyền riêng tư |
| Q-14 | Giáo viên có dùng điện thoại cá nhân trong lớp không? Có quy định cấm không? | 005, 006, chính sách thiết bị |
