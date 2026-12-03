# Runbook — Phản ứng sự cố bảo mật (FR-035a)

## 1. Phát hiện (0–15 phút)
Nguồn phát hiện: email cảnh báo lỗi (`ops.error_alert`), cảnh báo chuỗi nhật ký bị sửa (`audit_chain_broken`), báo cáo
từ trung tâm, thông báo bảo mật bất thường.

## 2. Báo founder trong vòng 1 giờ
Nội dung báo: thời điểm phát hiện, dấu hiệu, phạm vi nghi ngờ (tổ chức nào, tài khoản nào), các bước đã làm.
Không gửi dữ liệu cá nhân hay bí mật qua kênh báo.

## 3. Cô lập
- Thu hồi toàn bộ phiên của một tài khoản hoặc một tổ chức (có ghi nhật ký):
  ```bash
  pnpm --filter @sea/api ops:revoke-sessions -- --user <uuid> --reason "mô tả sự cố"
  pnpm --filter @sea/api ops:revoke-sessions -- --org <uuid> --reason "mô tả sự cố"
  ```
- Tạm ngưng tổ chức: QT SaaS dùng trang Nền tảng → "Tạm ngưng" (thu hồi phiên ngay).
- Nghi lộ khóa: xoay vòng theo `secrets-rotation.md`.
- Nghi DB bị sửa: chạy job kiểm tra chuỗi; đối chiếu anchor; giữ nguyên hiện trạng (snapshot) trước khi sửa.

## 4. Khắc phục và theo dõi
Vá lỗi theo quy trình PR; khôi phục dữ liệu nếu cần (`backup-restore.md`); theo dõi cảnh báo 72 giờ.

## 5. Sau sự cố
Biên bản: dòng thời gian, nguyên nhân gốc, dữ liệu bị ảnh hưởng, nghĩa vụ thông báo theo pháp luật (chờ ý kiến luật sư —
NB-03), hành động phòng ngừa.

## Giới hạn đã biết
Người có quyền quản trị hạ tầng hoặc DB (role chủ sở hữu) có thể sửa bản ghi nhật ký **và** tính lại mã kiểm tra.
Chuỗi hash, anchor hằng ngày và bản sao lưu giúp phát hiện và thu hẹp khả năng này, nhưng **không** làm nhật ký tuyệt đối
không thể sửa. Cần tách quyền hạ tầng cho ≥ 2 người và neo anchor ra ngoài trước khi dùng dữ liệu thật (G3).
