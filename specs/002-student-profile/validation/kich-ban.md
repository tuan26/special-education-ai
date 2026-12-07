# Kịch bản kiểm thử UX 7 chi nhánh — 002 Hồ sơ trẻ

**Task:** T165 · **Ngày:** 2026-12-07 · **Trạng thái:** sẵn sàng dùng, chưa chạy với người thật
**Dùng cùng:** [`docs/ux/7-branch-feedback-kit.md`](../../../docs/ux/7-branch-feedback-kit.md), gọi tắt là "bộ kit".
Phiếu ghi ở [`phieu-ghi.md`](phieu-ghi.md).

Tài liệu này chỉ ghi phần riêng của 002: chuẩn bị, dữ liệu và từng nhiệm vụ. Phần chung **không chép lại** ở đây, gồm:

- quy tắc dữ liệu (bộ kit §2);
- bộ câu hỏi theo vai trò (bộ kit §3);
- cách đo (bộ kit §4, "Đo cho mỗi nhiệm vụ");
- cách tổng hợp vào backlog (bộ kit §1.4, §5.3).

## 1. Chuẩn bị

### 1.1. Môi trường

- Môi trường staging hoặc demo. **Không dùng production.** Dữ liệu là seed giả lập: `pnpm db:seed:synthetic` tạo tổ chức "Trung tâm Sao Mai (giả lập)" gồm 7 chi nhánh, khoảng 140 trẻ, mọi trẻ có `is_synthetic = true`.
- Bật module `students` cho tổ chức. Hiện seed **chưa** bật module này (khoảng trống (a) trong `acceptance-report.md`). Nếu chưa bật, mục "Học sinh" không hiện trên menu và mọi nhiệm vụ đều không làm được.
- Mỗi buổi cần reset dữ liệu: chạy lại seed, hoặc dùng một bản sao DB riêng cho từng buổi, để các người thử không thấy trẻ do người trước tạo.
- Thiết bị: điện thoại Android tầm trung của chính người thử, màn hình khoảng 360 px, mạng 4G hoặc Wi-Fi của chi nhánh. Mang thêm một máy dự phòng đã đăng nhập sẵn. N3 làm trên máy tính.
- Tài khoản: dùng tài khoản seed theo vai trò, đăng nhập trước buổi. Chủ TT và quản lý chi nhánh phải thiết lập MFA ngay ở lần đăng nhập đầu, nên làm việc này trước để không tính vào thời gian.

| Vai trò | Tài khoản seed (mẫu CN1, đổi `cn1` thành `cnX`) |
|---|---|
| Chủ TT | `chu.saomai@example.test` |
| Quản lý CN | `quanly.cn1.saomai@example.test` |
| Chuyên gia | `chuyengia.cn1.saomai@example.test` |
| Giáo viên | `giaovien.cn1.saomai@example.test` |
| Hành chính | `hanhchinh.cn1.saomai@example.test` |
| Phụ huynh (chỉ khi thử N7) | `phuhuynh.cn1.saomai@example.test` |

Mật khẩu seed nằm trong tài liệu seed. **Không** ghi mật khẩu lên phiếu hoặc ảnh chụp.

### 1.2. Dữ liệu đưa cho người thử

- **Thẻ dữ liệu giả lập in sẵn**, mỗi người một thẻ, có nhãn "GIẢ LẬP". Thẻ ghi họ tên trẻ, ngày sinh, giới tính, chi nhánh, một người giám hộ (họ tên, quan hệ, SĐT dạng `09xx xxx xxx` không có thật) và một tệp PDF mẫu cho N6. Người thử **không** dùng tên học sinh hay phụ huynh thật (bộ kit §2.2).
- **N3:** dùng 3 tệp giả lập do `apps/api/tests/fixtures/imports/build.ts` sinh ra. Mỗi tệp có 150 dòng: 10 dòng lỗi, 6 dòng trùng với hồ sơ đã có, 3 cặp trùng trong tệp. Ba tệp gồm 2 tệp `.xlsx` và 1 tệp `.csv`, với tiêu đề cột và định dạng ngày khác nhau. Xuất các tệp ra máy dùng cho buổi kiểm thử trước khi bắt đầu; tên trẻ trong tệp đều có hậu tố "(GIẢ LẬP)".
  Cần lưu ý hai điểm:
  - Cột chi nhánh trong tệp ghi "Chi nhánh 1" và "Chi nhánh 2", nhưng seed dùng tên khác. Đổi cột này thành tên chi nhánh của seed.
  - 6 hồ sơ `EXISTING_PROFILES` không có sẵn trong seed. Phải tạo trước buổi thử, nếu không thì sẽ không có trùng với hồ sơ đã có.
