# Thiết kế UX/UI theo vai trò

**Phiên bản:** 0.1 — 2026-12-01 · Nguồn: Master Requirements mục 2.4, 5; Hiến chương V
Quy ước: "vai trò R1–R7" là mã vai trò (mục 3 Master Requirements); "Release 0–5" là mốc phát hành.
Trạng thái: khung thiết kế để kiểm chứng với chi nhánh design partner (NB-01). Wireframe dạng chữ;
mockup tương tác sẽ làm sau khi founder duyệt luồng.

> Tham khảo **cách tiếp cận** (không sao chép giao diện/nội dung): nghiệp vụ quản lý giáo dục đặc
> biệt tại Việt Nam (S-Edu), trải nghiệm thân thiện giáo viên/phụ huynh (Luca), quản lý dữ liệu
> chuyên môn chặt chẽ (CentralReach).

---

## 1. Nguyên tắc thiết kế chung

| # | Nguyên tắc | Cách thể hiện |
|---|---|---|
| U1 | **Việc cần làm hôm nay lên đầu** | Trang chủ mọi vai trò là danh sách việc, không phải dashboard số liệu |
| U2 | **Một tay, một ngón cái** (giáo viên, phụ huynh) | Thanh điều hướng dưới; nút chính ở vùng dưới màn hình; vùng chạm ≥ 48×48 px |
| U3 | **Chạm thay vì gõ** | Bộ đếm +/−, nút chọn mức hỗ trợ, giọng nói; bàn phím là phương án cuối |
| U4 | **Không bao giờ mất dữ liệu** | Tự lưu nháp mỗi thay đổi (trên máy, đồng bộ khi có mạng); chỉ báo "Đã lưu trên máy / Đã đồng bộ" |
| U5 | **Trạng thái dữ liệu luôn nhìn thấy** | Huy hiệu thống nhất: `Nháp AI` (tím, viền nét đứt) · `Nháp` (xám) · `Đã xác nhận` (xanh lá) · `Chờ duyệt` (vàng) · `Đã duyệt` (xanh dương) · `Đã công bố` (xanh đậm) |
| U6 | **Nguồn dữ liệu luôn nhìn thấy** | Biểu tượng + chữ: Giáo viên · Phụ huynh · Chuyên gia · AI suy luận (FR-064) |
| U7 | **Ngăn gửi nhầm** | Màn hình xem trước trước khi xác nhận/công bố; hiển thị ảnh đại diện + tên trẻ trên mọi màn hình ghi nhận (chống nhầm trẻ) |
| U8 | **Ngôn ngữ đời thường** | Tiếng Việt, câu ngắn, không thuật ngữ kỹ thuật; thuật ngữ chuyên môn có giải thích ngắn khi chạm |
| U9 | **Thiết kế riêng theo vai trò** | Menu khác nhau cho từng vai trò; người nhiều vai trò chuyển vai trò ở trang Cá nhân |
| U10 | **Đủ trạng thái** | Mọi màn hình có trạng thái loading (skeleton), rỗng (kèm hành động gợi ý), lỗi (kèm cách khắc phục), offline |

### Design system (tóm tắt)
- Cỡ chữ nền 16 px (mobile), tối thiểu 14 px cho chú thích; độ tương phản ≥ WCAG 2.2 AA (4,5:1).
- Màu không phải kênh duy nhất truyền thông tin: huy hiệu trạng thái luôn có chữ.
- Bố cục: mobile (< 640 px) điều hướng dưới; tablet/desktop (≥ 1024 px) thanh bên trái.
- Phông chữ hỗ trợ đầy đủ dấu tiếng Việt (ví dụ Be Vietnam Pro hoặc Inter).
- Định dạng: ngày `dd/mm/yyyy`, giờ 24h, tiền `1.250.000 đ`.
- Xác nhận xóa bằng hộp thoại nêu rõ hậu quả; ưu tiên "Lưu trữ" thay vì "Xóa".

---

## 2. Giáo viên (vai trò R5) — mobile-first

