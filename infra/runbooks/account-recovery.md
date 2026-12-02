# Runbook — Khôi phục tài khoản (D-24, FR-013a–e)

Áp dụng cho người vận hành tại trung tâm (Chủ trung tâm, Quản lý chi nhánh). Không dùng dữ liệu thật khi diễn tập.

## 1. Chọn đúng cách khôi phục

| Tình huống | Cách xử lý | Ai làm |
|---|---|---|
| Có email đã xác minh | Người dùng tự bấm "Quên mật khẩu" (liên kết 30 phút) | Người dùng |
| Tài khoản tên đăng nhập, còn mã khôi phục | Người dùng tự nhập 1 trong 5 mã trên phiếu kích hoạt | Người dùng |
| Mất điện thoại xác thực nhưng còn mã khôi phục MFA hoặc thiết bị thứ hai | Đăng nhập bằng mã khôi phục / thiết bị thứ hai, rồi thêm thiết bị mới | Người dùng |
| Mất hết các cách trên, tài khoản **chỉ thuộc trung tâm này** và **không** là Chủ TT/QL CN | **C2 – gặp trực tiếp** (mục 2) | Chủ TT, hoặc QL CN trong phạm vi chi nhánh |
| Tài khoản Chủ TT/QL CN, hoặc thuộc nhiều trung tâm, mất hết phương thức | **Thay thế tài khoản** (mục 3). Không có cách khôi phục danh tính cũ (C3 chưa kích hoạt) | Chủ TT (hoặc QL CN với người trong chi nhánh, không phải vai trò quản lý) |

## 2. C2 – Trung tâm hỗ trợ khôi phục

1. **Gặp trực tiếp** người dùng. Không chấp nhận gọi điện, gọi video, tin nhắn.
2. Xem giấy tờ tùy thân. **Chỉ ghi loại giấy tờ** (ví dụ "CCCD"); không ghi số, không chụp ảnh.
3. Trong trang Nhân sự → chọn người → "Hỗ trợ khôi phục" → chọn phạm vi (mật khẩu / xác thực hai lớp / cả hai).
4. Hệ thống hiển thị **mã đặt lại một lần, hạn 24 giờ**. Trao ngay cho người dùng; không lưu lại, không gửi qua kênh khác.
5. Người dùng vào "Khôi phục bằng mã do trung tâm cấp", nhập tên đăng nhập/email + mã + mật khẩu mới.
6. Nhắc người dùng thiết lập ngay mã khôi phục / email để lần sau tự khôi phục.

Người xác minh **không được** là chính chủ tài khoản. Mọi bước được ghi nhật ký kiểm toán và chủ tài khoản nhận thông báo bảo mật.

## 3. Thay thế tài khoản

1. Nhân sự → chọn người → "Thay thế tài khoản", ghi lý do.
2. Hệ thống vô hiệu hóa tư cách thành viên cũ và **đăng xuất mọi phiên** của tài khoản cũ.
3. Tạo tài khoản mới (email mời hoặc tên đăng nhập + phiếu kích hoạt). Tài khoản mới **không có vai trò**.
4. Sau khi xác minh, gán lại từng vai trò bằng thao tác thường (có nhật ký riêng). Vai trò Chủ TT chỉ do **một Chủ TT khác đang hoạt động** gán.
5. Lịch sử hành động của tài khoản cũ được giữ nguyên; nhật ký ghi liên kết cũ – mới.

**Trung tâm chỉ có 1 Chủ TT và người đó mất hết phương thức:** sản phẩm không có cơ chế chuyển quyền sở hữu. Liên hệ founder; xử lý theo quy trình riêng sẽ được duyệt sau. Vì vậy hệ thống luôn khuyến nghị có ít nhất 2 Chủ TT (D-24a).

## 4. Mẫu biên bản xác minh (chờ luật sư duyệt — NB-03)

Nội dung tối thiểu do hệ thống tự lưu: người xác minh, phương thức "gặp trực tiếp", loại giấy tờ đã xem, thời điểm, ghi chú. Mẫu giấy (nếu trung tâm cần) sẽ được bổ sung sau khi có ý kiến pháp lý.
