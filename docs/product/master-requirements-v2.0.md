# TÀI LIỆU YÊU CẦU TỔNG THỂ — SPECIAL EDUCATION AI SAAS

**Phiên bản:** 2.0  
**Ngôn ngữ:** Tiếng Việt  
**Phương pháp phát triển:** GitHub Spec-Kit + Spec-Driven Development (SDD)  
**Công cụ phát triển:** Claude Code + AI Coding Agents  
**Thị trường mục tiêu:** Việt Nam  
**Ngân sách ban đầu:** Dưới 100 triệu đồng  
**Nguồn lực thử nghiệm:** 7 chi nhánh trung tâm giáo dục đặc biệt của người thân.  
**Mô hình kinh doanh:** Multi-tenant SaaS.

---

# 1. TẦM NHÌN SẢN PHẨM

Xây dựng nền tảng SaaS tích hợp AI đạt chất lượng thương mại, dành cho các trung tâm giáo dục đặc biệt, hỗ trợ:

- Trẻ tự kỷ (ASD).
- Trẻ tăng động giảm chú ý (ADHD).
- Trẻ chậm nói, khó khăn về ngôn ngữ.
- Trẻ chậm phát triển.
- Trẻ gặp khó khăn trong học tập.
- Trẻ có nhu cầu hỗ trợ giáo dục đặc biệt khác.

## 1.1. Mục tiêu dài hạn

Trở thành nền tảng phần mềm giáo dục đặc biệt dẫn đầu thị trường Việt Nam thông qua:

- Chức năng đầy đủ và hữu dụng.
- Trải nghiệm người dùng vượt trội.
- AI hỗ trợ cá nhân hóa chương trình giáo dục.
- Chi phí sử dụng hợp lý.
- Chất lượng chuyên môn đáng tin cậy.
- Khả năng triển khai và mở rộng nhanh chóng.

## 1.2. Phạm vi sản phẩm

Hệ thống phải cung cấp đầy đủ các nhóm chức năng:

1. Quản lý trung tâm và chi nhánh.
2. Quản lý hồ sơ trẻ.
3. Quản lý kết quả đánh giá phát triển.
4. Thư viện phương pháp và hoạt động giáo dục.
5. Xây dựng kế hoạch giáo dục cá nhân (IEP).
6. Quản lý buổi học.
7. Ghi chú bằng giọng nói.
8. Theo dõi tiến bộ theo từng mục tiêu.
9. Đánh giá hằng tuần và hằng tháng.
10. AI đề xuất điều chỉnh chương trình.
11. Cảnh báo các thay đổi cần quan tâm.
12. Báo cáo và phối hợp với phụ huynh.
13. Quản lý nhân sự, lịch học và học phí.
14. Dashboard dành cho ban quản lý.
15. Quản trị SaaS và gói dịch vụ.
16. Bảo mật, phân quyền và quản lý dữ liệu.

## 1.3. Giá trị cốt lõi

**60 giây ghi chú của giáo viên → Dữ liệu giáo dục đáng tin cậy → Phân tích tiến bộ → Chương trình phù hợp hơn → Báo cáo hữu ích cho phụ huynh.**

Mốc 60 giây là mục tiêu trải nghiệm đối với ghi chú thông thường, cần kiểm chứng qua thực tế.

Sản phẩm phải đáp ứng đồng thời:

- Giáo viên thích sử dụng vì giảm công việc.
- Chuyên gia tin tưởng vì dữ liệu có thể kiểm chứng.
- Phụ huynh hiểu được quá trình phát triển của con.
- Ban quản lý sẵn sàng trả tiền vì hiệu quả vận hành.
- Trẻ nhận được chương trình giáo dục phù hợp với nhu cầu cá nhân.

## 1.4. Định vị cạnh tranh

Tham khảo các sản phẩm:

- S-Edu: Nghiệp vụ quản lý giáo dục đặc biệt tại Việt Nam.
- Luca Education: Trải nghiệm giáo viên và phụ huynh.
- CentralReach: Quản lý dữ liệu chuyên môn và tiến bộ.

Không sao chép mã nguồn, giao diện, tài liệu hoặc thư viện độc quyền của đối thủ.

Không xây dựng chatbot AI tổng quát.

Xây dựng một nền tảng chuyên biệt, tích hợp AI trực tiếp vào quy trình làm việc hằng ngày.

---

# 2. NGUYÊN TẮC SẢN PHẨM BẮT BUỘC

## 2.1. Lấy trẻ làm trung tâm

- Mỗi trẻ có hồ sơ phát triển riêng.
- Chương trình học phải dựa trên năng lực, nhu cầu hỗ trợ, sở thích và điểm mạnh.
- Không xây dựng chương trình chỉ dựa trên chẩn đoán.
- Tôn trọng sự khác biệt và quyền tự chủ của trẻ.
- Không cam kết chữa khỏi hoặc bảo đảm kết quả phát triển.

## 2.2. Con người kiểm soát AI

- Phụ huynh cung cấp kết quả khám từ cơ sở chuyên môn.
- Phần mềm không thực hiện chẩn đoán.
- AI chỉ tạo bản nháp và đề xuất.
- Chuyên gia có thẩm quyền phê duyệt chương trình giáo dục.
- Giáo viên xác nhận dữ liệu do AI trích xuất.
- AI không tự ý thay đổi chương trình đã phê duyệt.
- Khi phát hiện thay đổi đáng kể, hệ thống tạo yêu cầu xem xét.
- Chỉ cập nhật kết quả chẩn đoán khi có hồ sơ đánh giá mới được xác minh.

## 2.3. Dựa trên bằng chứng khoa học

Nghiên cứu các nguồn:

- WHO.
- NICE.
- CDC.
- NCAEP.
- AFIRM.
- Các nghiên cứu khoa học và tài liệu chuyên môn phù hợp.

Mỗi nội dung chuyên môn phải có:

- Nguồn tham khảo.
- Mức độ bằng chứng.
- Điều kiện áp dụng.
- Giới hạn sử dụng.
- Phiên bản.
- Người kiểm định.

Không sao chép các bộ công cụ đánh giá hoặc chương trình thương mại khi chưa có quyền sử dụng.

## 2.4. Ưu tiên trải nghiệm giáo viên

- Thiết kế mobile-first.
- Hạn chế nhập liệu bằng bàn phím.
- Nút bấm lớn, dễ thao tác.
- Hỗ trợ giọng nói và nhập nhanh.
- Không yêu cầu nhập lại dữ liệu đã có.
- Cho phép lưu nháp.
- Không tạo thêm công việc hành chính không cần thiết.
- Có cơ chế xử lý khi mạng yếu hoặc AI gặp lỗi.

