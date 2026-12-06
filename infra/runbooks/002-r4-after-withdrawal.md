# Runbook R4 — Xử lý dữ liệu sau khi rút đồng ý (FR-018, FR-018b, FR-018c)

> **Phần pháp lý — chờ xác nhận trước G3 (NB-03):** căn cứ giữ lại dữ liệu sau khi rút, thời hạn giữ, khi nào phải
> xóa. Runbook mô tả cơ chế kỹ thuật đã làm; không kết luận tuân thủ. Chỉ diễn tập bằng dữ liệu giả lập (GIẢ LẬP).

## Điều quan trọng cần nói với người giám hộ
- Thao tác mới thuộc mục đích đã rút bị chặn ngay; dữ liệu đã có bị ẩn với mọi người trừ Chủ TT và người được giao
  xử lý.
- **Dữ liệu đã chuyển cho bên khác (ví dụ nhà cung cấp dịch vụ, cơ sở khác) trước thời điểm rút không thể thu hồi
  bằng hệ thống này.** Không hứa thu hồi.
- Không dữ liệu nào bị xóa tự động.

## Ai thực hiện
- Ghi nhận rút: Chủ TT, QL chi nhánh, Hành chính (người có `consent.record`).
- Mục "Xử lý sau rút đồng ý" (hệ thống tạo, mỗi mục đích một mục): mặc định giao QL chi nhánh của trẻ; Chủ TT hoặc QL
  chi nhánh xử lý và đóng.
- Người chịu trách nhiệm rà soát lưu ý an toàn thiết yếu: người được giao mục xử lý (mặc định QL chi nhánh).

## Hạn xử lý
Mục xử lý có hạn = ngày rút + `dsrDueDays` (mặc định 30 ngày). *Chờ NB-03.*

## Các bước
1. **R4.1 — Ghi nhận rút.** Tab "Người giám hộ" → "Ghi nhận rút đồng ý": chọn người giám hộ (chỉ mục đích người đó
   đang đồng ý), mục đích, hình thức, ngày ký; đọc **hậu quả** cho người giám hộ; tích xác nhận. Hệ thống:
   - ghi bản ghi rút (bất biến), chặn mục đích ngay (gate kiểm tra lại tại lúc thực thi, kể cả job và AI);
   - tạo mục "Xử lý sau rút đồng ý" trong sổ yêu cầu dữ liệu (kênh "Hệ thống tạo", bước `R4`).
2. **R4.2 — Mở mục xử lý.** Người được giao (Chủ TT/QL) mở mục trong "Sổ yêu cầu dữ liệu", bấm "Bắt đầu xử lý". Khi
   người ghi nhận rút không có đủ quyền (ví dụ Hành chính), việc thu hồi khuyến nghị và đánh dấu "Cần rà soát" được
   áp dụng ở bước này (hệ thống chạy lại khi mục được cập nhật).
3. **R4.3 — Phân loại 5 nhóm (FR-018c):**
   1. *An toàn thiết yếu* (`essential_safety`): đã chuyển "Cần rà soát", ẩn. Người chịu trách nhiệm **xác nhận căn
      cứ** (10–300 ký tự, không chép nội dung hồ sơ) để mục hiện lại tối thiểu với huy hiệu "Cần rà soát", hoặc để ẩn.
   2. *Hồ sơ khám* (rút M2): đã ẩn; khuyến nghị đã chia sẻ tự thu hồi; không tạo mới.
   3. *Giáo dục* (rút M1): đã ẩn; không thêm/sửa.
   4. *AI* (rút M5): gate trả "không cho phép"; job đang chờ/đang chạy dừng ở điểm kiểm tra kế tiếp.
   5. *Lịch sử theo nghĩa vụ* (audit, bản ghi đồng ý/rút, sổ yêu cầu, sự kiện S1): giữ nguyên.
4. **R4.4 — Kết thúc rà soát:** giữ (căn cứ đã xác nhận) hoặc ẩn; xóa chỉ theo R3 khi NB-03 cho phép.
5. **R4.5 — Đóng** mục: "Hoàn tất" (ghi ngắn quyết định từng nhóm, không nội dung hồ sơ).

## Bằng chứng tối thiểu cần lưu
Bản ghi rút (người giám hộ, người ghi nhận, hình thức, ngày ký, mục đích); mục xử lý trong sổ; ghi chú căn cứ của lưu ý
an toàn thiết yếu (nếu có).

## Sự kiện audit
`consent.withdrawn`, `dsr.created` (mục hệ thống tạo), `dsr.updated`, `dsr.closed`, sự kiện thu hồi khuyến nghị chia
sẻ, sự kiện xác nhận căn cứ lưu ý an toàn, `consent.gate.denied` khi thao tác bị chặn. Dòng thời gian trẻ:
`student.consent.withdrawn` (mức S1, không nội dung).
