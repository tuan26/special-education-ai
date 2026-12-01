# Phạm vi MVP có thể sử dụng thực tế

**Phiên bản:** 0.1 — 2026-12-01 · Trạng thái: **chờ founder phê duyệt (D-03)**

## 1. Định nghĩa

| Mốc | Gồm | Ai dùng | Điều kiện dữ liệu |
|---|---|---|---|
| **Demo nội bộ** | R0 | Founder | Chỉ dữ liệu giả lập |
| **Release 1 tối thiểu hoàn chỉnh** | R0 + R1 | 1 chi nhánh design partner (giáo viên, chuyên gia, quản lý) | Kiểm thử UX bằng dữ liệu giả lập; dùng thật **chỉ sau** khi qua cổng FR-116 (§4) và có hồ sơ đồng ý |
| **MVP thử nghiệm** | R0 + R1 + R2 + R3 | Pilot 2 chi nhánh (giáo viên, chuyên gia, quản lý, phụ huynh) | Dữ liệu thật sau cổng FR-116 |
| Commercial V1 | + R4 + R5 | 7 chi nhánh + ≥ 3 trung tâm độc lập | Hợp đồng thương mại |

Lý do MVP gồm R2 và R3: Master Requirements xếp EPIC 06 (giọng nói) và EPIC 09 (phụ huynh) vào MVP,
và giá trị cốt lõi "60 giây ghi chú → … → báo cáo hữu ích cho phụ huynh" cần cả hai.

## 2. Release 1 — phạm vi tối thiểu hoàn chỉnh

Mục tiêu: **một vòng khép kín không cần AI** — chuyên gia lập và duyệt IEP, giáo viên ghi nhận buổi
học trên điện thoại trong ≤ 2 phút, hệ thống tính tiến bộ, chuyên gia duyệt báo cáo tuần và in/gửi
cho phụ huynh.

### Có trong R1
- Tổ chức, chi nhánh, tài khoản, phân quyền 3 phạm vi, audit (001).
- Hồ sơ trẻ, người giám hộ, hồ sơ khám (tải lên + xác minh), hồ sơ phát triển, **hồ sơ đồng ý**, import Excel (002).
- Thư viện mục tiêu/hoạt động có kiểm định + tìm kiếm theo bộ lọc (003).
- Đánh giá đầu vào, IEP thủ công + gợi ý theo quy tắc, phê duyệt, phiên bản (004).
- Lịch buổi học cá nhân lặp lại, màn hình "Hôm nay", nhập nhanh, lưu nháp offline, kiểm tra dữ liệu (005).
- Biểu đồ tiến bộ theo mục tiêu, nhãn nguồn dữ liệu (007).
- Đánh giá tuần/tháng nháp theo quy tắc, báo cáo phụ huynh duyệt + xuất PDF (008).

### Không có trong R1 (và lý do)
| Hạng mục | Chuyển tới | Lý do |
|---|---|---|
| Ghi chú giọng nói, STT, trích xuất AI | R2 (006) | R1 phải chạy không AI; cần quản trị dữ liệu AI + pháp lý trước |
| AI nháp IEP (FR-031), đề xuất, cảnh báo AI | R4 (010) | Cần dữ liệu đã xác nhận tích lũy + thư viện đã duyệt; lộ trình mục 10 |
| Tài khoản phụ huynh, công bố báo cáo trực tuyến | R3 (009) | Cổng phụ huynh có rủi ro quyền riêng tư cao hơn; R1 gửi PDF qua kênh hiện có của trung tâm |
| Lịch đầy đủ (lớp, phòng, nhóm), điểm danh, nhân sự | R5 (011) | Thuộc Commercial V1; R1 chỉ cần lịch tối thiểu để có "Hôm nay" |
| Học phí, gói SaaS, tự đăng ký | R5 (012, 013) | Thuộc Commercial V1; trung tâm đang có công cụ học phí riêng |
| Yêu cầu xuất/xóa dữ liệu tự phục vụ | R3 (014) | R1–R2 xử lý thủ công theo runbook |

### Tiêu chí chấp nhận R1

Tiêu chí 1, 3, 4 đo bằng **dữ liệu giả lập** trong buổi kiểm thử UX có kịch bản; tiêu chí 2 và 5 đo
trên sử dụng thật tại design partner, **sau khi qua cổng FR-116**.

1. Giáo viên ghi nhận một buổi học thông thường (3 mục tiêu) trên điện thoại trong ≤ 2 phút, không cần hướng dẫn sau buổi đào tạo đầu tiên.
2. ≥ 80% buổi học trong 2 tuần thử có nhật ký được xác nhận (KPI mục 12).
3. Chuyên gia tạo và duyệt một IEP 5 mục tiêu từ thư viện trong ≤ 30 phút.
4. 0 sự cố truy cập chéo tenant/chi nhánh/trẻ trong test tự động và kiểm thử thủ công.
5. Báo cáo tuần chỉ chứa dữ liệu đã xác nhận, mỗi con số truy về được buổi học gốc.

## 3. Release 2 & 3 — hoàn tất MVP thử nghiệm

- **R2:** ghi âm → STT → trích xuất → màn hình xác nhận; đo thời gian; hạn mức chi phí AI; eval tiếng Việt bằng dữ liệu giả lập. Mục tiêu: ghi chú thông thường ~60 giây, **không đánh đổi độ chính xác**.
- **R3:** phụ huynh nhận lời mời, xem báo cáo đã duyệt, tiến bộ, hoạt động tại nhà, gửi quan sát; thông báo trong ứng dụng; quyền dữ liệu (014). Mục tiêu: ≥ 50% phụ huynh mở báo cáo tuần.

## 4. Cổng FR-116 — trước khi dùng dữ liệu thật của trẻ

Bắt buộc hoàn thành **tất cả** trước khi nhập dữ liệu thật đầu tiên:

- [ ] Đánh giá pháp lý bảo vệ dữ liệu cá nhân (bao gồm dữ liệu trẻ em, chuyển dữ liệu ra nước ngoài nếu có) — NB-03.
- [ ] Mẫu văn bản đồng ý của người giám hộ được duyệt; hệ thống ghi nhận đồng ý hoạt động.
- [ ] Rà soát bảo mật độc lập (tenant isolation, phân quyền, file, log) — NB-04.
- [ ] Backup + restore đã thử thành công trên môi trường production.
- [ ] Chuyên gia giáo dục đặc biệt rà soát an toàn chuyên môn của nội dung thư viện được dùng.
- [ ] Với R2: hợp đồng/điều khoản xử lý dữ liệu của AI provider đã được kiểm tra; cấu hình giảm thiểu dữ liệu bật.

## 5. Lộ trình gợi ý (founder + AI agents, bán thời gian/toàn thời gian cần xác nhận — D-14)

| Giai đoạn | Thời lượng ước tính (toàn thời gian) | Song song ngoài phần mềm |
|---|---|---|
| R0 | 3–4 tuần | Phỏng vấn 7 chi nhánh (NB-01) |
| R1 | 8–10 tuần | Biên soạn thư viện (NB-02), pháp lý (NB-03), rà soát bảo mật R0–R1 (NB-04) → cổng FR-116 → design partner dùng thật |
| R2 | 4–5 tuần | Thu thập mẫu giọng nói giả lập để eval |
| R3 | 4–5 tuần | Rà soát bảo mật bổ sung cho phần mới (AI, cổng phụ huynh) → pilot 2 chi nhánh |

Ước tính mang tính tham khảo, sẽ hiệu chỉnh sau R0 dựa trên tốc độ thực tế.