- **N2:** trước buổi, phân công cho giáo viên và chuyên gia 2–3 trẻ đã có lưu ý an toàn, sở thích, điểm mạnh và nhu cầu hỗ trợ. Seed đã có các trẻ như vậy.

### 1.3. Vai trò trong buổi

Mỗi buổi có một người điều phối và một người quan sát. Người quan sát bấm giờ và đếm thao tác theo bộ kit §4. Mỗi người thử làm tối đa 4 nhiệm vụ, trong khoảng 30–40 phút, sau đó trả lời câu hỏi theo vai trò ở bộ kit §3.

## 2. Nhiệm vụ

Lời dặn giống nhau cho mọi nhiệm vụ: "Anh/chị làm như đang làm thật. Nói to điều mình đang nghĩ. Tôi sẽ không gợi ý." Bắt đầu bấm giờ khi người thử nghe xong lời giao việc và chạm vào màn hình lần đầu.

N1–N4 trùng với bộ kit §4. N5–N7 là phần bổ sung của 002.

### N1 — Tạo hồ sơ trẻ kèm một người giám hộ (SC-001)

- **Vai trò:** quản lý CN, hành chính. **Thiết bị:** điện thoại.
- **Giao việc:** "Trung tâm vừa nhận một bé mới theo thẻ này. Hãy tạo hồ sơ cho bé, kèm một người giám hộ."
- **Xong khi:** thấy trang trẻ có mã học sinh và trạng thái "Đang tiếp nhận".
- **Mục tiêu:** ≤ 3 phút, không cần trợ giúp.
- **Quan sát thêm:**
  - Người thử có hiểu 4 trường bắt buộc không.
  - Khi gặp cảnh báo trùng (thẻ thứ 2 ghi tên giống một trẻ seed nhưng khác dấu), người thử có hiểu và chọn đúng "Đây là trẻ khác" không.
- **Biến thể (nếu còn thời gian):** thoát giữa chừng rồi mở lại, để quan sát người thử có thấy nháp không.

### N2 — Tìm thông tin quan trọng trên thẻ trẻ (SC-006)

- **Vai trò:** giáo viên, chuyên gia. **Thiết bị:** điện thoại.
- **Giao việc:** người điều phối đọc to một câu hỏi, rồi bấm giờ. Có 4 lượt, mỗi lượt một câu, và mỗi lượt bắt đầu từ trang "Học sinh":
  1. "Bé [tên giả lập] cần lưu ý an toàn gì?"
  2. "Bé thích gì?"
  3. "Điểm mạnh của bé là gì?"
  4. "Bé cần hỗ trợ gì?"
- **Xong khi:** người thử đọc to đúng thông tin.
- **Mục tiêu:** ≤ 10 giây và ≤ 2 lần chạm mỗi lượt.
- **Quan sát thêm:** người thử có nhận ra phần nào là "khuyến nghị đã chia sẻ" ("Theo [cơ sở], ngày …") không.
- **Cần biết:** một số nội dung seed còn hiện mã danh mục thô, ví dụ "Cần hỗ trợ daily_living". Đây là khoảng trống (e). Ghi lại nếu người thử vướng vì chỗ này, nhưng **không tính là lỗi của người thử**.

### N3 — Nhập danh sách từ Excel (SC-002)

- **Vai trò:** quản lý CN, hành chính. **Thiết bị:** máy tính.
- **Giao việc:** "Chi nhánh có danh sách học sinh cũ trong tệp này. Hãy đưa vào hệ thống."
- **Xong khi:** thấy báo cáo kết quả của lô.
- **Mục tiêu:**
  - toàn bộ luồng ≤ 20 phút;
  - 100% dòng lỗi cài sẵn được người thử nhìn thấy;
  - 0 hồ sơ trùng được tạo.