**Menu dưới (5 mục, mục 5.2):** Hôm nay · Học sinh · Ghi nhận (nút giữa, nổi bật) · Báo cáo · Cá nhân

### 2.1. Hôm nay
```
┌──────────────────────────────┐
│ Chào cô Lan · Thứ Ba 02/12   │
│ ⚠ 2 buổi chưa ghi nhận       │  ← chạm để mở ngay
├──────────────────────────────┤
│ 08:00  [ảnh] Bé An     ✔ Xong │
│ 09:00  [ảnh] Bé Minh   ● Nháp │
│ 10:00  [ảnh] Bé Hà     ○ Chưa │
│        3 mục tiêu · 45 phút   │
│        [ Bắt đầu ghi nhận ]   │
├──────────────────────────────┤
│ Hôm nay  Học sinh (●) Báo cáo │
└──────────────────────────────┘
```
- Buổi tiếp theo tự mở rộng, có nút "Bắt đầu ghi nhận".
- Trạng thái mạng hiển thị nhỏ ở đầu trang khi offline.

### 2.2. Ghi nhận buổi học (R1 — thủ công)
```
┌──────────────────────────────┐
│ ← [ảnh] Bé Hà · 10:00  Nháp  │
├──────────────────────────────┤
│ Mục tiêu 1/3                 │
│ Chủ động yêu cầu đồ chơi     │
│ Số lần:     [ − ]  4  [ + ]  │
│ Mức hỗ trợ: (Độc lập)(Lời)   │
│   (Cử chỉ/hình)(Làm mẫu)     │
│   (Thể chất)  ← thang 5 mức  │
│   đề xuất D-18 (chờ duyệt)   │
│ Kết quả:  (Đạt)(Một phần)    │
│           (Chưa đạt)(Không   │
│           thực hiện)         │
│ Ghi chú ngắn  🎤             │
│      [ Mục tiêu tiếp → ]     │
├──────────────────────────────┤
│ [Lưu nháp]   [Xem lại & xác  │
│               nhận]          │
└──────────────────────────────┘
```
- Chỉ hiển thị trường đo phù hợp loại chỉ số của mục tiêu (tần suất → bộ đếm; thời lượng → đồng hồ bấm giờ; mức hỗ trợ → nút chọn).
- Vuốt ngang chuyển mục tiêu; "Bỏ qua mục tiêu này" kèm lý do nhanh.
- "Xem lại & xác nhận" hiển thị tóm tắt toàn buổi + cảnh báo chất lượng dữ liệu (FR-044) trước khi xác nhận.
- Mục tiêu thời gian: buổi 3 mục tiêu ≤ 2 phút (Release 1), ~60 giây với giọng nói (Release 2).

### 2.3. Ghi chú giọng nói (Release 2)
Luồng: chạm giữ/chạm nút 🎤 → ghi âm (sóng âm + đồng hồ, nút Dừng/Hủy) → "Đang xử lý…" (có thể rời màn hình, sẽ có thông báo khi xong) → **Màn hình xác nhận**:
```
┌──────────────────────────────┐
│ ← Bé Hà · Xác nhận ghi chú   │
├──────────────────────────────┤
│ Lời ghi âm (chạm để sửa)     │
│ "Hôm nay bé chủ động yêu cầu │
│  đồ chơi 4 lần, có 2 lần cần │
│  cô gợi ý…"                  │
├──────────────────────────────┤
│ Nháp AI ┆ Mục tiêu: Chủ động │
│         ┆ yêu cầu đồ chơi    │
│ Số lần: 4  ✓  (từ "4 lần")   │
│ Cần gợi ý: 2 ✓               │
│ Chơi luân phiên: ~7 phút     │
│ ⚠ Chưa rõ: mục tiêu "chơi    │
│   luân phiên" — chọn mục tiêu│
├──────────────────────────────┤
│ [Ghi lại] [Lưu nháp] [Xác    │
│                       nhận]  │
└──────────────────────────────┘
```
- Mỗi giá trị AI hiển thị **đoạn trích làm căn cứ** từ lời ghi âm; giá trị không có căn cứ không được hiển thị như sự thật.
- Mục "Chưa rõ" phải xử lý (chọn/bỏ) trước khi Xác nhận.
- Lỗi micro → hướng dẫn bật quyền theo hệ điều hành + nút "Nhập thủ công". Lỗi mạng/AI → ghi âm được giữ lại, xử lý khi có mạng; luôn có "Nhập thủ công".