## 2.5. Bảo mật ngay từ thiết kế

- Dữ liệu trẻ em là dữ liệu nhạy cảm.
- Phân quyền chặt chẽ.
- Tách biệt dữ liệu giữa các tổ chức.
- Chỉ thu thập thông tin cần thiết.
- Quản lý sự đồng ý của người giám hộ.
- Không sử dụng dữ liệu trẻ thật trong môi trường phát triển.
- Không gửi dữ liệu nhạy cảm tới nhà cung cấp AI khi chưa đáp ứng các điều kiện pháp lý và bảo mật.

---

# 3. VAI TRÒ NGƯỜI DÙNG

## R1 — Quản trị viên SaaS

- Quản lý tổ chức khách hàng.
- Quản lý gói dịch vụ.
- Quản lý hạn mức AI.
- Quản lý tính năng.
- Theo dõi vận hành và hỗ trợ kỹ thuật.
- Không mặc định có quyền đọc hồ sơ nhạy cảm của trẻ.

## R2 — Chủ trung tâm

- Quản lý tổ chức.
- Quản lý nhiều chi nhánh.
- Quản lý nhân sự cấp quản lý.
- Theo dõi hoạt động và tài chính.
- Quản lý gói dịch vụ.

## R3 — Quản lý chi nhánh

- Quản lý giáo viên.
- Quản lý học sinh.
- Quản lý lớp học và lịch học.
- Theo dõi trạng thái nhật ký và báo cáo.
- Quản lý hoạt động của chi nhánh.

## R4 — Chuyên gia giáo dục đặc biệt

- Đánh giá kỹ năng của trẻ.
- Xây dựng mục tiêu giáo dục.
- Tạo và phê duyệt IEP.
- Theo dõi tiến bộ.
- Kiểm tra đề xuất của AI.
- Điều chỉnh chương trình.
- Phê duyệt nội dung chuyên môn.

## R5 — Giáo viên

- Xem lịch học.
- Xem danh sách trẻ phụ trách.
- Xem mục tiêu đã được phê duyệt.
- Ghi nhận buổi học.
- Ghi chú bằng giọng nói.
- Xác nhận dữ liệu AI.
- Theo dõi tiến bộ.
- Trao đổi với phụ huynh theo quyền được cấp.

## R6 — Phụ huynh/người giám hộ

- Cung cấp hồ sơ khám.
- Xem chương trình giáo dục được phép chia sẻ.
- Xem báo cáo tiến bộ.
- Nhận thông báo.
- Xem hoạt động phù hợp tại nhà.
- Gửi phản hồi và quan sát.
- Quản lý sự đồng ý liên quan đến dữ liệu.

## R7 — Nhân viên hành chính/kế toán

- Quản lý đăng ký học.
- Quản lý học phí.
- Quản lý thanh toán.
- Quản lý lịch học.
- Không truy cập thông tin chuyên môn không cần thiết.

Một người dùng có thể đảm nhiệm nhiều vai trò với quyền hạn được xác định rõ ràng.

---

# 4. YÊU CẦU CHỨC NĂNG

# EPIC 01 — QUẢN LÝ TỔ CHỨC VÀ CHI NHÁNH

**Giai đoạn:** Nền tảng tối thiểu trong MVP, hoàn thiện ở Commercial V1.

## FR-001 — Quản lý tổ chức

- Tạo và cấu hình tổ chức.
- Quản lý thông tin trung tâm.
- Quản lý gói dịch vụ.
- Bật/tắt module.
- Cấu hình quy định lưu trữ dữ liệu.

## FR-002 — Quản lý chi nhánh

- Tạo nhiều chi nhánh.
- Phân công quản lý.
- Quản lý giáo viên và trẻ theo chi nhánh.
- Cho phép chuyên gia phụ trách nhiều chi nhánh nếu được cấp quyền.
- Hỗ trợ chuyển trẻ giữa các chi nhánh.
- Lưu lịch sử chuyển giao.

## FR-003 — Tài khoản và phân quyền

- Đăng nhập.
- Khôi phục tài khoản.
- Phân quyền theo vai trò.
- Phân quyền theo chi nhánh.
- Phân quyền theo từng trẻ.
- Kích hoạt/vô hiệu hóa tài khoản.
- Quản lý phiên đăng nhập.
- Nhật ký hoạt động.

### Tiêu chí nghiệm thu

- Người dùng không truy cập được dữ liệu tổ chức khác.
- Giáo viên chỉ truy cập trẻ được phân công.
- Backend kiểm tra quyền, không chỉ kiểm tra ở giao diện.
- Các thay đổi quan trọng phải có lịch sử truy vết.

---

# EPIC 02 — QUẢN LÝ HỒ SƠ TRẺ

**Giai đoạn:** MVP.

## FR-010 — Hồ sơ cơ bản

- Mã học sinh.
- Họ tên.
- Ngày sinh.
- Thông tin người giám hộ.
- Chi nhánh.
- Lớp học.
- Giáo viên phụ trách.
- Chuyên gia phụ trách.
- Lịch sử đăng ký học.
- Trạng thái học tập.

## FR-011 — Hồ sơ khám và chẩn đoán

- Tải lên hồ sơ do phụ huynh cung cấp.
- Lưu cơ sở khám.
- Ngày khám.
- Kết quả chẩn đoán.
- Khuyến nghị chuyên môn.
- Trạng thái xác minh.
- Người xác minh.
- Lịch sử cập nhật.

Không tự suy diễn hoặc thay đổi kết quả chẩn đoán.

## FR-012 — Hồ sơ phát triển cá nhân

Theo dõi các lĩnh vực:

- Giao tiếp và ngôn ngữ.
- Tương tác xã hội.
- Chơi và tham gia hoạt động.
- Tự phục vụ.
- Vận động.
- Kỹ năng học tập.
- Điều hòa cảm xúc.
- Khả năng thích nghi.
- Nhu cầu hỗ trợ cảm giác.
- Điểm mạnh.
- Sở thích.
- Yếu tố môi trường.
- Mong muốn của gia đình.

## FR-013 — Dòng thời gian phát triển

Hiển thị lịch sử:

- Kết quả đánh giá.
- Chương trình giáo dục.
- Buổi học.
- Kết quả quan sát.
- Đánh giá tuần/tháng.
- Thay đổi chương trình.
- Báo cáo phụ huynh.
- Sự kiện quan trọng.

## FR-014 — Nhập và xuất dữ liệu

