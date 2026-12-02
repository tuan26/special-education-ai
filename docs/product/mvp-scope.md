# Phạm vi MVP có thể sử dụng thực tế

**Phiên bản:** 0.2 — 2026-12-01 · Trạng thái: **D-03 đã duyệt** (MVP = R0–R3, phân biệt bắt buộc để pilot / có thể trì hoãn, không phát triển tất cả cùng lúc). Phân loại ở §2a đang chờ founder xác nhận.

## 1. Định nghĩa

| Mốc | Gồm | Ai dùng | Điều kiện dữ liệu |
|---|---|---|---|
| **Demo nội bộ** | R0 | Founder | Chỉ dữ liệu giả lập |
| **Release 1 tối thiểu hoàn chỉnh** | R0 + R1 | 1 chi nhánh design partner (giáo viên, chuyên gia, quản lý) | Kiểm thử UX bằng dữ liệu giả lập; dùng thật **chỉ sau** khi qua cổng FR-116 (§4) và có hồ sơ đồng ý |
| **MVP thử nghiệm** | R0 + R1 + R2 + R3 | Pilot 2 chi nhánh (giáo viên, chuyên gia, quản lý, phụ huynh) | Dữ liệu thật sau cổng FR-116 |
| Commercial V1 | + R4 + R5 | 7 chi nhánh + ≥ 3 trung tâm độc lập | Hợp đồng thương mại |

**Định hướng (D-28):** MVP là mốc pilot đầu tiên của một **sản phẩm thương mại đầy đủ**, không phải đích đến. Chức năng chưa nằm trong MVP vẫn ở backlog với dependency rõ ràng và được triển khai ở các release sau.

Lý do MVP gồm R2 và R3: Master Requirements xếp EPIC 06 (giọng nói) và EPIC 09 (phụ huynh) vào MVP,
và giá trị cốt lõi "60 giây ghi chú → … → báo cáo hữu ích cho phụ huynh" cần cả hai.

## 2a. Phân loại: bắt buộc để pilot / có thể trì hoãn (D-03)

Nguyên tắc: các release triển khai **tuần tự**. Trong mỗi release, nhóm "Bắt buộc" làm trước. Nhóm "Trì hoãn
được" chỉ làm khi nhóm bắt buộc đã đạt Definition of Done **và** pilot cho thấy cần thiết. Nếu không,
chuyển sang release sau. Không có chức năng nào bị loại khỏi backlog.

| Release | Bắt buộc để pilot | Có thể trì hoãn (không chặn pilot) |
|---|---|---|
| R0 (001) | Tổ chức, chi nhánh, mời/kích hoạt (email + tên đăng nhập), phân quyền 3 phạm vi, MFA cho vai trò quản trị, hết hạn/thu hồi phiên, tách biệt tenant mọi kênh, audit, backup/restore, khung UI theo vai trò | Logo tổ chức (FR-016a cảnh báo thiết bị mới và FR-039 xuất CSV/XLSX là bắt buộc theo spec 001) |
| R1 (002) | Hồ sơ cơ bản, người giám hộ, **hồ sơ đồng ý**, phân công trẻ, hồ sơ khám + xác minh, hồ sơ phát triển, audit truy cập | Import Excel nâng cao (ánh xạ cột tự do; giữ import theo mẫu cố định); chuyển chi nhánh (làm khi có nhu cầu thật); dòng thời gian đầy đủ |
| R1 (003) | Cấu trúc phân cấp, thư viện mục tiêu + hoạt động, quy trình kiểm định, tìm kiếm theo lĩnh vực/kỹ năng | Thư viện riêng nâng cao (chia sẻ có phân quyền chi tiết); tìm kiếm theo đủ 8 tiêu chí |
| R1 (004) | Đánh giá đầu vào, IEP thủ công, tiêu chí đo, phê duyệt, phiên bản bất biến | So sánh phiên bản dạng trực quan (giữ danh sách thay đổi); gợi ý mục tiêu theo quy tắc; nhắc đánh giá quá hạn |
| R1 (005) | Lịch lặp tối thiểu, "Hôm nay", nhập nhanh, lưu nháp **offline**, xác nhận, chống trùng, kiểm tra dữ liệu, "Báo sự việc" | Tỷ lệ hoàn thành nhật ký cho quản lý; trạng thái buổi chi tiết |
| R1 (007) | Tiến bộ theo mục tiêu, nhãn nguồn dữ liệu, truy về buổi gốc | So sánh giai đoạn, chỉ báo thiếu dữ liệu nâng cao |
| R1 (008) | Nháp đánh giá tuần theo quy tắc, chuyên gia duyệt, xuất PDF | Đánh giá tháng (làm sau khi đánh giá tuần ổn định) |
| R2 (006) | Ghi âm, STT, trích xuất, màn hình xác nhận, giảm thiểu dữ liệu, quota + đo chi phí, eval, nhập thủ công thay thế | Đo thời gian chỉnh sửa chi tiết; ghi âm khi offline rồi xử lý sau |
| R3 (009, 014 — 014 chờ D-02) | Kích hoạt phụ huynh (không bắt buộc email), báo cáo đã duyệt, tiến bộ đơn giản, thông báo trong ứng dụng, rút đồng ý, yêu cầu xuất/xóa | Hoạt động tại nhà có phản hồi; phụ huynh gửi quan sát/ghi âm; Web Push; tải hồ sơ khám từ phụ huynh |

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
| Yêu cầu xuất/xóa dữ liệu tự phục vụ | R3 (014 — chờ D-02) | R1–R2 xử lý thủ công theo runbook |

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

Bắt buộc hoàn thành **tất cả** trước khi nhập dữ liệu thật đầu tiên (D-21 đã duyệt — trước đó chỉ dùng dữ liệu giả lập; việc dùng dữ liệu đã ẩn danh còn chờ D-25):

- [ ] Đánh giá pháp lý bảo vệ dữ liệu cá nhân (bao gồm dữ liệu trẻ em, chuyển dữ liệu ra nước ngoài nếu có) — NB-03.
- [ ] Bảng đánh giá vị trí lưu trữ và luồng dữ liệu hoàn tất và được ký duyệt — `docs/legal/data-residency-assessment.md` (D-05).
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
