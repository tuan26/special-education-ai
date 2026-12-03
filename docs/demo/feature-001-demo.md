# Hướng dẫn chạy demo Feature 001 trên máy local

> Toàn bộ dữ liệu là **giả lập**. Tên tổ chức và người dùng đều có hậu tố "(giả lập)", e-mail dùng tên miền
> `example.test`. Không nhập dữ liệu trẻ thật.
> Ảnh giao diện: [`docs/screenshots/001/index.html`](../screenshots/001/index.html) (32 ảnh, desktop 1280 và điện thoại 360).

## 1. Khởi động

Yêu cầu: Node 22, pnpm 10, Docker.

```bash
cp .env.example .env
```

Mở `.env` và điền giá trị giả lập: mật khẩu role DB từ 12 ký tự, mỗi khóa `*_KEY_V1` từ 32 ký tự.

```bash
docker compose --env-file .env -f infra/compose/dev.yml up -d
```

```bash
pnpm install && set -a && . ./.env && set +a
```

```bash
pnpm db:bootstrap && pnpm db:migrate && pnpm db:seed:synthetic
```

Mỗi lệnh dưới đây chạy trong một cửa sổ terminal riêng (nạp `.env` như trên trước khi chạy):

```bash
pnpm --filter @sea/api dev
```

```bash
pnpm --filter @sea/api dev:worker
```

```bash
pnpm --filter @sea/web dev
```

| Địa chỉ | Dùng để |
|---|---|
| http://localhost:3000 | Ứng dụng web |
| http://localhost:8025 | Hộp thư thử nghiệm Mailpit: xem e-mail mời, đặt lại mật khẩu, thông báo bảo mật |
| http://localhost:3000/api/v1/health/ready | Kiểm tra API đã sẵn sàng |

## 2. Tài khoản demo

Mật khẩu chung: **`Demo giả lập 2026!`**

| Vai trò | Đăng nhập | Tổ chức | Cần MFA |
|---|---|---|---|
| Quản trị viên hệ thống (QT SaaS) | `quantri@example.test` | — | Có |
| Chủ trung tâm | `chu.anhduong@example.test` | Ánh Dương (3 cơ sở) | Có |
| Chủ trung tâm | `chu.hoamai@example.test` | Hoa Mai (2 cơ sở) | Có |
| Quản lý chi nhánh | `quanly.q1@example.test` | Ánh Dương, Cơ sở Quận 1 | Có |
| Chuyên gia (2 cơ sở) | `chuyengia.mai@example.test` | Ánh Dương | Không |
| Chuyên gia + giáo viên (2 tổ chức) | `chuyengia.hung@example.test` | Ánh Dương / Hoa Mai: dùng để demo màn hình chọn vai trò | Không |
| Hành chính | `hanhchinh.thao@example.test` | Ánh Dương | Không |
| Giáo viên (không e-mail) | `gv.demo01` | Ánh Dương | Không |
| Phụ huynh (không e-mail) | `ph.demo01` | Ánh Dương | Không |

**Đăng nhập tài khoản có MFA:**

- Lần seed đầu tiên in ra khóa MFA của từng tài khoản. Nhập khóa này vào ứng dụng xác thực (Google Authenticator,
  Microsoft Authenticator…) rồi dùng mã 6 số.
- Hoặc dùng mã khôi phục MFA giả lập: `DEMORECOVERY00` … `DEMORECOVERY09`. Mỗi mã chỉ dùng được một lần. Khi còn
  2 mã trở xuống, ứng dụng hiện cảnh báo.
- Mã khôi phục tài khoản của `gv.demo01` và `ph.demo01` (luồng "Quên mật khẩu" khi không có e-mail):
  `DEMOACCOUNT0` … `DEMOACCOUNT4`.

## 3. Đặt lại dữ liệu giả lập

Dùng khi đã tiêu hết mã khôi phục, đã đổi mật khẩu hoặc muốn demo lại từ đầu. Lệnh đầu xóa toàn bộ DB local.

```bash
docker compose --env-file .env -f infra/compose/dev.yml down -v
```

