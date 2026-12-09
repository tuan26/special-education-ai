# Đo hiệu năng SC-012 — danh sách trẻ và thẻ trẻ (T159)

**Ngày đo:** 2026-12-07. **Người đo:** agent Lane G (tự động, Playwright). **Dữ liệu:** giả lập (GIẢ LẬP), không có trẻ thật.

## Cách đo

- Spec: `apps/web/tests/perf/student-list-load.spec.ts`, chạy với hệ thống thật (`apps/web/playwright.full-002.config.ts`):
  web build production (`next start`), API + worker thật, PostgreSQL 16 trong Docker, seed `pnpm db:seed:synthetic`.
- Lệnh: `SEED_1400=1 pnpm --filter @sea/web exec playwright test --config playwright.full-002.config.ts tests/perf --project mobile-360`
  (sau `next build`).
- Khối lượng: `SEED_1400=1` bổ sung trẻ giả lập để **mỗi chi nhánh đúng 200 trẻ, tổng 1.400** (test đầu tiên của spec kiểm tra
  lại con số này trong DB). 25 trẻ bổ sung ở Cơ sở Hoàn Kiếm được phân công cho giáo viên seed (lớp ~31 trẻ).
- Hồ sơ thiết bị: 360×780, DPR 2,625, cảm ứng; **CPU chậm 4 lần**; mạng "4G nhanh" mô phỏng qua CDP: 150 ms RTT,
  ~9 Mbps tải xuống, 1,5 Mbps tải lên; tắt cache (mỗi lần đo là tải lạnh trong context mới, phiên đã đăng nhập).
- "Dùng được" = tiêu đề danh sách kèm số trẻ hiện ra (danh sách) / vùng "Lưu ý an toàn" hiện ra (thẻ trẻ). Mỗi màn hình đo
  3 lần, lấy trung vị. Ngân sách SC-012: ≤ 3.000 ms.

## Kết quả thật (lần chạy 2026-12-07)

| Màn hình | Trung vị | 3 lần đo (ms) | Dữ liệu API học sinh | Đạt ≤ 3 s |
|---|---|---|---|---|
| Danh sách — quản lý chi nhánh (chi nhánh 200 trẻ) | 2.499 ms | 2.400 · 2.799 · 2.499 | ≈ 47 KB | Đạt |
| Danh sách — chủ trung tâm (1.400 trẻ, trang đầu) | 2.337 ms | 2.337 · 2.245 · 2.724 | ≈ 60 KB | Đạt |
| Học sinh của tôi — giáo viên (~31 trẻ) | 2.149 ms | 2.166 · 2.129 · 2.149 | ≈ 15 KB | Đạt |
| Thẻ trẻ — giáo viên | 2.094 ms | 2.204 · 2.094 · 1.861 | ≈ 3 KB | Đạt |
| Tổng quan trẻ — chuyên gia | 1.879 ms | 1.879 · 1.811 · 2.255 | ≈ 5 KB | Đạt |

Lần chạy trước đó cùng ngày (cùng cấu hình) cho số tương tự: quản lý 2.242, chủ TT 2.329, giáo viên 2.036, thẻ trẻ 2.172 ms.

## Giới hạn — đọc trước khi dùng số này

- Máy dev 4 vCPU, 15 GB RAM; API, DB và trình duyệt cùng một máy. Độ trễ mạng chỉ là mô phỏng (150 ms RTT), **không** có
  độ trễ thật tới máy chủ production, không có TLS thật, không có CDN.
- CPU chậm 4× là mô phỏng điện thoại tầm trung, không thay cho đo trên máy Android thật. Cần đo lại trên 1–2 máy thật của
  chi nhánh trong đợt kiểm thử UX (`kich-ban.md`), ghi vào `phieu-ghi.md`.
- Danh sách tải trang đầu (phân trang theo con trỏ), không tải cả 200/1.400 trẻ một lần; số đo là thời gian tới khi danh sách
  dùng được, đúng định nghĩa SC-012.
- Biên an toàn còn ~0,5 s ở danh sách quản lý chi nhánh (lần chậm nhất 2.799 ms): theo dõi khi thêm cột/bộ lọc.
