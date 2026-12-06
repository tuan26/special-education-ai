# Runbook R5 — Xác minh, thay đổi, thu hồi quan hệ giám hộ (FR-018b, FR-026–FR-030, FR-027b)

> **Phần pháp lý — chờ xác nhận trước G3 (NB-03):** danh mục giấy tờ được chấp nhận để xác minh, quy trình V2 và
> xác minh hàng loạt, quy tắc khi hai người giám hộ khác ý kiến. Chỉ diễn tập bằng dữ liệu giả lập (GIẢ LẬP).

## Ai thực hiện
- Xác minh quan hệ: **QL chi nhánh** của trẻ hoặc **Chủ TT**. Người xác minh không được là chính chủ tài khoản phụ
  huynh được liên kết.
- Mở khóa V2 / hàng loạt: chỉ founder qua trang Nền tảng (QT SaaS, xác thực lại, gõ "XÁC NHẬN", có lý do).

## Hạn xử lý
Xác minh tại buổi tiếp nhận. Thu hồi khi có căn cứ (quan hệ kết thúc, "Hạn chế", người giám hộ yêu cầu): **trong ngày
làm việc** nhận được thông tin. *Chờ NB-03.*

## Các bước
### Xác minh (V1 — gặp trực tiếp, đối chiếu bản gốc)
1. **R5.1** Tab "Người giám hộ" → "Xác minh và ghi đồng ý" trên quan hệ Hiệu lực có thẩm quyền đồng ý.
2. **R5.2** Chọn **loại** giấy tờ đã đối chiếu (giấy khai sinh, quyết định giám hộ, giấy tờ tùy thân, khác). **Không**
   nhập số giấy tờ, **không** chụp/lưu bản sao. Ghi chú (tùy chọn) không chứa số giấy tờ.
3. **R5.3** Bước 2: ghi đồng ý theo từng mục đích. Xác minh và đồng ý lưu trong **một giao dịch**: lỗi một phần thì
   không phần nào được lưu.
4. V2 ("dựa trên hồ sơ nhập học đã kiểm tra") hiển thị "Chưa được phê duyệt" và bị API từ chối (`method_locked`) cho
   tới khi founder mở khóa. Xác minh hàng loạt cũng bị khóa.

### Thay đổi
5. **R5.4** Đổi loại quan hệ hoặc cờ "có thẩm quyền đồng ý" → quan hệ về "Chưa xác minh", liên kết tài khoản về "Chờ
   xác minh" ngay (FR-028). Xác minh lại theo R5.1–R5.3.

### Thu hồi
6. **R5.5** Quan hệ kết thúc / "Hạn chế" / người giám hộ yêu cầu / trẻ "Đã nghỉ" hoặc "Đã gộp": thu hồi liên kết tài
   khoản (có lý do). Đồng ý đã ghi của quan hệ đó vẫn là lịch sử; đánh giá lại các mục đích có còn người đồng ý hợp lệ
   không, nếu không → coi là chưa đồng ý (gate tự xử lý).

## Bằng chứng tối thiểu cần lưu
Người xác minh, phương thức, loại giấy tờ, thời điểm, ghi chú (FR-027). Không số giấy tờ, không bản sao.

## Sự kiện audit
`guardian.relationship.verified`, `consent.recorded`, sự kiện đổi quan hệ / thu hồi liên kết của module người giám hộ,
`platform.data_controls.changed` (mở/đóng V2, hàng loạt). Tài khoản phụ huynh liên quan nhận thông báo trong ứng dụng
(FR-030, không dữ liệu trẻ ngoài tên gọi).