- Import Excel/CSV.
- Ánh xạ cột dữ liệu.
- Kiểm tra dữ liệu.
- Phát hiện trùng lặp.
- Xem trước kết quả.
- Báo lỗi theo từng dòng.
- Xuất dữ liệu theo quyền được cấp.

---

# EPIC 03 — THƯ VIỆN KIẾN THỨC GIÁO DỤC

**Giai đoạn:** Nền tảng MVP, mở rộng ở Commercial V1.

## FR-020 — Phân loại kỹ năng

Xây dựng cấu trúc phân cấp:

- Lĩnh vực.
- Nhóm kỹ năng.
- Kỹ năng.
- Mục tiêu.
- Hoạt động.
- Tiêu chí đánh giá.

## FR-021 — Thư viện mục tiêu

Mỗi mục tiêu gồm:

- Mã mục tiêu.
- Lĩnh vực phát triển.
- Mô tả.
- Kỹ năng nền cần thiết.
- Điều kiện áp dụng.
- Phương pháp đo lường.
- Tiêu chí đạt mục tiêu.
- Hoạt động đề xuất.
- Giáo cụ cần thiết.
- Phương pháp hỗ trợ.
- Nguồn khoa học.
- Lưu ý an toàn.
- Trạng thái kiểm định.
- Phiên bản.

## FR-022 — Thư viện hoạt động

Mỗi hoạt động gồm:

- Mô tả.
- Mục tiêu giáo dục.
- Hướng dẫn thực hiện.
- Dụng cụ.
- Thời lượng tham khảo.
- Cách điều chỉnh độ khó.
- Cách hỗ trợ trẻ.
- Phương pháp ghi nhận kết quả.
- Điều kiện áp dụng.
- Lưu ý an toàn.
- Người kiểm định.

## FR-023 — Thư viện riêng của trung tâm

- Tạo mục tiêu riêng.
- Tạo hoạt động riêng.
- Quản lý tài liệu nội bộ.
- Chia sẻ trong tổ chức theo quyền.
- Kiểm định trước khi AI sử dụng.

## FR-024 — Quản lý chất lượng nội dung

Trạng thái:

Bản nháp → Chờ chuyên gia duyệt → Đã duyệt → Ngừng sử dụng → Lưu trữ.

Chỉ nội dung đã được phê duyệt mới được sử dụng làm nguồn chuyên môn chính thức cho AI.

## FR-025 — Tìm kiếm kiến thức

Tìm kiếm theo:

- Lĩnh vực.
- Kỹ năng.
- Mục tiêu.
- Kỹ năng nền.
- Hoạt động.
- Giáo cụ.
- Nhu cầu hỗ trợ.
- Sở thích của trẻ.

Nghiên cứu các phương pháp ABA, ESDM/Denver, NDBI, TEACCH, AAC, VB và các phương pháp phù hợp khác.

Nội dung phải được biên soạn độc lập hoặc có quyền sử dụng hợp pháp.

---

# EPIC 04 — CHƯƠNG TRÌNH GIÁO DỤC CÁ NHÂN (IEP)

**Giai đoạn:** MVP.

## FR-030 — Đánh giá giáo dục đầu vào

- Chọn lĩnh vực đánh giá.
- Ghi nhận kỹ năng quan sát được.
- Ghi nhận mức hỗ trợ.
- Ghi nhận bằng chứng.
- Xác định điểm mạnh.
- Xác định nhu cầu ưu tiên.
- Lưu nhận xét chuyên môn.

## FR-031 — AI hỗ trợ xây dựng IEP

### Dữ liệu đầu vào

- Hồ sơ trẻ.
- Kết quả khám do phụ huynh cung cấp.
- Kết quả đánh giá giáo dục.
- Mong muốn gia đình.
- Thư viện mục tiêu đã kiểm định.
- Nguồn lực giáo dục hiện có.
- Dữ liệu quan sát trước đó.

### Kết quả đầu ra

- Mục tiêu dài hạn.
- Mục tiêu ngắn hạn.
- Hoạt động đề xuất.
- Phương pháp hỗ trợ.
- Tiêu chí đo lường.
- Lịch đánh giá.
- Nguồn tham khảo.
- Thông tin còn thiếu.
- Giải thích lý do đề xuất.

## FR-032 — Chỉnh sửa IEP

- Thêm/xóa mục tiêu.
- Chỉnh sửa mục tiêu.
- Thay đổi hoạt động.
- Thiết lập tiêu chí đạt.
- Phân công người phụ trách.
- Thiết lập lịch đánh giá.
- Thêm nhận xét chuyên môn.

## FR-033 — Phê duyệt chương trình

Trạng thái:

Bản nháp → Chờ duyệt → Đã duyệt → Đang áp dụng → Yêu cầu điều chỉnh → Lưu trữ.

Chỉ chương trình được phê duyệt mới có hiệu lực.

## FR-034 — Quản lý phiên bản

- Lưu phiên bản cũ.
- So sánh thay đổi.
- Lưu lịch sử phê duyệt.
- Ghi lý do điều chỉnh.
- Ngăn thay đổi trái phép.

## FR-035 — Vòng đời mục tiêu

Đề xuất → Đã duyệt → Đang thực hiện → Đang đánh giá → Đạt mục tiêu/Tạm dừng/Ngừng áp dụng.

Trạng thái đạt mục tiêu phải dựa trên tiêu chí đã xác định và đánh giá của người có thẩm quyền.

---

# EPIC 05 — QUẢN LÝ BUỔI HỌC

**Giai đoạn:** MVP.

## FR-040 — Lịch học hằng ngày

Giáo viên xem:

- Lịch hôm nay.
- Trẻ phụ trách.
- Thời gian học.
- Mục tiêu buổi học.
- Buổi học chưa ghi nhận kết quả.

## FR-041 — Không gian làm việc buổi học

Hiển thị:

- Thông tin trẻ.
- Giáo viên.
- Thời gian.
- Mục tiêu.
- Hoạt động.
- Kết quả quan sát.
- Ghi chú.
- Trạng thái hoàn thành.

## FR-042 — Nhập kết quả nhanh

Hỗ trợ:

- Số lần thực hiện.
- Thời lượng.
- Mức độ độc lập.
- Mức hỗ trợ.
- Kết quả mục tiêu.
- Chọn hoạt động.
- Ghi chú ngắn.
- Nhập bằng giọng nói.

## FR-043 — Lưu nháp và xác nhận

- Lưu nháp.
- Tiếp tục sau.
- Xem trước.
- Xác nhận.
- Chỉnh sửa có lịch sử.
- Ngăn lưu trùng lặp.

## FR-044 — Kiểm tra chất lượng dữ liệu

