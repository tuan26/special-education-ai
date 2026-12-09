# Demo tương tác Feature 002 — Hồ sơ trẻ (prototype dữ liệu giả lập)

> Tiếp nối [`feature-001-demo.md`](feature-001-demo.md). Bản này **không cần API, DB hay Docker**: màn hình "Học sinh"
> chạy với adapter dữ liệu **GIẢ LẬP** trong trình duyệt. Mọi tên trẻ, gia đình, nhân viên, chi nhánh đều bịa và có
> nhãn "GIẢ LẬP". Chưa nối API thật, chưa kiểm chứng toàn hệ thống.
> Ảnh giao diện: [`docs/screenshots/002/index.html`](../screenshots/002/index.html) (27 màn hình × 360 px và 1280 px).

## 1. Khởi động (một lệnh build, một lệnh chạy)

Yêu cầu: Node 22, pnpm 10, đã `pnpm install`.

```bash
NEXT_PUBLIC_APP_ENV=test NEXT_PUBLIC_STUDENT_DATA_SOURCE=mock pnpm --filter @sea/web exec next build
```

```bash
pnpm --filter @sea/web exec next start --port 3000
```

Mở http://localhost:3000/demo-hoc-sinh. Muốn sửa code và xem ngay thì thay hai lệnh trên bằng
`NEXT_PUBLIC_APP_ENV=development NEXT_PUBLIC_STUDENT_DATA_SOURCE=mock pnpm --filter @sea/web dev`.

**An toàn:** adapter giả lập và trang dùng thử chỉ bật khi có **cả hai** biến trên với `APP_ENV` là `development`
hoặc `test`. Bản build production (hoặc không đặt `APP_ENV`) luôn dùng API thật và trang `/demo-hoc-sinh` chỉ hiện
thông báo "không có". Chi tiết: `apps/web/lib/students/README.md`.

## 2. Vai trò giả lập (không cần mật khẩu)

Trên trang `/demo-hoc-sinh`, bấm một vai trò. Vai trò chỉ lưu trong tab trình duyệt hiện tại; bấm "Thoát dùng thử"
để bỏ. Đổi vai trò: quay lại `/demo-hoc-sinh`.

| Vai trò | Người (giả lập) | Thấy gì |
|---|---|---|
| Chủ trung tâm | Chủ trung tâm (GIẢ LẬP) | 13 trẻ ở 3 chi nhánh (1 chi nhánh ngừng hoạt động), mọi công cụ quản lý, đủ 7 tab |
| Quản lý chi nhánh | Quản lý Hoa Sen (GIẢ LẬP) | Chỉ trẻ chi nhánh Hoa Sen; đề nghị chuyển chờ chi nhánh kia duyệt |
| Chuyên gia phụ trách | Chuyên gia Ngọc Lan (GIẢ LẬP) | Chỉ trẻ mình phụ trách; tab Tổng quan là "Góc nhìn chuyên gia" |
| Giáo viên | Cô Mai Anh (GIẢ LẬP) | Chỉ trẻ mình phụ trách; tổng quan trẻ một trang; không có tab Người giám hộ, Hồ sơ khám |

Trẻ có hồ sơ đầy đủ nhất để thử: **Trần Gia Bảo (Bin)**.

## 3. Luồng cần thử

| Vai trò | Thử | Kết quả mong đợi |
|---|---|---|
| Giáo viên | "Học sinh" → chạm Trần Gia Bảo | 1 chạm tới tổng quan: lưu ý an toàn đầu tiên, rồi trẻ thích, điểm mạnh, điều giúp trẻ tham gia, cần hỗ trợ, cách hỗ trợ đã hiệu quả, hoạt động đã áp dụng, khuyến nghị đã chia sẻ, người phụ trách. Không cần mở tab |
| Giáo viên | Sửa địa chỉ sang trẻ khác (ví dụ thay đuôi `…000001` bằng `…000009`) | "Không tìm thấy nội dung này, hoặc bạn không có quyền xem." |
| Chuyên gia | Mở Trần Gia Bảo | Chuẩn bị lập IEP (5/5 mục), thông tin còn thiếu, 9 lĩnh vực, lịch sử đánh giá, mong muốn gia đình, phương pháp đã áp dụng, nguồn dữ liệu, cập nhật chuyên môn; mỗi phần chạm để mở |
| Chủ TT | Gõ "gia bao" (không dấu); bấm lọc nhanh "Chưa phân công"; chọn trạng thái "Tạm nghỉ" | Tìm được không cần dấu; danh sách lọc ngay; không có kết quả thì có nút "Bỏ lọc" |
| Chủ TT | "Tạo hồ sơ": nhập 4 ô, "Lưu nháp", "Tiếp tục", "Bổ sung sau", "Lưu hồ sơ" | Tối đa 3 bước; nhập trùng tên + ngày sinh của Trần Gia Bảo (14/03/2020) thì có cảnh báo trùng trước khi tạo |
| Chủ TT | Mở Trần Gia Bảo → "Phân công" → thêm giáo viên, rồi "Kết thúc" | Không cho hai giáo viên chính; hộp xác nhận nói rõ hậu quả |
| Chủ TT | Tab "Người giám hộ" | Đã xác minh / Chưa xác minh bằng chữ; người "Hạn chế" có cảnh báo đỏ |
| Chủ TT | "Chuyển chi nhánh": chuyển Châu Gia Hưng sang Hoa Sen; duyệt đề nghị của Đỗ Hải Đăng | Cảnh báo chi nhánh ngừng hoạt động; xác nhận nêu hậu quả; thông báo thành công |
| Quản lý CN | Gửi đề nghị chuyển một trẻ sang Bình Minh | Thông báo "Đang chờ chi nhánh mới duyệt" |
| Chủ TT | "Nhập từ Excel": tải mẫu, chọn một tệp .csv bất kỳ, ghép cột, "Kiểm tra dữ liệu" | Xem trước 150 dòng giả lập: dòng lỗi kèm lý do; ô bị từ chối vì chưa có đồng ý chỉ ghi dòng/cột/lý do |
| Mọi vai trò | Thêm `?gia-lap=cho`, `?gia-lap=loi` hoặc `?gia-lap=rong` vào địa chỉ (có sẵn liên kết trên trang dùng thử) | Thấy trạng thái đang tải, lỗi có "Thử lại", danh sách trống có gợi ý |
| Điện thoại | DevTools khung 360 px | Không cuộn ngang; nút chạm lớn; thanh menu dưới |

Dữ liệu giả lập đặt lại khi tải lại trang (F5).

## 4. Chưa có trong prototype

- Chưa nối API thật (lane A thay adapter, không đổi màn hình). Các tab Hồ sơ khám, Đánh giá phát triển, Điểm mạnh,
  Lịch sử, Tài liệu mới có khung "đang hoàn thiện".
- Chưa có: thêm ghi nhận nhanh, xác minh quan hệ + ghi đồng ý, sổ yêu cầu dữ liệu, xác nhận nhập/kết quả/hoàn tác lô
  Excel, "Hồ sơ nháp của tôi".
- Kịch bản thử nghiệm với nhân sự các chi nhánh: dùng `docs/ux/7-branch-feedback-kit.md`.