```bash
docker compose --env-file .env -f infra/compose/dev.yml up -d && pnpm db:bootstrap && pnpm db:migrate && pnpm db:seed:synthetic
```

## 4. Kịch bản kiểm tra US1–US7

| US | Kịch bản | Kết quả mong đợi |
|---|---|---|
| US1 — Khởi tạo tổ chức | Đăng nhập `quantri@example.test`, tạo "Trung tâm Demo (giả lập)", mời Chủ TT bằng `demo@example.test`. Mở Mailpit, bấm liên kết, đặt mật khẩu, thiết lập MFA | Chủ TT thấy menu Tổng quan, Chi nhánh, Nhân sự, Nhật ký, Cài đặt. QT SaaS chỉ thấy số liệu quản trị, không thấy dữ liệu trẻ |
| US2 — Chi nhánh, nhân sự | Đăng nhập `quanly.q1@example.test`, vào Nhân sự, chọn Thêm người, tạo phụ huynh không có e-mail. Sau đó trang đăng nhập → "Kích hoạt bằng mã" | Tên đăng nhập do hệ thống tự tạo (ví dụ `ph.482731`). Phiếu kích hoạt hiện một lần. Kích hoạt bằng mã buộc đặt mật khẩu mới (từ 10 ký tự, chặn mật khẩu phổ biến) |
| US3 — Tách biệt dữ liệu | Quản lý Quận 1 mở Nhân sự; thử đổi ID cơ sở trong địa chỉ/request sang Thủ Đức. Đăng nhập `chuyengia.hung@example.test` để thấy màn hình chọn tổ chức/vai trò | Chỉ thấy nhân sự Cơ sở Quận 1; ID ngoài phạm vi trả 404 và có ghi nhật ký. Đổi ngữ cảnh không lẫn dữ liệu giữa hai tổ chức |
| US4 — Tài khoản và phiên | Đăng nhập `gv.demo01` ở hai trình duyệt; ở trình duyệt 1 vào Cá nhân → Phiên đăng nhập → đăng xuất phiên kia. Chủ TT vô hiệu hóa một nhân sự đang đăng nhập | Trình duyệt 2 bị đăng xuất ở thao tác kế tiếp. Thiết bị mới có thông báo bảo mật, thiết bị đầu tiên không có |
| US5 — Nhật ký kiểm toán, xuất dữ liệu | Chủ TT mở Nhật ký, lọc theo hành động. Sau đó vào Xuất dữ liệu, chọn XLSX | Có sự kiện đăng nhập, mời, tạo tài khoản, khôi phục; không hiển thị bí mật. Xuất dữ liệu yêu cầu nhập lại mật khẩu và mã MFA; tệp tiếng Việt đúng, chỉ có dữ liệu tổ chức mình; liên kết tải hết hạn sau 5 phút |
| US6 — Thông tin tổ chức, module | Chủ TT → Cài đặt: sửa thông tin tổ chức, bật/tắt module | Thông tin mới hiển thị ngay; mỗi thay đổi có một dòng trong Nhật ký |
| US7 — Khôi phục | `ph.demo01` → Quên mật khẩu → dùng `DEMOACCOUNT0`. Chủ TT dùng `DEMORECOVERY01` thay mã MFA | Mọi phiên cũ bị thu hồi, có thông báo bảo mật. Mã đã dùng không dùng lại được |
| Điện thoại | DevTools, khung 360 px, đăng nhập `gv.demo01` | Menu giáo viên 5 mục, không có thanh cuộn ngang |

## 5. Lưu ý

- Ảnh "Thêm người" và "Hồ sơ nhân sự" chụp trước khi tên đăng nhập chuyển sang hệ thống tự tạo. Trong ảnh còn ô
  "Tên đăng nhập", còn bản hiện tại thay ô này bằng dòng ghi chú (đã kiểm bằng E2E `stub-staff.spec.ts`). Các ảnh khác
  vẫn đúng.
- Kịch bản tua đồng hồ (hết hạn phiên) chỉ chạy được trong bộ test tự động, không áp dụng cho demo thủ công.