- Thiếu trường bắt buộc.
- Không xác định được mục tiêu.
- Dữ liệu mâu thuẫn.
- Có khả năng nhầm trẻ.
- Dữ liệu AI chưa được xác nhận.

---

# EPIC 06 — AI GHI CHÚ BẰNG GIỌNG NÓI

**Giai đoạn:** MVP — ưu tiên UX cao nhất.

## FR-050 — Ghi âm

- Ghi âm bằng điện thoại hoặc máy tính.
- Hiển thị trạng thái ghi âm.
- Dừng, hủy hoặc ghi lại.
- Xử lý lỗi quyền microphone.
- Xử lý lỗi mạng.
- Cho phép nhập thủ công thay thế.

## FR-051 — Chuyển giọng nói thành văn bản

- Hỗ trợ tiếng Việt.
- Hiển thị nội dung nhận dạng.
- Cho phép chỉnh sửa.
- Hiển thị lỗi xử lý rõ ràng.

## FR-052 — AI trích xuất dữ liệu có cấu trúc

Trích xuất:

- Trẻ và buổi học liên quan.
- Hoạt động.
- Mục tiêu giáo dục.
- Kỹ năng quan sát được.
- Số lần thực hiện.
- Thời lượng.
- Mức hỗ trợ.
- Bối cảnh.
- Điểm mạnh.
- Khó khăn.
- Ghi chú bổ sung.

Ví dụ giáo viên nói:

"Hôm nay bé chủ động yêu cầu đồ chơi 4 lần, có 2 lần cần cô gợi ý. Bé chơi luân phiên được khoảng 7 phút."

AI tạo dữ liệu có cấu trúc để giáo viên kiểm tra.

## FR-053 — Kiểm tra tính chính xác

- Không tự tạo số liệu.
- Không tự tạo mục tiêu không tồn tại.
- Phân biệt quan sát thực tế và suy luận.
- Đánh dấu thông tin chưa rõ.
- Kiểm tra schema đầu ra.
- Yêu cầu giáo viên xác nhận.
- Không tự ghi đè dữ liệu cũ.

## FR-054 — Màn hình xác nhận

Hiển thị đồng thời:

- Văn bản nhận dạng giọng nói.
- Dữ liệu AI trích xuất.
- Thông tin chưa chắc chắn.
- Mục tiêu liên quan.

Giáo viên có thể:

- Chỉnh sửa.
- Chấp nhận.
- Từ chối.
- Ghi âm lại.
- Lưu nháp.
- Xác nhận.

## FR-055 — Hiệu năng và trải nghiệm

Mục tiêu:

- Hoàn thành ghi chú thông thường trong khoảng 60 giây.
- Đo thời gian AI xử lý.
- Đo thời gian giáo viên chỉnh sửa.
- Theo dõi tỷ lệ trích xuất sai.

Không đánh đổi độ chính xác để đạt mục tiêu thời gian.

---

# EPIC 07 — THEO DÕI TIẾN BỘ

**Giai đoạn:** MVP.

## FR-060 — Đo lường theo mục tiêu

Hỗ trợ các loại chỉ số:

- Tần suất.
- Thời lượng.
- Tỷ lệ hoàn thành.
- Số bước thực hiện.
- Mức hỗ trợ.
- Mức độ độc lập.
- Quan sát định tính.

## FR-061 — Biểu đồ tiến bộ

- Dòng thời gian.
- Tiến độ từng mục tiêu.
- So sánh theo giai đoạn.
- Thay đổi mức hỗ trợ.
- Bằng chứng quan sát.
- Chỉ báo thiếu dữ liệu.

## FR-062 — Đánh giá hằng tuần

Tạo bản nháp gồm:

- Số buổi học.
- Mục tiêu đã thực hiện.
- Tiến bộ quan sát được.
- Khó khăn.
- Mức hỗ trợ cần thiết.
- Thay đổi đáng chú ý.
- Dữ liệu còn thiếu.
- Nội dung cần chuyên gia xem xét.

## FR-063 — Đánh giá hằng tháng

- Tiến bộ dài hạn.
- Trạng thái mục tiêu.
- Thay đổi chương trình.
- Tổng hợp trao đổi với phụ huynh.
- Nội dung cần tiếp tục quan sát.

## FR-064 — Phân loại nguồn dữ liệu

Phân biệt rõ:

- Quan sát đã được giáo viên xác nhận.
- Quan sát do phụ huynh cung cấp.
- Đánh giá của chuyên gia.
- Nội dung do AI phân tích hoặc suy luận.

---

# EPIC 08 — AI ĐỀ XUẤT ĐIỀU CHỈNH CHƯƠNG TRÌNH

**Giai đoạn:** Commercial V1.

## FR-070 — Phân tích tiến bộ

Phân tích xu hướng dựa trên dữ liệu đã xác nhận.

## FR-071 — Đề xuất giáo dục cá nhân hóa

AI có thể đề xuất:

- Tiếp tục hoạt động hiện tại.
- Điều chỉnh độ khó.
- Điều chỉnh mức hỗ trợ.
- Thay thế hoạt động.
- Xem xét mục tiêu.
- Thu thập thêm dữ liệu.

## FR-072 — Giải thích đề xuất

Mỗi đề xuất phải có:

- Dữ liệu làm căn cứ.
- Khoảng thời gian phân tích.
- Mục tiêu liên quan.
- Nguồn chuyên môn đã kiểm định.
- Giới hạn của đề xuất.
- Trạng thái xem xét.

## FR-073 — Quy tắc an toàn

- Không chẩn đoán.
- Không tự đưa ra kết luận y khoa.
- Không tự phê duyệt IEP.
- Không dự đoán chắc chắn khả năng phát triển.
- Không tạo bằng chứng không tồn tại.

## FR-074 — Cảnh báo cần xem xét

Tạo yêu cầu xem xét khi:

- Xuất hiện thay đổi đáng kể.
- Trẻ có dấu hiệu mất kỹ năng đã có.
- Dữ liệu mâu thuẫn.
- Mục tiêu quá hạn đánh giá.
- Có căn cứ để trao đổi về nhu cầu đánh giá lại.

Các vấn đề an toàn khẩn cấp phải có quy trình thông báo và xử lý bởi con người.

Cảnh báo không phải kết luận chẩn đoán.

---

# EPIC 09 — CỔNG THÔNG TIN PHỤ HUYNH

**Giai đoạn:** MVP.

## FR-080 — Trang chủ phụ huynh

Hiển thị:

- Hoạt động gần đây.
- Mục tiêu đang thực hiện được phép chia sẻ.
- Tiến bộ nổi bật.
- Báo cáo mới.
- Thông báo.