- **Đo riêng thời gian từng bước:** ánh xạ cột, xem trước, sửa lỗi, xử lý trùng, xác nhận.
- **Quan sát thêm:** người thử có hiểu các cột thông tin phát triển bị từ chối khi trẻ chưa có đồng ý M1 không.

### N4 — Xác minh quan hệ giám hộ (D-32)

- **Vai trò:** quản lý CN, Chủ TT. **Thiết bị:** điện thoại.
- **Giao việc:** "Mẹ của bé vừa đến trung tâm và mang theo giấy khai sinh. Hãy xác nhận bà là người giám hộ của bé."
- **Xong khi:** quan hệ hiện là "Đã xác minh" và đã ghi loại bằng chứng.
- **Mục tiêu:** tự làm được và không chọn phương thức bị khóa (V2).
- **Quan sát thêm:** người thử có hiểu vì sao không chọn được "hàng loạt" hoặc V2 không.

### N5 — Ghi đồng ý của người giám hộ (bổ sung)

- **Vai trò:** quản lý CN. **Thiết bị:** điện thoại.
- **Giao việc:** "Mẹ bé đồng ý cho trung tâm lưu thông tin phát triển và thông tin sức khỏe của bé, nhưng chưa đồng ý cho dùng ảnh. Hãy ghi lại."
- **Xong khi:** M1 và M2 hiện "Đã đồng ý", còn mục ảnh thì không.
- **Quan sát thêm:**
  - Người thử có phân biệt được các mục đích đồng ý không.
  - Người thử có hiểu cách rút đồng ý không. Chỉ hỏi về điều này, không cần làm.
- **Hạn chế đã biết (khoảng trống (b)):** giao diện chưa cho đánh dấu "có thẩm quyền đồng ý" cho người giám hộ tạo ở N1. Vì vậy, với trẻ mới tạo, nút ghi đồng ý có thể không hiện. **Hãy dùng một trẻ seed đã sẵn sàng cho đồng ý.** Nếu người thử hỏi vì sao trẻ vừa tạo không ghi được đồng ý, ghi lại câu hỏi đó làm phản hồi.

### N6 — Xem hồ sơ khám, mở nội dung có lý do (bổ sung)

- **Vai trò:** Chủ TT, chuyên gia. **Thiết bị:** điện thoại.
- **Giao việc với Chủ TT:** "Hãy xem kết quả khám bên ngoài của bé, để chuẩn bị gặp phụ huynh."
- **Xong khi:** đã mở nội dung, chọn lý do và thấy kết quả.
- **Quan sát thêm:**
  - Người thử có hiểu vì sao lúc đầu chỉ thấy siêu dữ liệu không.
  - Người thử có hiểu việc mở này được ghi lại trong lịch sử truy cập không.
- **Giao việc với chuyên gia:** "Hãy xác minh hồ sơ khám do đồng nghiệp nhập."
- **Hạn chế đã biết (khoảng trống (c)):** chưa có giao diện **thêm** hồ sơ khám, nên người thử không tạo hồ sơ khám mới được. Điều phối viên tạo sẵn qua seed hoặc API trước buổi. Không giao việc "thêm hồ sơ khám" cho người thử.

### N7 — Phụ huynh xem "Con của tôi" (tùy chọn, bộ kit §3.8)

- **Vai trò:** phụ huynh. Chỉ làm khi có người tham gia đồng ý thử với tài khoản giả lập.
- **Giao việc:** "Hãy xem thông tin của con mình mà trung tâm đang lưu."
- **Quan sát thêm:** người thử mong thấy thông tin gì nhưng không có, ví dụ người phụ trách. Khoảng trống (f): hiện màn hình chưa hiện người phụ trách.

## 3. Sau buổi

- Hỏi câu hỏi theo vai trò ở bộ kit §3.3–§3.8.
- Ghi phiếu theo [`phieu-ghi.md`](phieu-ghi.md).
- Rà soát dữ liệu nhận diện theo bộ kit §2.4 trước khi nhập vào bảng tổng hợp.
- Ghi khác biệt nghiệp vụ giữa chi nhánh vào Bảng C ở bộ kit §5.2. Không coi là lỗi.
- Kết quả mỗi vòng ghi ở `vong-1.md`, `vong-2.md`, cùng thư mục với tài liệu này.
