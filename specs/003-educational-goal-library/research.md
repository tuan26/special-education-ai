# Research — Feature 003 Thư viện giáo dục

**Ngày:** 2026-12-08. Nghiên cứu chuyên môn (nguồn, giấy phép, taxonomy, cấu trúc mục tiêu/hoạt động, chỉ số, quy trình kiểm
định, quy tắc AI) đã có ở `docs/research/003-education-library-research.md` (bản 2) — **không chép lại ở đây**; tệp này chỉ ghi
các quyết định kỹ thuật và chuyên môn đã chốt cho plan, kèm lý do và phương án đã loại.

## R3-01 Một bộ bảng cho thư viện chung và thư viện riêng

- **Decision:** bảng `library_*` có `organization_id NULL` (thư viện chung) hoặc khác NULL (riêng); lớp registry mới
  `shared_catalog`; RLS đọc chung chỉ khi Published/Deprecated, ghi chung chỉ qua `app_platform` + vai trò thư viện nền tảng.
- **Rationale:** cùng cấu trúc, cùng tìm kiếm, cùng contract AI; truy vấn hợp nhất "chung + riêng của tôi" đơn giản; sao chép
  thành bản nháp riêng là INSERT cùng bảng với `derived_from`.
- **Alternatives:** (a) hai bộ bảng — gấp đôi schema/test, dễ lệch; (b) thư viện chung là dữ liệu của một tenant "hệ thống" —
  lẫn nội dung sản phẩm với dữ liệu tenant, trái D-42; (c) lớp `global` không RLS — để lộ Draft của thư viện chung.

## R3-02 Phiên bản và trạng thái

- **Decision:** `library_items` (định danh ổn định: loại, mã, phạm vi) + `library_item_versions` (mỗi phiên bản một hàng, nội
  dung có cấu trúc). Trạng thái ở phiên bản. 6 trạng thái theo spec; partial UNIQUE một `published` mỗi mục; trigger bất biến
  từ `approved` trở đi (trừ cột trạng thái/thời điểm theo hàm chuyển).
- **Rationale:** IEP tham chiếu `(mã, phiên bản)` bất biến (FR-033, FR-034); lịch sử và so sánh dễ.
- **Alternatives:** bảng lịch sử kiểu audit (khó truy vấn phiên bản cụ thể); event sourcing (quá phức tạp — Hiến chương VIII).

## R3-03 Lưu nội dung có cấu trúc

- **Decision:** cột chung (tiêu đề, mô tả, lĩnh vực, mức bằng chứng, giới hạn, an toàn) + bảng con chuẩn hóa cho phần cần
  lọc/tham chiếu (kỹ năng nền, liên kết mục tiêu–hoạt động, thẻ, nguồn, giáo cụ, bối cảnh) + `jsonb` có schema Zod cho phần
  chỉ hiển thị (các bước hoạt động, điều chỉnh độ khó, cách hỗ trợ theo mức, điều chỉnh theo sở thích).
- **Rationale:** lọc nhanh bằng index; phần trình bày linh hoạt mà vẫn kiểm tra được.
- **Alternatives:** toàn bộ jsonb (khó lọc, khó RLS tham chiếu); toàn bộ bảng con (quá nhiều bảng cho dữ liệu chỉ hiển thị).

## R3-04 Tìm kiếm tiếng Việt

- **Decision:** cột `search_text` chuẩn hóa không dấu ở ứng dụng (dùng chung hàm của 002), index GIN `gin_trgm_ops`; truy vấn
  `search_text % q` / `ILIKE` theo từ + mở rộng đồng nghĩa từ `library_terms`; lọc bằng bảng thẻ có index.
- **Rationale:** không dịch vụ ngoài, chi phí 0; đủ cho ≤ vài nghìn mục/tổ chức (SC-003); `pg_trgm` chịu lỗi gõ.
- **Alternatives:** `unaccent` + full-text (`unaccent` không IMMUTABLE trong index, cấu hình tiếng Việt không có sẵn);
  Meilisearch/Elasticsearch (chi phí, kênh tenant isolation mới).

## R3-05 Đồ thị kỹ năng nền

- **Decision:** bảng cạnh `library_skill_prerequisites (target_version_id, prerequisite_item_id, kind REQUIRED|SUPPORTIVE)`;
  kỹ năng nền tham chiếu **mục** (không phiên bản) để không phải sửa cạnh khi kỹ năng nền ra phiên bản mới; kiểm tra chu trình
  bằng CTE đệ quy trên các phiên bản hiện hành + bản đang gửi.
- **Rationale:** đồ thị nhỏ; kiểm tra khi gửi kiểm định/công bố đủ nhanh.

## R3-06 Chỉ số và tiêu chí

- **Decision:** danh mục loại chỉ số cố định trong mã (11 loại FR-020) + schema tiêu chí theo từng loại (Zod discriminated
  union) lưu trong phiên bản mục tiêu; thang mức hỗ trợ `library_support_scale` mã cố định, tên hiển thị theo tổ chức (D-18
  mặc định).
- **Rationale:** 005/007 cần định nghĩa ổn định; kiểm tra tương thích tiêu chí–chỉ số ở domain (FR-022).

## R3-07 Kiểm định độc lập

- **Decision:** quyết định kiểm định ghi ở `library_reviews`; hàm `library_transition` từ chối `approved` khi người kiểm định =
  người biên soạn của phiên bản và chính sách yêu cầu độc lập (thư viện chung: luôn); cờ chuyên ngành (OT/SLP/BEHAVIOR) đòi
  thêm một quyết định của người có chuyên ngành đó trước khi công bố (FR-018, FR-031).
- **Rationale:** thực thi ở tầng dữ liệu, không chỉ UI.

## R3-08 Contract `LibraryQuery`

- **Decision:** interface TypeScript trong `modules/library/index.ts`, thân gọi hàm SQL `SECURITY DEFINER` hẹp lọc tenant +
  Published + mức A–C; trả DTO có mã, phiên bản, nguồn; không nhận định danh trẻ (xem `contracts/library-query.md`).
- **Rationale:** 004/010 dùng trong cùng monolith; lọc ở DB đáp ứng Hiến chương VI kênh (6).

## R3-09 Nhập/xuất thư viện riêng

- **Decision:** xuất qua khung xuất 001 (CSV/XLSX một bảng mỗi loại + JSON đầy đủ); nhập: tải tệp → quét → đọc bằng
  `spreadsheetReader` của `imports` qua `index.ts` → xem trước lỗi theo dòng → tạo mục Draft. Không dùng staging nhập trẻ.
- **Rationale:** tái dùng, không tạo luồng trùng.

## R3-10 Nguồn và giấy phép — trạng thái tra cứu

- Các host `www.who.int`, `ncaep.fpg.unc.edu`, `afirm.fpg.unc.edu`, `www.cdc.gov`, `pmc.ncbi.nlm.nih.gov`, `link.springer.com`,
  `vbpl.vn`, `www.nice.org.uk`, `teacch.com` **vẫn không truy cập được** từ môi trường ngày 2026-12-08 (kiểm bằng HTTP, không
  phản hồi). Bảng giấy phép ở nghiên cứu bản 2 mục 1.1 giữ nguyên mức xác minh; câu hỏi Q13 (mở host) còn mở.
- Phân biệt phương pháp / thực hành / chương trình / công cụ đánh giá / hướng dẫn: theo nghiên cứu mục 2, phản ánh ở FR-059.
- Thẻ thực hành dựa trên bằng chứng: Hume et al. 2021 (CC BY 4.0) là nguồn chính (nghiên cứu mục 1.3).