## FR-081 — Báo cáo tuần

- Tóm tắt dễ hiểu.
- Hoạt động đã thực hiện.
- Tiến bộ có bằng chứng.
- Nội dung cần tiếp tục hỗ trợ.
- Hoạt động tại nhà đã được duyệt.
- Nhận xét giáo viên.

## FR-082 — Phản hồi của phụ huynh

Phụ huynh có thể gửi:

- Quan sát tại nhà.
- Kết quả hoạt động.
- Câu hỏi.
- Phản hồi.
- Thay đổi đáng chú ý.

Phân biệt dữ liệu phụ huynh với dữ liệu giáo viên.

## FR-083 — Hoạt động tại nhà

- Hoạt động do chuyên gia phê duyệt.
- Hướng dẫn thực hiện.
- Dụng cụ cần thiết.
- Phản hồi kết quả nếu phụ huynh muốn cung cấp.

## FR-084 — Thông báo

- Báo cáo mới.
- Thay đổi lịch học.
- Phản hồi từ trung tâm.
- Đề nghị trao đổi với chuyên gia.

Tích hợp các kênh thông báo bên ngoài phải đáp ứng yêu cầu bảo mật và sự đồng ý phù hợp.

---

# EPIC 10 — QUẢN LÝ VẬN HÀNH TRUNG TÂM

**Giai đoạn:** Commercial V1.

## FR-090 — Quản lý nhân sự

- Hồ sơ nhân sự.
- Phân công.
- Thời gian làm việc.
- Lịch làm việc.

## FR-091 — Quản lý lớp và lịch học

- Lớp học.
- Buổi học cá nhân.
- Buổi học nhóm.
- Phân công giáo viên.
- Phân bổ phòng học.
- Lịch dạng calendar.

## FR-092 — Điểm danh

- Có mặt.
- Vắng mặt.
- Nghỉ có phép.
- Học bù.
- Lịch sử điểm danh.

## FR-093 — Học phí và thanh toán

- Gói học phí.
- Phí đăng ký.
- Kỳ thanh toán.
- Hóa đơn/biên nhận theo quy định áp dụng.
- Lịch sử thanh toán.
- Công nợ.
- Xuất dữ liệu.

## FR-094 — Báo cáo quản lý

- Số lượng học sinh.
- Mức sử dụng buổi học.
- Tỷ lệ hoàn thành báo cáo.
- Khối lượng công việc.
- Doanh thu.
- Công nợ.

## FR-095 — Nguyên tắc quản lý

Không sử dụng tiến bộ của trẻ làm căn cứ duy nhất để xếp hạng hoặc xử phạt giáo viên.

Dashboard phục vụ hỗ trợ vận hành và nâng cao chất lượng giáo dục, không phải giám sát quá mức.

---

# EPIC 11 — NỀN TẢNG KINH DOANH SAAS

**Giai đoạn:** Commercial V1.

## FR-100 — Quản lý gói dịch vụ

- Trial.
- Starter.
- Pro.
- Enterprise.
- Thay đổi gói.
- Hạn mức sử dụng.

## FR-101 — Quản lý chi phí AI

- Thời lượng xử lý giọng nói.
- Mức sử dụng LLM.
- Chi phí theo tổ chức.
- Cảnh báo ngân sách.
- Hạn mức.
- Rate limiting.

## FR-102 — Onboarding khách hàng

- Đăng ký tổ chức.
- Thiết lập chi nhánh.
- Mời nhân sự.
- Import học sinh.
- Thiết lập thư viện ban đầu.
- Checklist đào tạo.

## FR-103 — Quản lý hoạt động thương mại

- Tài khoản khách hàng.
- Trạng thái đăng ký.
- Lịch sử thanh toán.
- Yêu cầu hỗ trợ.
- Tỷ lệ duy trì.
- Tỷ lệ khách hàng ngừng sử dụng.

---

# EPIC 12 — BẢO MẬT VÀ ĐỘ TIN CẬY

**Giai đoạn:** Bắt buộc ngay từ MVP.

## FR-110 — Xác thực và phân quyền

- Xác thực an toàn.
- Kiểm tra quyền tại backend.
- Tenant isolation.
- Nguyên tắc quyền tối thiểu.

## FR-111 — Bảo vệ dữ liệu nhạy cảm

- Mã hóa khi truyền tải.
- Mã hóa dữ liệu lưu trữ phù hợp.
- Lưu trữ tài liệu an toàn.
- Kiểm soát truy cập file.
- Không đưa dữ liệu nhạy cảm vào URL công khai hoặc log không được bảo vệ.

## FR-112 — Quyền riêng tư và sự đồng ý

- Lưu hồ sơ đồng ý của người giám hộ.
- Quản lý mục đích xử lý dữ liệu.
- Yêu cầu truy cập dữ liệu.
- Xuất/xóa dữ liệu.
- Chính sách lưu trữ.
- Hồ sơ các bên xử lý dữ liệu bên ngoài.

## FR-113 — Quản trị dữ liệu AI

- Cấu hình AI provider.
- Giảm thiểu dữ liệu gửi đi.
- Ẩn thông tin nhận dạng khi phù hợp.
- Không sử dụng dữ liệu production trong test.
- Kiểm tra chính sách lưu trữ và xử lý dữ liệu của provider.

## FR-114 — Nhật ký kiểm toán

Ghi nhận:

- Truy cập hồ sơ nhạy cảm.
- Thay đổi IEP.
- Phê duyệt.
- Công bố báo cáo.
- Chuyển chi nhánh.
- Thay đổi quyền.

## FR-115 — Độ tin cậy hệ thống

- Backup.
- Restore.
- Giám sát lỗi.
- Retry background jobs.
- Xử lý idempotency.
- Duy trì chức năng cơ bản khi AI gặp lỗi.

## FR-116 — Kiểm định trước production

Trước khi sử dụng dữ liệu thật của trẻ, cần đánh giá độc lập các yêu cầu liên quan đến:

- Bảo mật.
- Quyền riêng tư.
- Pháp luật.
- An toàn chuyên môn.

Kiểm thử do AI tạo không thay thế trách nhiệm của con người.

---

# 5. YÊU CẦU UX/UI

## 5.1. Triết lý thiết kế

- Giao diện hiện đại, đơn giản, nhất quán.
- Ưu tiên hoàn thành công việc.
- Không tạo dashboard phức tạp không cần thiết.
- Thiết kế riêng theo từng vai trò.
- Không sao chép giao diện đối thủ.

## 5.2. Giao diện giáo viên

Menu chính:

