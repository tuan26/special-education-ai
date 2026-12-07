# Phiếu ghi đo — 002 Hồ sơ trẻ (SC-001, SC-002, SC-006, SC-008, SC-012)

**Task:** T165 · **Ngày:** 2026-12-07 · Dùng cho các nhiệm vụ trong [`kich-ban.md`](kich-ban.md).

Phần đầu buổi, thông tin người thử, câu hỏi thang 1–5 và mục rà soát dữ liệu nhận diện dùng **mẫu 5.1 của bộ kit**
([`docs/ux/7-branch-feedback-kit.md`](../../../docs/ux/7-branch-feedback-kit.md) §5.1).
Phiếu này chỉ thêm các cột đo riêng cho từng chỉ số của 002.

Quy tắc ghi:
- Người thử ghi theo mã (P01, P02, …). Không ghi họ tên.
- Không ghi tên trẻ thật, kể cả khi người thử lỡ nói ra.
- Thời gian tính bằng giây. "Chạm" gồm mọi lần chạm hoặc nhấp, kể cả quay lại.

## 1. SC-001 — Tạo hồ sơ kèm một người giám hộ (N1)

Đạt khi ≥ 90% người thử (quản lý CN, hành chính) tạo xong trong ≤ 180 giây và không cần trợ giúp.

| Mã người | CN | Vai trò | Thiết bị (hãng/đời) | Thời gian (giây) | Chạm | Lỗi | Cảnh báo trùng hiểu đúng? (C/K/–) | Hoàn thành (Tự/Trợ giúp/Không) | Dễ (1–5) | Ghi chú |
|---|---|---|---|---|---|---|---|---|---|---|
| P01 | | | | | | | | | | |

Kết quả: ___ / ___ người đạt (≤ 180 giây, tự làm) = ___ % → SC-001 **Đạt / Không đạt / Chưa đủ dữ liệu**.

## 2. SC-006 — Tìm thông tin trên thẻ trẻ (N2)

Đạt khi ≥ 80% lượt thử của giáo viên tìm thấy thông tin trong ≤ 10 giây và ≤ 2 lần chạm. Mỗi người có 4 lượt.

| Mã người | CN | Vai trò | Lượt | Thông tin cần tìm | Thời gian (giây) | Chạm | Đúng? (C/K) | Đạt lượt? (≤ 10 giây, ≤ 2 chạm, đúng) | Ghi chú |
|---|---|---|---|---|---|---|---|---|---|
| P0_ | | GV | 1 | Lưu ý an toàn | | | | | |
| P0_ | | GV | 2 | Sở thích | | | | | |
| P0_ | | GV | 3 | Điểm mạnh | | | | | |
| P0_ | | GV | 4 | Nhu cầu hỗ trợ | | | | | |

Kết quả: ___ / ___ lượt của giáo viên đạt = ___ % → SC-006 **Đạt / Không đạt / Chưa đủ dữ liệu**.
Ghi riêng lượt của chuyên gia. Lượt của chuyên gia không tính vào SC-006.

## 3. SC-002 — Nhập 150 trẻ từ Excel (N3)

Đạt khi toàn bộ luồng ≤ 20 phút, 100% dòng lỗi cài sẵn được phát hiện và hiển thị, và 0 hồ sơ trùng được tạo.

| Mã người | CN | Tệp giả lập | Ánh xạ (phút) | Xem trước + sửa lỗi (phút) | Xử lý trùng (phút) | Xác nhận (phút) | Tổng (phút) | Lỗi cài sẵn thấy được / tổng | Trùng tạo ra | Hoàn thành | Ghi chú |
|---|---|---|---|---|---|---|---|---|---|---|---|
| P0_ | | | | | | | | / | | | |

Sau buổi, đối chiếu "trùng tạo ra" bằng báo cáo của lô. Không đếm bằng mắt.

## 4. Nhiệm vụ bổ sung (N4–N7)

| Mã người | CN | Vai trò | Nhiệm vụ | Thời gian (giây) | Chạm | Lỗi | Chọn sai phương thức hoặc mục đích? (C/K) | Hoàn thành | Dễ (1–5) | Ghi chú (gồm chỗ vướng vì khoảng trống đã biết) |
|---|---|---|---|---|---|---|---|---|---|---|
| P0_ | | | N4 xác minh giám hộ | | | | | | | |
| P0_ | | | N5 ghi đồng ý | | | | | | | |
| P0_ | | | N6 mở có lý do / xác minh | | | | | | | |
| P0_ | | | N7 con của tôi | | | | | | | |

## 5. SC-008 — Tổng hợp 7 chi nhánh

Dùng Bảng A, B và C của bộ kit §5.2. Thêm hai dòng sau vào cuối Bảng A:

| Chỉ tiêu SC-008 | Mục tiêu | Thực tế |
|---|---|---|
| Số người thử (tổng; mỗi CN ≥ 1 QL, 1 GV, 1 CG) | ≥ 14, đủ 7 CN | ___ người / ___ CN; CN thiếu vai trò: ___ |
| Tác vụ tự hoàn thành, tính trên mọi nhiệm vụ | ≥ 80% | ___ % |
| Vấn đề mức Nghiêm trọng còn mở | 0 trước khi chốt plan UI | ___ |

## 6. SC-012 — Hiệu năng trên thiết bị thật (tùy chọn)

Số đo tự động trên Chromium mô phỏng 4G đã có ở [`hieu-nang-sc012.md`](hieu-nang-sc012.md). Mục này ghi số đo trên **điện thoại thật** của chi nhánh để đối chiếu.

Cách đo: mở trang lần đầu trong ngày, khi chưa có cache. Bấm giờ từ lúc chạm cho tới khi thấy tiêu đề "N trẻ" (danh sách), hoặc thấy mục "Lưu ý an toàn" (thẻ trẻ). Đo 3 lần và lấy trung vị.

| CN | Thiết bị (hãng/đời, năm) | Mạng (4G/Wi-Fi, số vạch) | Trang | Lần 1 (giây) | Lần 2 | Lần 3 | Trung vị | ≤ 3 giây? |
|---|---|---|---|---|---|---|---|---|
| | | | Danh sách (QL CN) | | | | | |
| | | | Thẻ trẻ (GV) | | | | | |

## 7. Giới hạn của kết quả

Ghi theo bộ kit §5.2, "Giới hạn của kết quả":
- số người thực tế;
- vai trò còn thiếu;
- chi nhánh còn thiếu;
- thiết bị chưa thử;
- các nhiệm vụ bị ảnh hưởng bởi khoảng trống đã biết ((a), (b), (c), (e), (f) trong `acceptance-report.md`).
