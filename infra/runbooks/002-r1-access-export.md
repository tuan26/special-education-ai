# Runbook R1 — Xử lý yêu cầu truy cập / xuất dữ liệu (FR-018b, FR-018a, FR-066)

> **Phần pháp lý — chờ xác nhận trước G3 (NB-03):** hạn xử lý, phạm vi dữ liệu phải cung cấp, hình thức bàn giao,
> căn cứ từ chối. Runbook này mô tả cơ chế kỹ thuật; **không** kết luận tuân thủ pháp luật. Chỉ diễn tập bằng dữ liệu
> giả lập (GIẢ LẬP) cho tới G3.

## Ai thực hiện
| Việc | Người |
|---|---|
| Ghi sổ yêu cầu | Chủ TT, QL chi nhánh, Hành chính (chi nhánh của trẻ) |
| Xác minh người yêu cầu, giao việc, xuất, đóng | Chủ TT hoặc QL chi nhánh của trẻ |

## Hạn xử lý
Mặc định **30 ngày** từ ngày nhận (`Cài đặt → Yêu cầu dữ liệu`, `dsrDueDays`). Cảnh báo khi còn ≤ 7 ngày
(`dsrWarningDays`) và nhắc hằng ngày cho người xử lý (job `consent.dsr_due_reminders`). *Giá trị chờ NB-03.*

## Các bước
1. **R1.1 — Ghi sổ.** Hồ sơ trẻ → tab "Người giám hộ" → "Ghi nhận yêu cầu", loại "Truy cập" hoặc "Xuất dữ liệu";
   chọn người yêu cầu trong danh sách người giám hộ của trẻ, kênh nhận, ngày nhận.
2. **R1.2 — Xác minh người yêu cầu.** Người yêu cầu phải là người giám hộ có quan hệ Hiệu lực của trẻ. Gặp trực tiếp,
   đối chiếu bản gốc giấy tờ (như V1 — chỉ ghi **loại** giấy tờ, không ghi số, không lưu bản sao). Chưa xác minh
   được → để trạng thái "Đang xác minh người yêu cầu"; **không cung cấp dữ liệu**.
3. **R1.3 — Giao việc và bắt đầu.** Trong "Sổ yêu cầu dữ liệu": giao cho Chủ TT/QL chi nhánh, bấm "Đã xác minh người
   yêu cầu", "Bắt đầu xử lý", ghi bước runbook `R1.3`.
4. **R1.4 — Xuất.** Dùng chức năng "Xuất trọn bộ hồ sơ một trẻ" (FR-066), lý do "Yêu cầu truy cập của người giám hộ",
   xác thực lại. Phần S3 chỉ có khi người xuất có quyền S3 (Chủ TT/QL qua "mở có lý do"). Tệp hết hạn sau 24 giờ.
   *Chưa có FR-066 trong bản hiện tại → ghi lại "chờ chức năng xuất" trong ghi chú kết quả, không xuất thủ công bằng
   truy vấn DB.*
5. **R1.5 — Bàn giao.** Bàn giao trực tiếp hoặc qua kênh đã thỏa thuận với người yêu cầu. Không gửi tệp qua kênh
   không mã hóa. *Hình thức bàn giao chờ NB-03.*
6. **R1.6 — Đóng.** "Đóng yêu cầu" → "Hoàn tất", ghi kết quả ngắn (ví dụ "Đã bàn giao bản xuất ngày …"), **không chép
   nội dung hồ sơ**. Từ chối → "Từ chối có lý do" (lý do 3–1000 ký tự).

## Bằng chứng tối thiểu cần lưu
- Mục sổ yêu cầu: loại, người yêu cầu, kênh, ngày nhận, hạn, người xử lý, trạng thái, kết quả, bước runbook.
- Loại giấy tờ đã đối chiếu khi xác minh người yêu cầu (không số giấy tờ, không bản sao).
- Bản ghi xuất (người xuất, lý do, thời điểm) do chức năng xuất ghi.

## Sự kiện audit
`dsr.created`, `dsr.updated` (giao việc, xác minh, trạng thái, bước runbook), `dsr.closed`, sự kiện xuất của FR-066,
sự kiện "mở có lý do" nội dung S3 (FR-033a) nếu có. Ghi chú kết quả **không** được chép vào audit.
