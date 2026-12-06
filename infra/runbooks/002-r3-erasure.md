# Runbook R3 — Xóa hồ sơ / dữ liệu theo yêu cầu (FR-018b, FR-064)

> **Phần pháp lý — chờ xác nhận trước G3 (NB-03):** điều kiện được xóa, dữ liệu phải giữ theo nghĩa vụ (và thời hạn
> giữ), căn cứ từ chối, hạn xử lý. Cho tới khi NB-03 xác nhận và 014 có chức năng tự phục vụ, **mặc định là không xóa
> dữ liệu có nghĩa vụ lưu giữ**. Chỉ diễn tập bằng dữ liệu giả lập (GIẢ LẬP).

## Ai thực hiện
- Ghi sổ: Chủ TT, QL chi nhánh, Hành chính.
- Quyết định: Chủ TT (QL chi nhánh đề xuất).
- Thao tác xóa ngoài chức năng sẵn có: kỹ sư vận hành **chỉ khi founder duyệt bằng văn bản** cho từng yêu cầu.

## Hạn xử lý
Mặc định 30 ngày từ ngày nhận. *Chờ NB-03.*

## Các bước
1. **R3.1 — Ghi sổ** loại "Xóa"; xác minh người yêu cầu như R1.2 (chưa xác minh → không làm gì thêm).
2. **R3.2 — Phân loại dữ liệu**:
   - Hồ sơ tạo nhầm trong 7 ngày đầu, chưa có đồng ý, chưa có hồ sơ khám, tài liệu hay dữ liệu từ feature khác → dùng
     chức năng xóa sẵn có (FR-064: Chủ TT/QL, lý do, xác thực lại).
   - Dữ liệu lịch sử cần lưu theo nghĩa vụ (nhật ký kiểm toán, bản ghi đồng ý/rút, sổ yêu cầu dữ liệu, sự kiện dòng thời
     gian S1) → **không xóa**; ghi lý do khi trả lời.
   - Dữ liệu còn lại → bước R3.3.
3. **R3.3 — Thay thế tạm bằng hạn chế xử lý.** Ghi nhận rút các mục đích liên quan (nếu người yêu cầu đồng ý) để dữ liệu
   bị ẩn ngay theo R4; chuyển trẻ sang "Đã nghỉ" nếu phù hợp.
4. **R3.4 — Xóa vĩnh viễn (nếu NB-03 cho phép):** lập phiếu gồm id trẻ, phạm vi bảng/tệp, lý do; founder duyệt;
   kỹ sư thực hiện bằng script có review, trong giao dịch, có audit `ops.manual_erasure` (chưa có — cần bổ sung trước
   G3); kiểm tra bản sao lưu theo `backup-restore.md` (bản sao lưu cũ hết hạn theo chu kỳ, không sửa từng bản).
   *Chưa được phép trước G3.*
5. **R3.5 — Đóng** "Hoàn tất" (ghi phạm vi đã xóa/ẩn) hoặc "Từ chối có lý do" (ghi căn cứ giữ lại).

## Bằng chứng tối thiểu cần lưu
Mục sổ yêu cầu; phiếu duyệt của founder (lưu ngoài hệ thống, ghi số phiếu vào kết quả); danh sách phạm vi đã xóa (id,
không nội dung).

## Sự kiện audit
`dsr.created`, `dsr.updated`, `dsr.closed`; `student.deleted` (chức năng FR-064); `consent.withdrawn` nếu dùng R3.3.

## Giới hạn
Dữ liệu đã chuyển cho bên khác trước đó **không thể thu hồi bằng hệ thống này**; chỉ có thể thông báo cho bên nhận
(*nghĩa vụ thông báo chờ NB-03*).