### 2.4. Học sinh
Danh sách trẻ phụ trách → hồ sơ rút gọn cho giáo viên: mục tiêu đang áp dụng (đã duyệt), gợi ý hỗ trợ, sở thích/điểm mạnh (giúp dạy), biểu đồ tiến bộ đơn giản. **Không** hiển thị chi tiết hồ sơ khám trừ khi được cấp quyền.

### 2.5. Báo cáo · Cá nhân
Báo cáo: nhật ký đã ghi, đánh giá tuần cần bổ sung nhận xét. Cá nhân: đổi vai trò, phiên đăng nhập (xem/đăng xuất thiết bị khác), mật khẩu, **tự bật xác thực hai lớp** (bắt buộc với vai trò quản trị — D-16), bổ sung email để tự khôi phục mật khẩu, hướng dẫn sử dụng.

---

## 3. Chuyên gia (vai trò R4) — tablet/desktop ưu tiên, mobile dùng được

**Menu (mục 5.3):** Công việc chờ duyệt · Học sinh · Đánh giá · Chương trình IEP · Tiến bộ · Thư viện

### 3.1. Công việc chờ duyệt (trang chủ)
Hàng đợi hợp nhất, sắp xếp theo hạn: IEP chờ duyệt · Báo cáo tuần chờ duyệt · Mục tiêu quá hạn đánh giá · Sự việc giáo viên báo · Đề xuất AI (Release 4) · Nội dung thư viện chờ kiểm định. Mỗi thẻ có hành động chính ngay trên thẻ.

### 3.2. Soạn IEP (desktop, 2 cột)
```
┌─────────────────────────┬──────────────────────────────┐
│ Hồ sơ tóm tắt Bé Hà     │ IEP v2 · Nháp                 │
│ - Đánh giá 15/11 (mở)   │ Lĩnh vực: Giao tiếp           │
│ - Điểm mạnh, sở thích   │  MT dài hạn ...               │
│ - Mong muốn gia đình    │   MT ngắn hạn 1  [Thư viện]   │
│ - Tiến bộ IEP v1        │    Chỉ số: Tần suất           │
│                         │    Tiêu chí: 4/5 lần, 3 buổi  │
│ Gợi ý từ thư viện       │    Người phụ trách: cô Lan    │
│ (theo kết quả đánh giá) │    Đánh giá lại: 15/01        │
│ [+ Thêm]                │ [+ Thêm mục tiêu]             │
├─────────────────────────┴──────────────────────────────┤
│ [So sánh với v1]  [Lưu nháp]  [Gửi duyệt / Duyệt]       │
└────────────────────────────────────────────────────────┘
```
- So sánh phiên bản dạng "thêm/bớt/sửa" có màu và chữ.
- Duyệt yêu cầu nhập lý do khi là phiên bản điều chỉnh; hiển thị ai duyệt, khi nào.
- (Release 4) Nháp AI hiển thị trong khung riêng viền nét đứt, kèm "Vì sao đề xuất", "Nguồn", "Thông tin còn thiếu"; chuyên gia chấp nhận từng mục, không có nút "chấp nhận tất cả" mặc định.

### 3.3. Tiến bộ
Biểu đồ theo mục tiêu (đường xu hướng + mức hỗ trợ dạng dải màu), đánh dấu ngày đổi phiên bản IEP, chỉ báo khoảng thiếu dữ liệu, chạm điểm dữ liệu → mở buổi học gốc (bằng chứng).

---

## 4. Phụ huynh (vai trò R6) — mobile, đơn giản nhất

**Menu dưới (mục 5.4):** Con của tôi · Tiến bộ · Báo cáo · Hoạt động tại nhà · Trao đổi

