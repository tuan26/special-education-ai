# Báo cáo kiểm tra ban đầu — Repository, môi trường, Spec-Kit

**Ngày:** 2026-12-01

## 1. Repository và Git

| Mục | Kết quả |
|---|---|
| Repository | `tuan26/special-education-ai` (GitHub) |
| Trạng thái ban đầu | **Trống** — chỉ có thư mục `.git`, chưa có commit nào |
| Nhánh làm việc | `claude/clever-cray-ox09a3` (nhánh được cấu hình cho phiên làm việc này) |
| Nhánh remote | Chưa có nhánh nào trên remote |
| Dữ liệu/cấu hình hiện hữu | Không có → không có gì bị ghi đè |

## 2. Môi trường phát triển

| Công cụ | Phiên bản |
|---|---|
| Node.js | 22.23.5 |
| pnpm, npm | có sẵn |
| Python | 3.13.18 |
| uv / uvx | 0.11.32 |
| Docker | có sẵn |
| Git | có sẵn |
| Chromium + Playwright | có sẵn (dùng cho E2E test) |

## 3. Spec-Kit

- Spec-Kit **chưa được cài** trong môi trường. Đã cài CLI `specify` từ repository chính thức
  `github/spec-kit`, **ghim phiên bản phát hành v1.4.5** (bản phát hành mới nhất tại thời điểm kiểm
  tra; bản trên nhánh main là 1.4.6.dev0 nên không dùng).
- Khởi tạo: chạy `specify init` với tích hợp Claude, script `sh` vào thư mục tạm, rồi sao chép vào
  repository ở chế độ **không ghi đè** (không dùng `--force`) để tuân thủ yêu cầu không ghi đè dữ
  liệu hiện hữu.
- Không có `.specify/extensions.yml` → không có extension hook.
- Đánh số feature: `sequential` (001, 002, …).

### Lệnh Spec-Kit được hỗ trợ (dạng skill của Claude Code, thư mục `.claude/skills/`)

| Lệnh | Vai trò | Bắt buộc |
|---|---|---|
| `/speckit-constitution` | Tạo/cập nhật Hiến chương | ✔ |
| `/speckit-specify` | Viết spec feature | ✔ |
| `/speckit-clarify` | Hỏi làm rõ trước khi lập kế hoạch | Tùy chọn (khuyến nghị) |
| `/speckit-plan` | Kế hoạch kỹ thuật | ✔ |
| `/speckit-checklist` | Checklist chất lượng yêu cầu | Tùy chọn |
| `/speckit-tasks` | Chia nhiệm vụ | ✔ |
| `/speckit-analyze` | Kiểm tra nhất quán chéo tài liệu | Tùy chọn (khuyến nghị) |
| `/speckit-implement` | Triển khai | ✔ |
| `/speckit-converge` | Đánh giá code hiện có, bổ sung task còn thiếu | Tùy chọn |

Các lệnh CLI: `specify init | check | version | extension | integration | preset | workflow | …`.

Ánh xạ quy trình mục 8.3 Master Requirements: Specify → `/speckit-specify`; Clarify →
`/speckit-clarify`; Plan → `/speckit-plan`; Tasks → `/speckit-tasks`; Analyze → `/speckit-analyze`;
Implement → `/speckit-implement`; Test/Review/Document/Phê duyệt → quy trình PR + CI + founder.

## 4. Những việc đã thực hiện

1. Cài Spec-Kit v1.4.5, khởi tạo cấu trúc `.specify/` và `.claude/skills/`.
2. Lưu bản gốc Master Requirements v2.0 vào `docs/product/` để truy vết.
3. Viết Hiến chương v1.0.0 (12 nguyên tắc của mục 8.2).
4. Product Backlog: 63/63 FR được ánh xạ vào feature và release (kiểm tra bằng script).
5. Phân tích dependency, phạm vi MVP, kiến trúc + chi phí, thiết kế UX theo vai trò.
6. Spec feature 001 + checklist chất lượng (còn 3 câu hỏi làm rõ).
7. Danh sách 22 quyết định cần phê duyệt và 14 câu hỏi nghiệp vụ.

**Chưa viết production code** — đúng yêu cầu.