1. Hôm nay.
2. Học sinh.
3. Ghi nhận buổi học.
4. Báo cáo.
5. Cá nhân.

Trang chủ ưu tiên công việc cần thực hiện trong ngày.

## 5.3. Giao diện chuyên gia

Menu chính:

1. Công việc chờ duyệt.
2. Học sinh.
3. Đánh giá.
4. Chương trình IEP.
5. Tiến bộ.
6. Thư viện.

## 5.4. Giao diện phụ huynh

Menu chính:

1. Con của tôi.
2. Tiến bộ.
3. Báo cáo.
4. Hoạt động tại nhà.
5. Trao đổi.

## 5.5. Giao diện quản lý

Menu chính:

1. Tổng quan.
2. Chi nhánh.
3. Học sinh.
4. Nhân sự.
5. Lịch học.
6. Chất lượng.
7. Tài chính.
8. Cài đặt.

## 5.6. Tiêu chuẩn sử dụng

- Responsive trên mobile và desktop.
- Điều hướng nhất quán.
- Độ tương phản và nhãn dễ đọc.
- Trạng thái loading, empty và error rõ ràng.
- Xác nhận thao tác xóa.
- Hạn chế nhập liệu bắt buộc.
- Tự động lưu nháp khi phù hợp.
- Ngăn gửi nhầm.
- Phân biệt bản nháp AI và thông tin đã duyệt.

## 5.7. Đánh giá UX

Đo:

- Tỷ lệ hoàn thành tác vụ.
- Thời gian thực hiện.
- Tỷ lệ lỗi.
- Công sức chỉnh sửa dữ liệu AI.
- Mức độ hài lòng.
- Tỷ lệ người dùng tự nguyện tiếp tục sử dụng.

---

# 6. KIẾN TRÚC KỸ THUẬT

Ưu tiên kiến trúc Modular Monolith.

## 6.1. Công nghệ tham khảo

Frontend:

- Next.js.
- TypeScript.
- Tailwind CSS.
- Thư viện UI hỗ trợ accessibility.
- Responsive PWA.

Backend:

- FastAPI hoặc backend TypeScript.
- Lựa chọn sau khi phân tích ưu/nhược điểm.

Database:

- PostgreSQL.

Lưu trữ:

- Object Storage tương thích S3.

Background processing:

- Job queue nhẹ, có khả năng lưu trạng thái và phục hồi.

AI:

- AI Provider Abstraction.
- Speech-to-Text.
- LLM.
- Structured Output.
- Retrieval từ thư viện chuyên môn.
- Rule-based Validation.
- Human Approval.

Infrastructure:

- Docker.
- CI/CD.
- Giám sát lỗi.
- Giám sát background jobs.
- Giám sát chi phí AI.
- Giám sát độ trễ.

Không triển khai microservices khi chưa có nhu cầu.

Không tự huấn luyện foundation model.

Không bổ sung hạ tầng phức tạp nếu chưa chứng minh được lợi ích.

## 6.2. Yêu cầu kiến trúc

- Tách biệt dữ liệu tenant.
- Ranh giới module rõ ràng.
- API có kiểu dữ liệu xác định.
- Schema validation.
- Background jobs có idempotency.
- Có thể thay đổi AI provider.
- Business logic có thể kiểm thử.
- Quản lý phiên bản chương trình.
- Phê duyệt có thể truy vết.
- Có khả năng xuất dữ liệu.

## 6.3. Quy trình xử lý AI

Giọng nói/Văn bản  
→ Chuyển giọng nói thành văn bản  
→ Trích xuất dữ liệu  
→ Kiểm tra schema  
→ Kiểm tra quy tắc nghiệp vụ  
→ Giáo viên xác nhận  
→ Lưu quan sát  
→ Tính toán tiến bộ  
→ Tạo báo cáo nháp  
→ Người có thẩm quyền phê duyệt  
→ Công bố cho phụ huynh.

Mọi bước phải có xử lý lỗi và nhật ký phù hợp.

---

# 7. THIẾT KẾ DATABASE

Các nhóm entity tham khảo:

## Tổ chức

- Organization
- Branch
- User
- Membership
- Role
- Permission

## Học sinh

- Student
- Guardian
- GuardianRelationship
- Enrollment
- DiagnosticDocument
- DevelopmentProfile

## Giáo dục

- SkillDomain
- SkillGoal
- Activity
- KnowledgeSource
- KnowledgeReview
- Assessment
- EducationPlan
- PlanVersion
- PlanGoal
- Approval

## Buổi học

- TeachingSession
- SessionGoal
- Observation
- Measurement
- Transcript
- ExtractionResult

## Tiến bộ

- GoalProgress
- WeeklyReview
- MonthlyReview
- Recommendation
- ReviewAlert

## Phụ huynh

- ParentReport
- HomeActivity
- ParentObservation
- Notification
- ConsentRecord

## Vận hành

- Class
- Schedule
- Attendance
- StaffAssignment
- TuitionPlan
- Invoice
- Payment

## SaaS

- Subscription
- UsageRecord
- AuditEvent
- BackgroundJob
- FeatureFlag

Claude phải thiết kế:

- ERD.
- Quan hệ dữ liệu.
- Migration strategy.
- Tenant-aware queries.
- Index.
- Vòng đời dữ liệu.
- Tính toàn vẹn lịch sử.
- Referential integrity.
- Backup và phục hồi.

Không bắt buộc tạo toàn bộ bảng ngay từ đầu. Chỉ triển khai theo feature đang thực hiện.

---

# 8. QUY TRÌNH PHÁT TRIỂN BẰNG SPEC-KIT

Sử dụng GitHub Spec-Kit và phương pháp Spec-Driven Development.

Không tự tạo lệnh không tồn tại hoặc giả định phiên bản cũ.

## 8.1. Kiểm tra ban đầu

Claude phải kiểm tra:

- Repository hiện tại.
- Git status.
- Phiên bản Spec-Kit.
- Các lệnh được hỗ trợ.
- Constitution hiện tại.
- Các specification đã có.
- Code đã triển khai.

Nếu repository trống, khởi tạo Spec-Kit theo tài liệu chính thức của phiên bản sử dụng.

## 8.2. Project Constitution

Xây dựng Constitution với các nguyên tắc:

1. An toàn của trẻ.
2. Bảo mật ngay từ thiết kế.
3. Con người phê duyệt.
4. Đề xuất dựa trên bằng chứng.
5. Ưu tiên trải nghiệm giáo viên.
6. Tách biệt dữ liệu tenant.
7. Kiểm thử trước đối với luồng quan trọng.
8. Kiến trúc đơn giản.
9. Khả năng truy vết.
10. Tối ưu chi phí.
11. Không tạo dữ liệu quan sát giả.
12. Phát triển tăng dần.

