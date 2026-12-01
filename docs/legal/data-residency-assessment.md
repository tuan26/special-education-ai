# Đánh giá vị trí lưu trữ và luồng dữ liệu (D-05)

**Ngày:** 2026-12-01
**Trạng thái:** BẢN NHÁP KỸ THUẬT. Tài liệu này **không phải ý kiến pháp lý**. Đây là đầu vào cho đánh giá
pháp lý NB-03. Tài liệu phải được luật sư hoàn thiện và founder ký duyệt trước khi đưa dữ liệu trẻ thật
vào hệ thống (D-21, FR-116).

Quyết định D-05 đã duyệt: **ưu tiên** cloud tại Việt Nam, nhưng chưa phải kết luận pháp lý.

## 1. Câu hỏi cần luật sư trả lời

1. Văn bản pháp luật nào đang có hiệu lực và áp dụng cho dữ liệu của dự án, gồm dữ liệu trẻ em, dữ liệu
   sức khỏe/chẩn đoán và giọng nói? Phạm vi rà soát gồm quy định về bảo vệ dữ liệu cá nhân như Nghị định
   13/2023/NĐ-CP, các văn bản thay thế hoặc bổ sung nó, và quy định về an ninh mạng. Luật sư xác nhận văn
   bản nào còn hiệu lực.
2. Ai là bên kiểm soát dữ liệu, ai là bên xử lý dữ liệu? (Trung tâm, công ty phần mềm, các nhà cung cấp hạ tầng/AI.)
3. Điều kiện hợp lệ của sự đồng ý: người giám hộ, độ tuổi trẻ, hình thức đồng ý, nội dung bắt buộc, rút đồng ý.
4. Hồ sơ/thủ tục bắt buộc nào (đánh giá tác động xử lý dữ liệu, thông báo cơ quan quản lý, …) phải có
   trước khi xử lý? Áp dụng cho bên nào?
5. Gửi dữ liệu tới nhà cung cấp ở nước ngoài (STT, LLM, giám sát lỗi, email) có phải là chuyển dữ liệu
   xuyên biên giới không? Nếu có, cần thủ tục gì? Ẩn danh hoặc giảm thiểu dữ liệu có làm thay đổi kết luận không?
6. Có yêu cầu lưu trữ dữ liệu tại Việt Nam với loại hình doanh nghiệp và dịch vụ này không?
7. Thời hạn lưu trữ và nghĩa vụ xóa dữ liệu khi trẻ nghỉ học hoặc trung tâm ngừng dùng dịch vụ.
8. Hợp đồng mẫu cần có: với trung tâm (DPA), với nhà cung cấp, điều khoản sử dụng, chính sách quyền riêng tư.

## 2. Danh mục luồng dữ liệu và bên xử lý

Cột "Xuyên biên giới?" ghi theo thiết kế dự kiến. Cột "Nghĩa vụ pháp lý" **để trống chờ luật sư**.

| # | Thành phần | Dữ liệu | Có dữ liệu trẻ? | Phương án vị trí | Xuyên biên giới? | Giảm thiểu | Nghĩa vụ pháp lý | Trạng thái |
|---|---|---|---|---|---|---|---|---|
| 1 | Database production | Toàn bộ dữ liệu nghiệp vụ | Có | Cloud tại Việt Nam (ưu tiên) | Không (nếu chọn VN) | Mã hóa lưu trữ, RLS (đề xuất, chờ D-15) | _chờ_ | Chờ báo giá ≥ 2 nhà cung cấp |
| 2 | Object storage (hồ sơ khám, PDF, âm thanh) | Tệp nhạy cảm | Có | Cùng nhà cung cấp/vùng với DB | Không | Mã hóa, URL ký ngắn hạn | _chờ_ | Chờ báo giá |
| 3 | Backup | Bản sao DB và tệp | Có | Vùng hoặc nhà cung cấp khác **tại Việt Nam** | Không | Mã hóa phía client trước khi tải lên | _chờ_ | Chờ báo giá |
| 4 | Staging/dev | Chỉ dữ liệu giả lập | Không | Bất kỳ | Không áp dụng | Cấm dữ liệu thật | Không áp dụng | Đã quy định trong Hiến chương |
| 5 | Email giao dịch | Email, tên người dùng, liên kết | Không (cấm nội dung về trẻ) | Nhà cung cấp email (thường ở nước ngoài) | **Có thể** | Chỉ gửi "Bạn có thông báo mới" | _chờ_ | Chọn ở plan 001 |
| 6 | Giám sát lỗi | Stack trace, metadata | Không (lọc PII bắt buộc) | Tự host tại VN hoặc dịch vụ ngoài | **Có thể** | Danh sách trắng trường, lọc PII | _chờ_ | D-19 Pending |
| 7 | STT (R2) | Âm thanh giọng giáo viên mô tả buổi học | **Có** (mô tả về trẻ) | Nhà cung cấp VN hoặc quốc tế (thực nghiệm E1) | **Có, nếu quốc tế** | Không gửi tên trẻ; xóa audio ở nhà cung cấp; cắt khoảng lặng | _chờ_ | Chờ E1 + pháp lý |
| 8 | LLM (R2, R4) | Transcript, mã + mô tả mục tiêu | **Có** (đã giảm thiểu) | Nhà cung cấp quốc tế (thực nghiệm E2) | **Có** | Thay tên trẻ bằng nhãn; không gửi chẩn đoán, ngày sinh, thông tin gia đình; kiểm tra chính sách lưu giữ dữ liệu của nhà cung cấp | _chờ_ | Chờ E2 + pháp lý |
| 9 | Thông báo đẩy (Web Push, R3) | Nội dung thông báo | Không (chỉ thông báo chung) | Dịch vụ push của trình duyệt | Có | Không chứa dữ liệu trẻ | _chờ_ | R3 |
| 10 | Kênh Zalo/SMS (R5) | Số điện thoại, nội dung | Có thể | Nhà cung cấp VN | Không | Theo đồng ý | _chờ_ | D-10 Pending |
| 11 | CI/CD, repository | Mã nguồn | Không | GitHub | Có | Cấm dữ liệu thật và secret trong repo | Không áp dụng | Đã quy định |

## 3. Tiêu chí chọn nhà cung cấp cloud tại Việt Nam

| Tiêu chí | Nhà cung cấp 1 | Nhà cung cấp 2 | Nhà cung cấp 3 |
|---|---|---|---|
| Trung tâm dữ liệu tại VN, vùng/AZ | | | |
| PostgreSQL managed hoặc VM, phiên bản | | | |
| Object storage tương thích S3, mã hóa | | | |
| Backup khác vùng/khác nhà cung cấp | | | |
| Chứng chỉ bảo mật (ISO 27001…) | | | |
| Hợp đồng xử lý dữ liệu (DPA) | | | |
| Giá VM 4 vCPU/8 GB, DB, 200 GB storage/tháng | | | |
| SLA, hỗ trợ kỹ thuật | | | |
| Khả năng xuất dữ liệu/rời nhà cung cấp | | | |

## 4. Điều kiện hoàn thành

- [ ] Luật sư trả lời mục 1 và điền cột "Nghĩa vụ pháp lý" ở mục 2.
- [ ] Chọn nhà cung cấp cloud theo mục 3, có hợp đồng xử lý dữ liệu.
- [ ] Quyết định cho dòng 7 và 8 (STT, LLM) dựa trên E1, E2 và ý kiến pháp lý.
- [ ] Founder ký duyệt. Cập nhật D-05 sang "Đã duyệt — kết luận pháp lý".
