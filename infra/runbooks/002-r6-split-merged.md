# Runbook R6 — Tách hồ sơ gộp nhầm (FR-018b)

> **Phần pháp lý — chờ xác nhận trước G3 (NB-03):** nghĩa vụ thông báo khi dữ liệu của trẻ này đã bị người khác xem
> do gộp nhầm (có thể là sự cố dữ liệu), hạn xử lý. Chỉ diễn tập bằng dữ liệu giả lập (GIẢ LẬP).

## Ai thực hiện
- Phát hiện, đề xuất: bất kỳ nhân viên nào → báo QL chi nhánh.
- Quyết định: Chủ TT.
- Thao tác tách (chưa có chức năng trong 002): kỹ sư vận hành, **founder duyệt bằng văn bản**.

## Hạn xử lý
Hạn chế truy cập **ngay trong ngày** phát hiện; tách xong trong 7 ngày làm việc. *Chờ NB-03.*

## Các bước
1. **R6.1 — Hạn chế ngay.** Chủ TT kết thúc phân công không cần thiết trên hồ sơ giữ lại, tạm dừng chia sẻ cho phụ
   huynh (thu hồi liên kết tài khoản liên quan, có lý do). Nếu nghi dữ liệu đã lộ cho người không có quyền → xử lý như
   sự cố theo `incident.md`.
2. **R6.2 — Xác định phạm vi.** Từ lịch sử gộp (hồ sơ nguồn "Đã gộp", sự kiện gộp trong audit) lập danh sách bản ghi đã
   chuyển sang hồ sơ giữ lại: quan hệ giám hộ, đồng ý, phân công, hồ sơ, tài liệu. Chỉ ghi id, không nội dung.
3. **R6.3 — Đồng ý.** Bản ghi đồng ý là bất biến: **không chuyển, không sửa**. Sau khi tách, ghi nhận lại đồng ý cho
   hồ sơ tách ra bằng bản ghi mới (người giám hộ ký lại nếu cần). Trong lúc chờ, mục đích của hồ sơ tách ra coi như
   chưa đồng ý.
4. **R6.4 — Tách.** Kỹ sư chạy script có review: khôi phục hồ sơ nguồn khỏi trạng thái "Đã gộp", chuyển lại các bản ghi
   ở R6.2, trong giao dịch, có audit (`ops.manual_split` — chưa có, cần bổ sung trước G3). Không sửa audit cũ.
5. **R6.5 — Xác minh lại** các quan hệ giám hộ bị ảnh hưởng theo R5 (liên kết tài khoản về "Chờ xác minh").
6. **R6.6 — Ghi sổ** (nếu do người giám hộ yêu cầu): loại "Chỉnh sửa", bước `R6`; đóng khi xong.

## Bằng chứng tối thiểu cần lưu
Phiếu duyệt của founder; danh sách id bản ghi đã chuyển; biên bản sự cố nếu có.

## Sự kiện audit
Sự kiện gộp ban đầu (`student.merged`), `ops.manual_split` (cần bổ sung), `guardian.relationship.verified` khi xác minh lại,
`consent.recorded` cho đồng ý mới, `dsr.*` nếu có mục sổ yêu cầu.