## 8.3. Quy trình cho từng feature

1. Specify — Đặc tả yêu cầu.
2. Clarify — Làm rõ yêu cầu.
3. Plan — Lập kế hoạch kỹ thuật.
4. Tasks — Phân chia nhiệm vụ.
5. Analyze — Kiểm tra tính nhất quán.
6. Implement — Triển khai.
7. Test — Kiểm thử.
8. Review — Rà soát.
9. Document — Cập nhật tài liệu.
10. Phê duyệt trước khi phát hành.

Sử dụng các lệnh thực tế được hỗ trợ bởi phiên bản Spec-Kit đang cài đặt.

Không đưa toàn bộ sản phẩm vào một specification khổng lồ.

## 8.4. Thứ tự feature đề xuất

- 001-foundation-auth-tenancy
- 002-student-profile
- 003-educational-goal-library
- 004-iep-management
- 005-teaching-sessions
- 006-voice-observation
- 007-progress-tracking
- 008-weekly-report
- 009-parent-portal
- 010-specialist-recommendations
- 011-multi-branch-operations
- 012-commercial-billing
- 013-saas-subscriptions

Mỗi feature phải có:

- User Stories.
- Functional Requirements.
- Acceptance Criteria.
- Edge Cases.
- Data Contracts.
- Security Requirements.
- Test Cases.
- Dependencies.
- Definition of Done.

## 8.5. Quy trình Git

- Bảo vệ nhánh main.
- Sử dụng feature branches.
- Commit nhỏ, dễ review.
- Migration có khả năng rollback khi phù hợp.
- Chạy test trước khi merge.
- Không commit thông tin bí mật.
- Không sửa feature không liên quan khi chưa được phê duyệt.

---

# 9. PHÁT TRIỂN VỚI AI AGENTS

Claude có thể sử dụng các agent chuyên biệt:

- Product Manager Agent.
- Business Analyst Agent.
- Architecture Agent.
- Frontend Agent.
- Backend Agent.
- AI Engineering Agent.
- QA Agent.
- Security Review Agent.
- Documentation Agent.

## Quy tắc phối hợp

- Tất cả agent sử dụng chung specification.
- Không tự ý thay đổi yêu cầu.
- Chỉ triển khai song song khi có ranh giới module rõ ràng.
- Thống nhất database contract trước khi triển khai song song.
- Bắt buộc có integration tests.
- Founder phê duyệt các thay đổi lớn về kiến trúc và phạm vi.
- Không tuyên bố test thành công nếu chưa thực sự chạy test.

---

# 10. LỘ TRÌNH PHÁT TRIỂN

## Release 0 — Nền tảng

- Repository.
- Spec-Kit.
- Constitution.
- Development environment.
- Authentication.
- Tenant foundation.
- CI.
- Testing framework.
- Security baseline.

## Release 1 — Quy trình giáo dục cốt lõi

- Hồ sơ trẻ.
- Thư viện mục tiêu.
- IEP cơ bản.
- Buổi học.
- Nhập quan sát thủ công.
- Theo dõi tiến bộ.
- Báo cáo tuần.

Release này phải hoạt động được khi chưa kết nối AI bên ngoài.

## Release 2 — AI giọng nói

- Ghi âm.
- Speech-to-Text.
- Structured Extraction.
- Giáo viên xác nhận.
- Theo dõi chi phí AI.
- Xử lý lỗi.

## Release 3 — Trải nghiệm phụ huynh

- Tài khoản phụ huynh.
- Báo cáo tuần.
- Biểu đồ tiến bộ.
- Phản hồi.
- Hoạt động tại nhà được duyệt.

## Release 4 — AI hỗ trợ chuyên môn

- AI đề xuất IEP.
- Phân tích tiến bộ.
- Đề xuất điều chỉnh.
- Cảnh báo cần xem xét.
- Phê duyệt chuyên môn.

## Release 5 — Quản lý thương mại

- Quản lý nhiều chi nhánh.
- Lịch học.
- Điểm danh.
- Nhân sự.
- Học phí.
- Gói dịch vụ.
- Thanh toán SaaS.

Mỗi release phải có khả năng sử dụng và kiểm thử độc lập trong phạm vi đã xác định.

---

# 11. KẾ HOẠCH THỬ NGHIỆM 7 CHI NHÁNH

## Giai đoạn 1 — Khảo sát

Phỏng vấn đại diện cả 7 chi nhánh.

Xác định:

- Quy trình chung.
- Khác biệt giữa các chi nhánh.
- Công cụ đang sử dụng.
- Mẫu biểu hiện tại.
- Khó khăn của giáo viên.
- Mong muốn của phụ huynh.
- Yêu cầu của quản lý.

## Giai đoạn 2 — Design Partner

Chọn một chi nhánh để kiểm tra UX chuyên sâu.

## Giai đoạn 3 — Pilot có kiểm soát

Chọn hai chi nhánh có đặc điểm vận hành khác nhau.

## Giai đoạn 4 — Mở rộng

Triển khai sang các chi nhánh còn lại sau khi đạt yêu cầu về:

- UX.
- Bảo mật.
- Độ ổn định.
- Chất lượng dữ liệu.

## Giai đoạn 5 — Kiểm chứng bên ngoài

Tìm tối thiểu ba trung tâm độc lập ngoài hệ thống người thân.

Không mặc định phản hồi từ 7 chi nhánh đại diện cho toàn thị trường.

---

# 12. KPI THỬ NGHIỆM

## Giáo viên

- Tối thiểu 80% buổi học có nhật ký được xác nhận.
- Giảm ít nhất 30% thời gian ghi chép.
- Đa số giáo viên tự nguyện muốn tiếp tục sử dụng.

## Phụ huynh

- Tối thiểu 50% phụ huynh tham gia mở báo cáo tuần.
- Báo cáo dễ hiểu và phản ánh chính xác dữ liệu.

## Chuyên gia

- Có thể truy vết chương trình đã duyệt.
- Có thể kiểm tra và từ chối đề xuất AI.
- Không có thay đổi chương trình trái phép.

## Độ tin cậy

- Không có sự cố rò rỉ dữ liệu giữa các trẻ hoặc tenant chưa được xử lý.
- Không công bố quan sát AI chưa xác nhận như sự thật.
- Các luồng quan trọng vượt qua acceptance testing.

## Kinh doanh

