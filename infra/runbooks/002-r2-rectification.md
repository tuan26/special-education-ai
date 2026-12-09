# Runbook R2 — Chỉnh sửa dữ liệu theo yêu cầu (FR-018b, FR-036)

> **Phần pháp lý — chờ xác nhận trước G3 (NB-03):** hạn xử lý, trường hợp được từ chối chỉnh sửa, nghĩa vụ thông báo
> cho bên đã nhận dữ liệu. Chỉ diễn tập bằng dữ liệu giả lập (GIẢ LẬP) cho tới G3.

## Ai thực hiện
- Ghi sổ: Chủ TT, QL chi nhánh, Hành chính.
- Quyết định, giao việc, đóng: Chủ TT hoặc QL chi nhánh của trẻ.
- Sửa nội dung: người có quyền sửa phần dữ liệu đó (ví dụ Hành chính sửa thông tin hành chính; Chuyên gia phụ trách
  lập bản đính chính hồ sơ khám).

## Hạn xử lý
Mặc định 30 ngày từ ngày nhận (cấu hình `dsrDueDays`). *Chờ NB-03.*

## Các bước
1. **R2.1 — Ghi sổ** loại "Chỉnh sửa"; ghi rõ phần dữ liệu người yêu cầu cho là sai **bằng mô tả chung** (ví dụ "ngày
   sinh", "số điện thoại người giám hộ"), không chép nội dung nhạy cảm vào sổ.
2. **R2.2 — Xác minh người yêu cầu** như R1.2. Chưa xác minh → không sửa.
3. **R2.3 — Đối chiếu.** Người xử lý đối chiếu với giấy tờ gốc hoặc nguồn dữ liệu. Không đủ căn cứ → từ chối có lý do.
4. **R2.4 — Sửa đúng cơ chế:**
   - Dữ liệu chưa xác minh (S0–S2): sửa bình thường trên hồ sơ (có lịch sử phiên bản và audit).
   - Hồ sơ đã xác minh (hồ sơ khám, đánh giá): **không sửa trực tiếp**; tạo **bản đính chính** (lý do bắt buộc, giữ
     bản trước, cần xác minh lại — FR-036). Khuyến nghị đã chia sẻ từ bản cũ tự thu hồi.
   - Không bao giờ sửa trực tiếp trong DB.
5. **R2.5 — Thông báo bên đã nhận** (nếu dữ liệu sai đã được chia sẻ): *chờ NB-03.*
6. **R2.6 — Đóng** "Hoàn tất" (ghi "Đã sửa trường … ngày …") hoặc "Từ chối có lý do".

## Bằng chứng tối thiểu cần lưu
Mục sổ yêu cầu; loại giấy tờ đã đối chiếu; bản trước/bản sau do hệ thống lưu (phiên bản, bản đính chính).

## Sự kiện audit
`dsr.created`, `dsr.updated`, `dsr.closed`; sự kiện sửa hồ sơ của module tương ứng (ví dụ `student.profile.updated`,
sự kiện đính chính hồ sơ khám).
