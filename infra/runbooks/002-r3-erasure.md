# Runbook R3 — Xóa hồ sơ / dữ liệu theo yêu cầu (FR-018b, FR-064)

> **Phần pháp lý — chờ xác nhận trước G3 (NB-03):** điều kiện được xóa, dữ liệu phải giữ theo nghĩa vụ (và thời hạn
> giữ), căn cứ từ chối, hạn xử lý. Cho tới khi NB-03 xác nhận và 014 có chức năng tự phục vụ, **mặc định là không xóa
> dữ liệu có nghĩa vụ lưu giữ**. Chỉ diễn tập bằng dữ liệu giả lập (GIẢ LẬP).

## Ai thực hiện
- Ghi sổ: Chủ TT, QL chi nhánh, Hành chính.
- Quyết định: Chủ TT (QL chi nhánh đề xuất).
- Thao tác xóa ngoài chức năng sẵn có: kỹ sư vận hành **chỉ khi founder duyệt bằng văn bản** cho từng yêu cầu.

## Hạn xử lý
Mặc định 30 ngày từ ngày nhận. *Chờ NB-03.*

## Các bước
1. **R3.1 — Ghi sổ** loại "Xóa"; xác minh người yêu cầu như R1.2 (chưa xác minh → không làm gì thêm).
2. **R3.2 — Phân loại dữ liệu**:
   - Hồ sơ tạo nhầm trong 7 ngày đầu, chưa có đồng ý, chưa có hồ sơ khám, tài liệu hay dữ liệu từ feature khác → dùng
     chức năng xóa sẵn có (FR-064: Chủ TT/QL, lý do, xác thực lại).
   - Dữ liệu lịch sử cần lưu theo nghĩa vụ (nhật ký kiểm toán, bản ghi đồng ý/rút, sổ yêu cầu dữ liệu, sự kiện dòng thời
     gian S1) → **không xóa**; ghi lý do khi trả lời.
   - Dữ liệu còn lại → bước R3.3.
3. **R3.3 — Thay thế tạm bằng hạn chế xử lý.** Ghi nhận rút các mục đích liên quan (nếu người yêu cầu đồng ý) để dữ liệu
   bị ẩn ngay theo R4; chuyển trẻ sang "Đã nghỉ" nếu phù hợp.
4. **R3.4 — Xóa vĩnh viễn (nếu NB-03 cho phép):** lập phiếu gồm id trẻ, phạm vi bảng/tệp, lý do; founder duyệt;
   kỹ sư thực hiện bằng script có review qua công cụ `ops:manual-erasure` (mục "Công cụ R3.4" bên dưới) — script và
   audit `ops.manual_erasure` nằm trong **một** giao dịch; kiểm tra bản sao lưu theo `backup-restore.md` (bản sao lưu cũ
   hết hạn theo chu kỳ, không sửa từng bản). *Chưa được phép trước G3.*
5. **R3.5 — Đóng** "Hoàn tất" (ghi phạm vi đã xóa/ẩn) hoặc "Từ chối có lý do" (ghi căn cứ giữ lại).

## Công cụ R3.4 — `ops:manual-erasure` (T198, FR-074)
1. Chuẩn bị 2 tệp (không đưa vào repo, không chứa dữ liệu thật ngoài máy vận hành):
   - `scope.json`: phạm vi = bảng → danh sách id, ví dụ `{"students": ["<id>"], "guardians": ["<id>"]}`. Chỉ các bảng
     của 002 trong danh sách cho phép (migration 0035); **không** ghi tên, số điện thoại, nội dung.
   - `script.sql`: script đã review (không có `COMMIT/ROLLBACK/BEGIN` — công cụ tự giữ giao dịch).
2. Chạy thử (hoàn tác toàn bộ, không ghi audit):
   `pnpm --filter @sea/api ops:manual-erasure -- --org <id tổ chức> --student <id trẻ> --scope scope.json --script script.sql --reason <mã> --approval <số phiếu> --approver <id người duyệt> --dry-run`
3. Chạy thật: cùng lệnh, bỏ `--dry-run`. Đặt `SEA_OPERATOR` = tên ca trực/người vận hành.
   - `--reason` là **mã**: `guardian_request`, `retention_expired`, `created_by_mistake`, `legal_obligation` (không nhận
     văn bản tự do).
   - `--approval`: số phiếu duyệt (A–Z, 0–9, `.` `_` `/` `-`, 3–40 ký tự), ví dụ `PHIEU-2027-001`.
   - `--approver`: id tài khoản người duyệt — quản trị nền tảng (founder) hoặc Chủ TT của tổ chức.
4. Công cụ: khóa hồ sơ trẻ, mở cửa sổ bảo trì của giao dịch, chạy script, ghi audit `ops.manual_erasure` (đích = trẻ,
   chi nhánh lúc bắt đầu, lý do = mã; phần sau thay đổi = phạm vi, số phiếu, id người duyệt, người vận hành, SHA-256 của
   script, số bản ghi) rồi COMMIT. Script lỗi / đầu vào audit sai → hoàn tác toàn bộ, không có audit. Ghi SHA-256 in ra
   vào kết quả của mục sổ yêu cầu.
5. Audit là append-only, không có khóa ngoại tới trẻ: các sự kiện cũ của trẻ và `ops.manual_erasure` **vẫn còn sau
   khi dữ liệu cá nhân bị xóa** (script không thể xóa/sửa audit — sẽ bị từ chối và hoàn tác). Đã diễn tập bằng dữ liệu
   giả lập: `apps/api/tests/security/ops-manual-audit.test.ts`.

## Bằng chứng tối thiểu cần lưu
Mục sổ yêu cầu; phiếu duyệt của founder (lưu ngoài hệ thống, ghi số phiếu vào kết quả); danh sách phạm vi đã xóa (id,
không nội dung).

## Sự kiện audit
`dsr.created`, `dsr.updated`, `dsr.closed`; `student.deleted` (chức năng FR-064); `consent.withdrawn` nếu dùng R3.3;
`ops.manual_erasure` (R3.4, chỉ id + phạm vi + mã lý do + người duyệt).

## Giới hạn
Dữ liệu đã chuyển cho bên khác trước đó **không thể thu hồi bằng hệ thống này**; chỉ có thể thông báo cho bên nhận
(*nghĩa vụ thông báo chờ NB-03*).
