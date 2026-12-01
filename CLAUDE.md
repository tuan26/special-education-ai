# Hướng dẫn cho AI Coding Agents — Special Education AI SaaS

Đọc theo thứ tự trước khi làm bất cứ việc gì:
1. `.specify/memory/constitution.md` — Hiến chương (ưu tiên cao nhất).
2. `docs/product/product-backlog.md` — Epic/Feature/Release, ma trận truy vết FR.
3. `docs/decisions/decisions-for-approval.md` — quyết định đã/chưa được founder duyệt.
4. `specs/<feature>/` — spec, plan, tasks của feature đang làm (`.specify/feature.json` chỉ feature hiện hành).

## Quy tắc bắt buộc

- **Ngôn ngữ:** tài liệu, spec, báo cáo, câu hỏi, giao diện người dùng = tiếng Việt. Mã nguồn, tên
  biến/class/API/bảng, commit message = tiếng Anh.
- **Quy trình Spec-Kit (v1.4.5):** `/speckit-constitution`, `/speckit-specify`, `/speckit-clarify`,
  `/speckit-plan`, `/speckit-checklist`, `/speckit-tasks`, `/speckit-analyze`, `/speckit-implement`,
  `/speckit-converge`. Không bịa lệnh khác.
- Không viết production code cho feature chưa có spec được founder duyệt và plan.
- Không đổi yêu cầu trong spec khi đang triển khai; phát hiện mâu thuẫn → dừng và hỏi.
- Không dùng dữ liệu trẻ thật ở bất kỳ đâu ngoài production. Dữ liệu mẫu phải là giả lập và được đánh dấu.
- Mọi truy vấn dữ liệu tenant đi qua tenant context + kiểm tra quyền; không bỏ qua RLS.
- Module chỉ import interface công khai (`index.ts`) của module khác.
- Không tuyên bố test đạt nếu chưa chạy; báo cáo kết quả thật, kể cả khi thất bại.
- Chỉ hỏi founder về: phạm vi, kiến trúc, bảo mật/quyền riêng tư, đề xuất giáo dục, tích hợp ngoài,
  ngân sách, production. Chi tiết triển khai nhỏ: tự quyết và ghi lại trong plan.
- Không commit secret, `.env`, dữ liệu thật.

## Phối hợp nhiều agent

- Chỉ chạy song song các feature/module được đánh dấu "có thể song song" trong
  `docs/product/feature-dependencies.md`, sau khi contract chung đã merge.
- Mỗi agent chỉ sửa thư mục module được giao; thay đổi contract chung cần plan được duyệt.
- Khi ghép: chạy integration test của các module liên quan + bộ test tenant isolation.