- Kiểm tra mức sẵn sàng trả phí từ 59.000–79.000đ/trẻ/tháng.
- Tìm kiếm cam kết trả phí thực tế.
- Kiểm chứng giá với các trung tâm độc lập.

Đây là các mục tiêu thử nghiệm, không phải kết quả được bảo đảm.

---

# 13. YÊU CẦU KINH DOANH

## 13.1. Quy trình tìm kiếm khách hàng

1. Xác định trung tâm mục tiêu.
2. Tiếp cận người quyết định.
3. Khảo sát nhu cầu.
4. Demo quy trình.
5. Cung cấp pilot giới hạn.
6. Đo hiệu quả.
7. Chuyển sang gói trả phí.
8. Phát triển kênh giới thiệu khách hàng.

## 13.2. Chỉ số kinh doanh

- Khách hàng tiềm năng.
- Cơ hội bán hàng đủ điều kiện.
- Số buổi demo.
- Số pilot.
- Tỷ lệ chuyển đổi sang trả phí.
- Trung tâm hoạt động.
- Số trẻ đang được quản lý.
- MRR.
- Tỷ lệ duy trì doanh thu.
- Churn.
- CAC.
- Chi phí AI trên mỗi trẻ.
- Chi phí hỗ trợ mỗi trung tâm.

## 13.3. Giới hạn tài chính

- Tổng vốn ban đầu dưới 100 triệu đồng.
- Founder trực tiếp thực hiện phần lớn công việc phát triển.
- Không tuyển nhân viên cố định trước khi kiểm chứng doanh thu.
- Duy trì quỹ dự phòng.
- Theo dõi chi phí thực tế hằng tháng.
- Tách chi phí sinh hoạt của founder khỏi ngân sách sản phẩm.
- Xác định yêu cầu pháp nhân, hợp đồng và hóa đơn trước khi thương mại hóa.

Không coi việc sử dụng của người thân là bằng chứng đầy đủ về nhu cầu thị trường.

---

# 14. YÊU CẦU KIỂM THỬ

## 14.1. Kiểm thử chức năng

- Unit tests.
- Integration tests.
- End-to-end tests.
- Permission tests.
- Workflow tests.

## 14.2. Kiểm thử AI

- Độ chính xác trích xuất.
- Thiếu thông tin.
- Quan sát mâu thuẫn.
- Ghép sai mục tiêu.
- AI tự tạo số liệu.
- Các biến thể giọng nói tiếng Việt.
- Provider timeout.
- Structured Output không hợp lệ.
- Retry.
- Quy trình chỉnh sửa của giáo viên.

## 14.3. Kiểm thử bảo mật

- Truy cập trái phép giữa các tenant.
- Truy cập trái phép giữa các chi nhánh.
- Quyền truy cập file.
- Leo thang đặc quyền.
- Thay đổi IEP trái phép.
- Dữ liệu nhạy cảm trong log.
- Quyền xuất dữ liệu.

## 14.4. Kiểm thử UX

- Trải nghiệm mobile.
- Mạng chậm.
- Từ chối quyền microphone.
- Biểu mẫu dài.
- Empty states.
- Khôi phục sau lỗi.
- Accessibility.

## 14.5. Kiểm thử độ tin cậy

- Database restore.
- Job retry.
- Ngăn dữ liệu trùng lặp.
- AI lỗi một phần.
- Deployment rollback.

---

# 15. DEFINITION OF DONE

Một feature chỉ được coi là hoàn thành khi:

1. Specification đã được phê duyệt.
2. Acceptance Criteria đã được triển khai.
3. Các test liên quan đã chạy thành công.
4. Phân quyền đã được kiểm tra.
5. Các trường hợp lỗi đã được xử lý.
6. UI responsive.
7. Tính toàn vẹn dữ liệu đã được kiểm tra.
8. Tài liệu đã được cập nhật.
9. Giới hạn và vấn đề còn tồn tại đã được ghi nhận.
10. Feature đã được demo bằng dữ liệu giả lập.

Không đánh dấu hoàn thành chỉ vì đã tạo code.

---

# 16. TÀI LIỆU BÀN GIAO

Ưu tiên tài liệu ngắn gọn, hữu ích và tránh trùng lặp.

## Tài liệu sản phẩm

- Product Vision.
- Master Requirements.
- MVP Scope.
- User Journeys.
- UX Design.
- Business Assumptions.

## Tài liệu Spec-Kit

- Constitution.
- Feature Specifications.
- Implementation Plans.
- Task Lists.
- Clarification Records.

## Tài liệu kỹ thuật

- Architecture.
- ERD.
- API Contracts.
- AI Contracts.
- Test Suite.
- Deployment Guide.
- Operational Runbook.

## Tài liệu Pilot

- Bộ câu hỏi phỏng vấn.
- Dữ liệu baseline.
- Nhật ký phản hồi.
- KPI Dashboard.
- Báo cáo Go/No-Go.

---

# 17. CHỈ THỊ THỰC HIỆN ĐẦU TIÊN CHO CLAUDE CODE

Bắt đầu bằng việc kiểm tra repository và môi trường phát triển.

Sau đó thực hiện:

1. Kiểm tra phiên bản Spec-Kit và các lệnh được hỗ trợ.
2. Kiểm tra file hiện tại và Git status.
3. Tạo hoặc cập nhật Constitution.
4. Chuyển Master Requirements thành Product Backlog có khả năng truy vết.
5. Xác định các yêu cầu nghiệp vụ và chuyên môn chưa rõ.
6. Xác định phạm vi Release 1 hoàn chỉnh ở mức tối thiểu.
7. Thiết kế UX cho giáo viên, chuyên gia, phụ huynh và quản lý.
8. Đề xuất kiến trúc và ranh giới database.
9. Ước tính chi phí và dependency.
10. Chuẩn bị specification đầu tiên.

Không triển khai hàng loạt trước khi phạm vi và kiến trúc ban đầu được phê duyệt.

Không yêu cầu founder phê duyệt các chi tiết triển khai nhỏ không ảnh hưởng đến quyết định quan trọng.

Chỉ yêu cầu phê duyệt đối với thay đổi ảnh hưởng đến:

- Phạm vi sản phẩm.
- Kiến trúc.
- Bảo mật và quyền riêng tư.
- Đề xuất giáo dục.
- Tích hợp bên ngoài.
- Ngân sách.
- Triển khai production.

**Mục tiêu cuối cùng:** Xây dựng một nền tảng SaaS giáo dục đặc biệt có đầy đủ chức năng cần thiết, dễ sử dụng, an toàn, có khả năng thương mại hóa và mở rộng, với lộ trình phát hành rõ ràng và từng feature có thể kiểm thử độc lập.