- **Con của tôi:** thẻ "Tuần này con đã…" (từ báo cáo đã duyệt), mục tiêu đang thực hiện được chia sẻ, thông báo mới.
- **Báo cáo:** báo cáo tuần đã công bố; ngôn ngữ tích cực, cụ thể, có bằng chứng; mục "Gia đình có thể hỗ trợ".
- **Tiến bộ:** biểu đồ đơn giản (ít trục, chú thích bằng lời), không so sánh với trẻ khác.
- **Hoạt động tại nhà:** thẻ hướng dẫn từng bước, dụng cụ, nút "Đã thực hiện" + ghi chú/ghi âm tùy chọn.
- **Trao đổi:** gửi quan sát/câu hỏi; dữ liệu phụ huynh gắn nhãn "Phụ huynh cung cấp".
- **Quyền dữ liệu (Release 3):** xem và rút sự đồng ý, yêu cầu xuất dữ liệu.
- Chỉ thấy nội dung **đã công bố**; không bao giờ thấy nháp AI.

---

## 5. Ban quản lý (vai trò R2 chủ trung tâm, R3 quản lý chi nhánh, R7 hành chính) — desktop ưu tiên

**Menu (mục 5.5):** Tổng quan · Chi nhánh · Học sinh · Nhân sự · Lịch học · Chất lượng · Tài chính · Cài đặt
(Release 1 chỉ bật: Tổng quan, Chi nhánh, Học sinh, Nhân sự (tài khoản), Lịch học (tối thiểu), Chất lượng, Cài đặt; Tài chính ở Release 5. Nhân viên hành chính chỉ thấy mục hành chính.)

- **Tổng quan:** việc cần xử lý (tài khoản chờ kích hoạt, nhật ký chưa hoàn thành theo chi nhánh, báo cáo quá hạn duyệt); vài chỉ số vận hành; lọc theo chi nhánh.
- **Chất lượng:** tỷ lệ hoàn thành nhật ký, báo cáo đúng hạn — trình bày để **hỗ trợ**, không xếp hạng giáo viên theo tiến bộ của trẻ (FR-095).
- **Cài đặt:** thông tin tổ chức, chi nhánh, vai trò & phân quyền (ma trận dễ đọc), xem module đang bật (bật/tắt do Quản trị viên SaaS theo gói — spec 001), nhật ký kiểm toán, **xuất dữ liệu** (CSV/XLSX, Hiến chương XIII).

---

## 6. Luồng xuyên vai trò quan trọng

1. **Kích hoạt tài khoản (D-11):** (a) có email: quản lý mời → người dùng nhận liên kết → đặt mật khẩu →; (b) không có email (giáo viên/phụ huynh): quản lý tạo tên đăng nhập → hệ thống hiển thị **một lần** phiếu kích hoạt (tên đăng nhập + mã, hạn 72 giờ) để in hoặc trao tay → người dùng đăng nhập bằng mã → đặt mật khẩu → (vai trò đặc quyền) bật MFA → vào trang chủ đúng vai trò.
2. **Vòng giáo dục:** Chuyên gia đánh giá → soạn IEP → duyệt → Giáo viên thấy mục tiêu ở "Hôm nay" → ghi nhận → Hệ thống tính tiến bộ → Nháp đánh giá tuần → Chuyên gia duyệt → Công bố/xuất cho phụ huynh.
3. **Sự việc cần quan tâm:** Giáo viên chạm "Báo sự việc" → chọn loại/mức độ → thông báo ngay cho chuyên gia + quản lý chi nhánh → người nhận xác nhận đã xử lý (D-12).

## 7. Đánh giá UX (mục 5.7)

Đo trong pilot: tỷ lệ hoàn thành tác vụ, thời gian ghi nhận buổi học (đo tự động từ mở đến xác nhận), tỷ lệ lỗi, công sức sửa dữ liệu AI (số trường sửa/tổng), mức hài lòng (khảo sát 2 tuần/lần), tỷ lệ giáo viên tự nguyện tiếp tục. Kiểm thử trên điện thoại Android tầm trung, mạng 3G giả lập, từ chối quyền micro, trình đọc màn hình.
