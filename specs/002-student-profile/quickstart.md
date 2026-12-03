# Quickstart — kiểm chứng feature 002

**Ngày:** 2026-12-03. Hướng dẫn chạy và kiểm chứng 002 **sau khi đã triển khai**. Không chứa code triển khai. Chi tiết:
[data-model.md](./data-model.md), [contracts/](./contracts/), [spec.md](./spec.md) (TC-01 → TC-28). Phần khởi động chung
(.env, compose, bootstrap, migrate) xem [quickstart 001](../001-foundation-auth-tenancy/quickstart.md) §1–§2.

> Chỉ dùng **dữ liệu giả lập**. Mọi tên trẻ/người giám hộ/cơ sở khám gắn "(GIẢ LẬP)". Không tải tệp thật.

## 1. Bổ sung môi trường cho 002

- Compose dev có thêm dịch vụ `clamav` (cổng nội bộ 3310). Lần đầu cần vài phút để tải chữ ký; RAM ≈ 1,2–1,6 GB.
  Không đủ RAM: đặt `MALWARE_SCANNER=fake` (chỉ cho môi trường dev/test; production bắt buộc `clamd`).
- Biến mới (giá trị giả lập): `MALWARE_SCANNER=clamd|fake`, `CLAMD_HOST`, `CLAMD_PORT`.

```bash
docker compose --env-file .env -f infra/compose/dev.yml up -d   # postgres, minio, mailpit, clamav
pnpm install && pnpm db:migrate                                 # áp dụng 0014 → 0020
pnpm db:seed:synthetic                                          # 001 + 002: tổ chức "Trung tâm Mẫu (GIẢ LẬP)", 7 CN, ≥ 140 trẻ
```

Kỳ vọng: seed in số trẻ theo chi nhánh (15–25/CN), mọi trẻ `is_synthetic = true`; seed từ chối khi `APP_ENV=production`.

## 2. Bộ test tự động

```bash
pnpm db:migrate:roundtrip      # up → down → up gồm 0014–0020
pnpm test:unit                 # levels-matrix, consent state, chuẩn hóa tên/SĐT, CSV parser, bí danh hóa
pnpm test:integration          # API + DB thật (Testcontainers)
pnpm test:isolation            # catalog, RLS fail-closed, route matrix 002, parity TS↔SQL, S3 truy vấn trực tiếp
pnpm test:security             # leak-scan (họ tên trẻ giả lập không có trong log), tệp độc hại, formula injection
pnpm test:e2e                  # Playwright 360 px / 1280 px (TC-19)
```

Báo cáo **kết quả thật** (số test chạy/đạt/bỏ qua) vào `acceptance-report.md` khi hoàn thành; test bỏ qua (ví dụ ClamAV
không có Docker) phải ghi rõ.

## 3. Kịch bản kiểm chứng thủ công (dữ liệu giả lập)

| # | Kịch bản | Tài khoản seed | Kỳ vọng | TC |
|---|---|---|---|---|
| 1 | Tạo trẻ 4 trường + 1 người giám hộ trên điện thoại 360 px; tạo lại cùng tên khác dấu | QL CN1 | Mã học sinh; trạng thái "Đang tiếp nhận"; lần 2 cảnh báo trùng, cần "Đây là trẻ khác" | TC-16, TC-26 |
| 2 | Xác minh quan hệ (V1) và ghi đồng ý M1+M2 trong cùng luồng tiếp nhận | QL CN1 | Thành công một lượt; chọn V2 không được | TC-28, TC-23 |
| 3 | HC thử ghi đồng ý từ quan hệ chưa xác minh | HC CN1 | `422 relationship_not_verified` | TC-28 |
| 4 | Phân công GV A (giáo viên chính) và CG B (chuyên gia phụ trách); GV A mở "Học sinh" | QL CN1 → GV A | Chỉ thấy trẻ được phân công; thẻ trẻ ≤ 2 chạm; không thấy yếu tố gia đình | TC-01, TC-27 |
| 5 | CG B thêm hồ sơ khám + tệp PDF giả lập; CG B tự xác minh | CG B | Bị từ chối (người thứ hai); tệp "Đang kiểm tra" → "Sạch" | TC-04, TC-12 |
| 6 | Chủ TT mở hồ sơ khám: không lý do → siêu dữ liệu; có lý do → nội dung; chờ 30 phút (đồng hồ test) | Chủ TT | Siêu dữ liệu / nội dung + audit / hết hạn | TC-21 |
| 7 | CG B chia sẻ khuyến nghị (biên tập); GV A xem; CG B tạo bản đính chính | CG B → GV A | GV thấy bản chia sẻ "Theo [cơ sở], ngày …"; sau đính chính, bản chia sẻ tự thu hồi | TC-27 |
| 8 | Rút M2 của trẻ | QL CN1 | Không tạo hồ sơ khám mới; hồ sơ hiện có ẩn (trừ Chủ TT/người xử lý); mục "Xử lý sau rút đồng ý" có hạn; lưu ý an toàn sức khỏe vẫn hiện, gắn "cần rà soát" | TC-07 |
| 9 | Liên kết tài khoản Phụ huynh P (trùng SĐT) → chưa xác minh → xác minh → thu hồi | QL CN1 / PH P | P không thấy trẻ → thấy "Con của tôi" tối thiểu → mất quyền thao tác kế tiếp | TC-03, TC-23 |
| 10 | Nhập 3 tệp giả lập ở `apps/api/tests/fixtures/imports/` (150 dòng, lỗi và trùng cài sẵn); nhập lại cùng tệp; hoàn tác | QL CN3 | Lỗi đúng dòng; 0 trùng; tệp nhập lại nhận diện; hoàn tác đúng FR-063; đo thời gian ≤ 20 phút | TC-10, SC-002 |
| 11 | Nhập `.xlsm`, tệp có công thức, ZIP vượt giới hạn | QL CN3 | Từ chối / chỉ giá trị + "Cảnh báo" / từ chối | TC-24 |
| 12 | Chuyển trẻ CN1 → CN3 (đề nghị/chấp nhận) | QL CN1 → QL CN3 | GV CN1 mất quyền; lịch sử 2 đoạn; nhắc cấp vai trò PH ở CN3 | TC-15 |
| 13 | Xuất danh sách CN1, bản bí danh hóa, trọn bộ một trẻ không có mở lý do | QL CN1 | Đúng phạm vi; 0 định danh/văn bản tự do; gói không có S3 | TC-13 |
| 14 | Chủ TT mở "Lịch sử truy cập" của trẻ ở kịch bản 5–7 | Chủ TT | Thấy đủ sự kiện, không nội dung | TC-14 |

## 4. Kiểm chứng với 7 chi nhánh (người thật, dữ liệu giả lập — không chặn phát triển)

Kịch bản, phiếu ghi và tổng hợp ở `specs/002-student-profile/validation/` (tạo trong task kiểm chứng). Đo: thời gian tạo hồ
sơ (SC-001), tìm thông tin trên thẻ trẻ (SC-006), import 150 dòng (SC-002), xác minh giám hộ, thông tin còn thiếu, khác
biệt nghiệp vụ giữa chi nhánh. Ghi số người thử thực tế (mục tiêu ≥ 14) và giới hạn kết quả; đưa phản hồi vào backlog.
