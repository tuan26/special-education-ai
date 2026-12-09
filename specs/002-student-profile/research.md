# Research — 002 Hồ sơ trẻ và kết quả đánh giá

**Ngày:** 2026-12-03 · **Plan:** [plan.md](./plan.md) · **Spec:** [spec.md](./spec.md) · **Nền:** [001 research](../001-foundation-auth-tenancy/research.md)

Định dạng mỗi mục: Quyết định / Lý do / Phương án đã cân nhắc. Mã `R2-xx` là mã cục bộ của 002; `R-xx` là mục
của research 001. Mọi lựa chọn dưới đây **chi phí 0** (thư viện mã nguồn mở, chạy trong hạ tầng sẵn có), trừ
ghi chú tài nguyên ở R2-09.

---

## R2-01 · Ranh giới module (ít module nhất)

- **Quyết định:** 3 module mới trong `apps/api/src/modules/`:
  - `students` — trẻ, đoạn theo học, chuyển chi nhánh, người giám hộ, quan hệ, liên kết tài khoản phụ huynh, phân
    công, quyền theo trẻ (S0–S3), mở có lý do, hồ sơ phát triển và các mục có cấu trúc, đánh giá giáo dục đã có,
    hồ sơ khám, khuyến nghị chia sẻ, tài liệu, dòng thời gian, nháp, xuất dữ liệu 002. Chia thư mục con
    `core/`, `guardians/`, `access/`, `records/`, `documents/`, `timeline/`, `export/`.
  - `consent` — mục đích xử lý, phiên bản văn bản đồng ý, bản ghi đồng ý/rút, **consent gate**, sổ yêu cầu dữ liệu,
    khóa nền tảng "dữ liệu thật" và khóa V2/xác minh hàng loạt (`org_data_controls`).
  - `imports` — lô nhập, staging, mẫu ánh xạ, kiểm tra tệp, job đọc/kiểm tra/áp dụng/hoàn tác.
- Mở rộng module 001 (thay đổi contract dùng chung — cần founder duyệt cùng plan này, xem plan §"Thay đổi contract 001"):
  `authz` (loại grant theo trẻ, action mới), `platform` (mục đích tệp mở rộng được, trạng thái quét mã độc, bộ
  quét, thông báo trong ứng dụng, xuất dạng gói), `db/context.ts` (thêm `app.active_role`).
- **Chống phụ thuộc vòng:** `students` gọi consent gate nên import `consent/index.ts`. `consent` cần biết quan hệ
  giám hộ đã xác minh và phạm vi chi nhánh của trẻ, nhưng **không** import `students`: nó khai báo cổng
  `ConsentSubjectDirectory` và `students` đăng ký cài đặt lúc khởi động (cùng mẫu `SubjectAccessProvider` của 001).
  `imports` import `students` (tạo/bổ sung hồ sơ qua interface công khai) và `platform`; `students` không import `imports`.
- **Lý do:** Hiến chương VIII (ít ranh giới, không vòng), consent gate là điểm dùng chung cho 004–010 và 014 sẽ mở rộng
  `consent`; import là năng lực chung có staging riêng.
- **Đã cân nhắc:** tách `guardians` thành module riêng — bị loại vì quan hệ giám hộ là nguồn quyền theo trẻ, tách ra
  tạo phụ thuộc hai chiều với `students`; tách `records`/`timeline` thành module — bị loại vì chung quy tắc quyền
  S-level và chung bảng trẻ, tách chỉ thêm interface mà không giảm rủi ro.

## R2-02 · Mô hình quyền theo phần hồ sơ (S0–S3) thực thi hai lớp

- **Quyết định:**
  - Mức truy cập cụ thể: `S0` tối thiểu · `S1` hành chính · `S2` giáo dục · `S2F` nhạy cảm gia đình (FR-025a) ·
    `S3M` siêu dữ liệu hồ sơ khám · `S3` nội dung hồ sơ khám/tài liệu y tế · `P0` trang "Con của tôi" của phụ huynh.
  - **Tầng ứng dụng:** hàm thuần `computeStudentLevels(facts)` trong `students/access/levels.ts` nhận sự kiện
    (vai trò đang chọn, phạm vi, phân công còn hiệu lực + vai trò chăm sóc, liên kết đã xác minh, phiên mở có lý do,
    trạng thái trẻ, trạng thái rút đồng ý) và trả tập mức. Mọi service gọi `assertStudentLevel(ctx, studentId, level)`
    trước khi truy vấn; kết quả ngoài phạm vi trả 404 (R-09).
  - **Tầng dữ liệu:** hàm `app_student_levels(student_id uuid) RETURNS text[]` (`SECURITY DEFINER`, `STABLE`,
    `SET search_path`, chủ sở hữu `app_owner`) cài đặt **độc lập** cùng quy tắc, đọc `app.org_id`, `app.user_id`,
    `app.active_role`. Mọi bảng dữ liệu trẻ có policy RLS `organization_id = app_current_org() AND '<mức>' =
    ANY(app_student_levels(student_id))`; bảng có mức theo dòng dùng cột `sensitivity` (cột sinh tự động hoặc cố định).
  - **Tách bảng theo mức** để RLS theo dòng đủ dùng (không cần quyền theo cột): `students` (S0) ↔ `student_details`
    (S1); `external_assessments` (S3M) ↔ `external_assessment_contents` (S3); khuyến nghị chia sẻ ở bảng riêng
    `shared_recommendations` (S2). Giáo viên không bao giờ đọc bảng nội dung S3.
  - Thiếu/sai ngữ cảnh → hàm trả mảng rỗng → 0 dòng (fail-closed, FR-033b).
  - **Parity test:** cùng bộ tình huống (vai trò × phân công × trạng thái × phiên lý do × rút đồng ý) chạy qua cả hàm
    TS và hàm SQL, so sánh từng ô (TC-05, TC-21, TC-27).
- **Lý do:** FR-025, FR-033b, Hiến chương VI ("RLS bắt buộc nhưng không phải lớp duy nhất"). Hai cài đặt độc lập
  phát hiện lỗi của nhau; tách bảng tránh view `SECURITY DEFINER` khó kiểm soát và quyền theo cột khó kiểm thử.
- **Đã cân nhắc:** (1) chỉ kiểm tra ở ứng dụng — trái FR-033b; (2) view `SECURITY BARRIER` cho từng vai trò — nhiều
  view, khó giữ đồng bộ với ma trận; (3) quyền theo cột (`GRANT SELECT(col)`) — không phân biệt được theo trẻ.
- **Chi phí hiệu năng:** hàm gọi theo dòng; quy mô pilot (≤ 200 trẻ/chi nhánh, ≤ vài trăm mục/trẻ) đo trong T-perf
  (SC-012). Nếu vượt ngưỡng: lọc trước bằng điều kiện chi nhánh/phân công trong truy vấn ứng dụng (vẫn giữ policy).

## R2-03 · Vai trò đang chọn trong ngữ cảnh DB

- **Quyết định:** mở rộng `withDbContext` (`apps/api/src/db/context.ts`) nhận thêm `activeRole?: OrgRole` và đặt
  `set_config('app.active_role', $1, true)`; hàm `app_current_role()` đọc giá trị này. Không truyền → chuỗi rỗng →
  `app_student_levels` trả rỗng (fail-closed). `withTenantTx(ctx, …)` luôn truyền `ctx.activeRole`.
- **Lý do:** FR-007 của 001 (quyền theo vai trò đang chọn) và edge case "người giữ hai vai trò": DB phải biết vai trò
  để không cho người đang ở vai trò Phụ huynh đọc S3 nhờ phân công Chuyên gia.
- **Đã cân nhắc:** suy ra vai trò từ `role_assignments` trong hàm — sai khi người dùng có nhiều vai trò.
- **Tương thích:** thay đổi cộng thêm, không đổi chữ ký cũ; job tenant (`runTenantJob`) đặt vai trò từ payload đã ký.

## R2-04 · Mở có lý do (FR-033a)

- **Quyết định:** bảng `sensitive_access_sessions`; mở = INSERT (lý do thuộc danh mục 5 mã, ghi chú 10–200 ký tự,
  `expires_at = now() + 30 phút`, `dsr_id` bắt buộc với lý do 2) và kết thúc mọi phiên còn hiệu lực khác của người
  dùng trong cùng transaction. `app_student_levels` thêm `S3` khi có phiên hợp lệ cho đúng trẻ, đúng người dùng, vai
  trò đang chọn thuộc {owner, branch_manager, specialist-tư vấn} và vai trò đó vẫn có mức `S3M` với trẻ. Rời hồ sơ:
  client gọi `DELETE /sensitive-access/current`; không gọi thì hết hạn 30 phút. Audit `student.s3.access_opened`.
  Founder FQ-2 (2026-12-03): lý do **không tạo quyền** — policy INSERT của bảng cần `S3M` với trẻ và vai trò/phân công
  phù hợp; người thiếu grant gửi lý do bị từ chối ở API (404) và DB; test âm TC-29.
- **Lý do:** thời hạn thực thi ở DB (không chỉ client); một phiên/người giúp nhật ký rõ ràng.
- **Đã cân nhắc:** token có thời hạn trong cookie — không kiểm tra được ở RLS.

## R2-05 · Đồng ý và consent gate (FR-015 → FR-020, FR-017a)

- **Quyết định:**
  - Danh mục `consent_purposes` (global, có phiên bản, M1–M5, cờ `is_ai_processing` cho M5); văn bản đồng ý của tổ chức
    ở `consent_form_versions` (tenant; nội dung mẫu đánh dấu "MẪU — CHƯA DUYỆT PHÁP LÝ" trong tổ chức giả lập).
  - Bản ghi bất biến `consent_records` + `consent_record_items` (trigger chặn UPDATE/DELETE). Trạng thái hiệu lực theo
    mục đích **tính khi đọc** bằng hàm SQL `consent_purpose_state(student_id, purpose_code)` và bản TS tương ứng:
    lấy quyết định mới nhất của **từng** quan hệ có thẩm quyền; bất kỳ `withdrawn` → `withdrawn`; có cả `granted` và
    `refused` → `conflict` (FR-020); chỉ `granted` → `granted`; không có → `none`. Không bảng cache (Hiến chương VIII).
  - **Người cho đồng ý** chỉ chọn được quan hệ `status = active`, `has_consent_authority = true`,
    `verification_status = verified` (FR-016, Clarification lần 2). Kiểm tra ở service **và** trigger
    `consent_records_guard` (đọc qua cổng SQL `students_relationship_can_consent(rel_id)`).
  - **Consent gate** (`consent/index.ts`): `checkProcessing(ctx, studentId, purpose) → { allowed, reason }` và
    `assertProcessing(...)`; lỗi hoặc thiếu dữ liệu → từ chối (fail-closed); lý do gồm `consent_missing`,
    `consent_withdrawn`, `consent_conflict`, `real_data_locked`, `unknown`. Với `M5`/mục đích AI: còn từ chối khi tổ
    chức chưa bật dữ liệu thật mà trẻ không phải giả lập (FR-017a). 002 **không** gọi dịch vụ AI; test tự động chứng
    minh gate trả "chặn" ở mọi điều kiện (TC-25).
  - Ánh xạ mục đích → thao tác bị chặn (bảng `PURPOSE_GUARDS` trong code, có test): M1 → ghi S2/S2F, mốc, phân công
    chuyên môn mới, chuyển "Đang học"; M2 → tạo hồ sơ khám, tài liệu y tế, lưu ý an toàn có nội dung sức khỏe; M3 →
    ảnh trẻ.
  - Rút đồng ý: tạo bản ghi `withdrawal`, tạo mục sổ yêu cầu loại `withdrawal_followup` (hạn mặc định 30 ngày) và
    khuyến nghị chia sẻ liên quan bị thu hồi. Dữ liệu thuộc mục đích bị ẩn bằng chính `app_student_levels` (gỡ `S2/S2F`
    khi M1 rút, `S3M/S3` khi M2 rút), trừ vai trò owner và người xử lý mục follow-up. Ngoại lệ (founder FQ-4/6, lần 3):
    chỉ mục `essential_safety` đã được người chịu trách nhiệm xác nhận căn cứ (`basis_confirmed`) còn đọc được, tối thiểu,
    như nhau cho M1 và M2; mục khác ẩn; không xóa tự động (FR-018c).
  - Kiểm tra lại trong job (FR-017b): `openConsentCheckpoint` đọc trạng thái mới nhất mỗi lần `assertStillAllowed()`
    (không cache); job đang chờ dừng ngay khi bắt đầu, job đang chạy dừng ở điểm kiểm tra kế tiếp.
- **Lý do:** 9 điểm D-02; tính khi đọc đơn giản, đúng tuyệt đối với lịch sử; quy mô nhỏ.
- **Đã cân nhắc:** bảng trạng thái hiện hành cập nhật bằng trigger — nhanh hơn nhưng thêm nguồn sai lệch; dùng hồ sơ
  đồng ý của bên thứ ba — trái D-05/Hiến chương II.

## R2-06 · Quan hệ giám hộ, xác minh và liên kết tài khoản (D-27, D-32)

- **Quyết định:** `guardians` (người liên hệ, dùng chung cho anh chị em), `guardian_relationships` (người giám hộ ×
  trẻ, cờ thẩm quyền/được liên hệ/liên hệ chính, trạng thái, **trạng thái xác minh** + phương thức + loại bằng chứng),
  `guardian_account_links` (quan hệ × membership có vai trò Phụ huynh). Phương thức V2 và xác minh hàng loạt bị khóa
  bằng `org_data_controls.guardian_v2_enabled`/`bulk_verification_enabled` (mặc định false; chỉ QT SaaS đổi, MFA + xác
  thực lại + audit). Đổi loại quan hệ hoặc cờ thẩm quyền → trigger đưa quan hệ về `unverified` và liên kết về
  `pending`. Không có đường tự động nào tạo liên kết từ trùng email/SĐT/tên (TC-23).
  Người xác minh ≠ chủ tài khoản được liên kết (CHECK trong service + trigger so `verified_by` với user của membership).
- **Lý do:** FR-026 → FR-030, FR-027a/b, FR-028.
- **Đã cân nhắc:** gộp xác minh quan hệ và liên kết thành một trạng thái — không đúng D-32 (quan hệ nhập từ Excel
  cần xác minh trước, độc lập với tài khoản).

## R2-07 · Hồ sơ phát triển và các mục có cấu trúc

- **Quyết định:**
  - `development_profile_domains`: một dòng/trẻ/lĩnh vực (9 mã ổn định, R2-20), trạng thái tường minh FR-043.
  - **Một bảng chung** `student_profile_items` với `kind` ∈ {`strength`, `interest`, `motivator`, `support_need`,
    `safety_note`, `helpful_support`, `applied_approach`, `environment_factor`, `family_priority`, `milestone`},
    cột chung (nội dung, nguồn, trạng thái, lĩnh vực, ngày ghi nhận/xảy ra) + `details jsonb` kiểm tra bằng schema Zod
    theo `kind` ở ứng dụng và CHECK khóa cho phép ở DB. Cột `sensitivity` **sinh tự động** (`S2F` cho
    `environment_factor` nhóm `family_context`/`home_routine` và `family_priority` chưa chia sẻ; còn lại `S2`).
  - `student_profile_section_states`: trạng thái từng nhóm (Có dữ liệu / Chưa biết / Chưa đánh giá / Chưa có dữ liệu /
    Không có lưu ý — chỉ cho `safety_note`).
  - `record_revisions`: lịch sử phiên bản dùng chung (append-only, có `sensitivity` sao từ đối tượng gốc) cho lĩnh vực,
    mục, mốc, khuyến nghị chia sẻ. So sánh phiên bản thực hiện ở ứng dụng (diff JSON theo trường).
  - Khóa lạc quan `version` trên mục sửa được (edge case sửa đồng thời → 409).
- **Lý do:** 13 mục MR FR-012 + 3 mục mới có cùng hình dạng; một bảng + một cơ chế phiên bản giảm mã và test
  (Hiến chương VIII). Data contract cho 004/010 trả dạng có kiểu theo `kind`.
- **Đã cân nhắc:** 10 bảng riêng — nhiều migration/policy giống hệt nhau; EAV thuần — mất kiểm tra dữ liệu.

## R2-08 · Hồ sơ khám, xác minh, đính chính, chia sẻ khuyến nghị

- **Quyết định:** `external_assessments` (S3M: loại, cơ sở, ngày, nguồn cung cấp, trạng thái xác minh, liên kết
  `corrects_id`/`superseded_by_id`) và `external_assessment_contents` (S3: kết quả nguyên văn, khuyến nghị gốc, tên công
  cụ, mã phân loại, cờ "chép một phần", nhận xét chuyên gia trung tâm — trường riêng). Trigger `ea_contents_immutable`
  chặn UPDATE nội dung khi đã xác minh; đính chính = bản ghi mới `corrects_id` + lý do, cần xác minh lại. "Người thứ hai":
  `student_org_settings.second_verifier_required` (mặc định true) → service + CHECK trigger `verified_by <> created_by`.
  `shared_recommendations` (S2): câu chữ biên tập ≤ 1.000 ký tự, chỉ tạo khi nguồn đã xác minh, chỉ Chuyên gia phụ trách;
  tự thu hồi (cột `revoked_reason = source_corrected|source_superseded|consent_withdrawn`) qua service khi các sự kiện
  tương ứng xảy ra (cùng transaction). Không có mã nào tạo/sửa/suy diễn kết quả (TC-09: test quét API/contract không có
  trường chẩn đoán đầu ra).
- **Lý do:** FR-031 → FR-037, FR-033c; tách bảng để RLS theo dòng đủ thực thi S3.

## R2-09 · Quét mã độc tệp tải lên (FR-051, FR-051a, FR-056a)

- **Quyết định:** **ClamAV** chạy trong hạ tầng (container chính thức `clamav/clamav`, giấy phép GPL-2.0, chi phí 0),
  dịch vụ `clamd` trong `infra/compose/dev.yml` và `prod.yml` (mạng nội bộ, không mở cổng ra ngoài). Module `platform`
  thêm interface `MalwareScanner { scan(stream): Promise<'clean'|'infected'|'error'> }`, adapter `ClamdScanner` tự viết
  (giao thức `INSTREAM` qua TCP, ~80 dòng, không thêm thư viện) và `FakeScanner` cho unit test (nhận mẫu EICAR).
  Luồng (cập nhật theo founder FQ-5, 2026-12-03): tải lên → lưu vào **vùng cách ly** (`org/{orgId}/quarantine/{uuid}`),
  `file_objects.scan_status = pending` → **hàng đợi** `files.scan` (pg-boss, idempotent theo `file_id`, số job đồng thời
  `CLAMD_MAX_CONCURRENCY` mặc định 1, timeout mỗi tệp, retry có giới hạn) → `clean` (rời vùng cách ly) / `infected` /
  `failed` (lỗi hoặc timeout — "chưa xác nhận an toàn", không bao giờ coi là sạch). Chỉ `clean` được đọc nội dung, cấp liên
  kết tải, xử lý ảnh, nhập (`readFileContent` chặn tập trung). Không có cấu hình bỏ qua quét ở production; `infected` → xóa nội dung khỏi kho,
  giữ dòng metadata, audit `file.malware_detected` + cảnh báo vận hành (FR-055). `freshclam` cập nhật chữ ký trong container.
  CI: một test tích hợp dùng container ClamAV thật với EICAR (chạy trong job riêng, có thể bỏ qua khi thiếu Docker,
  báo rõ là đã bỏ qua); các test khác dùng `FakeScanner`.
- **Tài nguyên (ước tính, chưa đo):** `clamd` cần khoảng **1,2–1,6 GB RAM** khi nạp chữ ký. Phương án chi phí 0:
  `clamscan` theo lô trong job (không daemon, chậm 20–40 giây/lần do nạp chữ ký).
- **Quyết định founder FQ-5 (2026-12-03): tối ưu chi phí trước.** Không nâng RAM VM khi chưa có benchmark và founder duyệt;
  không phát sinh chi phí trước khi duyệt.
- **Benchmark (task T176, kết quả ghi `specs/002-student-profile/validation/clamav-benchmark.md`):**
  - Cấu hình: VM pilot hiện tại (hoặc container giới hạn đúng RAM/CPU của VM), stack đầy đủ (API, worker, PostgreSQL, ClamAV),
    dữ liệu giả lập; tệp mẫu PDF/JPEG/HEIC/XLSX 0,1–20 MB và EICAR.
  - Hai chế độ: `clamd` thường trú; `clamscan` theo lô. Với mỗi chế độ, `CLAMD_MAX_CONCURRENCY` = 1 và 2.
  - Đo: RAM đỉnh/nền của ClamAV và toàn VM (gồm lúc `freshclam` nạp lại chữ ký), CPU, thời gian quét p50/p95 theo kích
    thước, độ dài hàng đợi khi tải 10 tệp/lần, **ảnh hưởng đến ứng dụng** (API p95 và thời gian thẻ trẻ SC-012 khi đang quét),
    có xảy ra OOM/swap không.
  - Kết luận: chọn chế độ đáp ứng FR-051a mà không vượt RAM VM; nếu cả hai không đạt, lập đề xuất nâng cấu hình (số đo,
    chi phí/tháng) để founder duyệt — không tự nâng.
  - Kết quả là số đo thật; chưa chạy thì ghi "chưa đo".
- **Đã cân nhắc:** dịch vụ quét đám mây (VirusTotal…) — gửi tệp trẻ ra ngoài, trái Hiến chương II; không quét —
  trái 001/FR-031a.

## R2-10 · Định dạng tài liệu, ảnh và HEIC

- **Quyết định:** danh sách trắng theo nội dung (`file-type`): PDF, JPEG, PNG, HEIC/HEIF. Ảnh mã hóa lại bằng `sharp`
  (đã có) để bỏ EXIF/GPS. **HEIC:** `sharp` bản dựng sẵn không giải mã HEVC → thêm `heic-decode` (giải mã thuần JS/wasm,
  chạy trong job `files.normalize_image`, giới hạn điểm ảnh) rồi mã hóa JPEG bằng `sharp`. Ghi chú giấy phép: `heic-decode`
  dùng libde265 (LGPL-3.0) — dùng phía máy chủ, không phân phối cho người dùng; cần NB-04 xác nhận khi rà soát phụ thuộc.
  Trên iOS, input `accept="image/jpeg,image/png,application/pdf"` khiến trình duyệt tự chuyển HEIC → JPEG, nên đường
  HEIC phía máy chủ chỉ là dự phòng. PDF **không** được hiển thị/kết xuất ở máy chủ; chỉ quét mã độc và tải về với
  `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`. Giới hạn 20 MB/tệp, 10 tệp/lần (stream có
  giới hạn, `@fastify/multipart` đã có).
- **Đã cân nhắc:** từ chối HEIC — trái FR-051; `libheif` tự biên dịch cho `sharp` — phức tạp triển khai.
- **Ghi nhận phụ thuộc và giấy phép (T030/T032, kiểm tra thật trong `node_modules` ngày 2026-12-04; founder yêu cầu):**

  | Gói (phiên bản ghim) | Giấy phép | Lý do dùng | Phụ thuộc gián tiếp (phiên bản, giấy phép) |
  |---|---|---|---|
  | `heic-decode` 2.1.0 | ISC | Giải mã HEIC/HEIF → điểm ảnh trong job `files.normalize_image` (sharp bản dựng sẵn không giải mã HEVC) | `libheif-js` 1.23.5 — **LGPL-3.0** (bản wasm đóng gói `libheif` + `libde265`, cũng LGPL-3.0 theo dự án gốc) |
  | `pdfkit` 0.20.2 | MIT | PDF tóm tắt trong gói xuất trọn bộ (R2-14); không kết xuất PDF người dùng tải lên | `fontkit` 2.0.4 MIT, `linebreak` 1.1.0 MIT, `png-js` 2.0.0 MIT (tệp LICENSE), `fflate` 0.8.3 MIT, `@noble/ciphers` 1.3.0 MIT, `@noble/hashes` 1.8.0 MIT |
  | `archiver` 8.0.0 | MIT | ZIP gói xuất (`registerBundleExporter`) | (đã có trong cây qua exceljs) |

  **LGPL-3.0 (`libheif-js`) — nghĩa vụ cần xác minh, không phải kết luận cấm:** dùng phía máy chủ trong SaaS, không phân phối
  bản nhị phân cho người dùng; LGPL-3.0 không có điều khoản mạng như AGPL. Nghĩa vụ cần NB-04 (rà soát pháp lý phụ thuộc)
  xác minh: (1) nếu sau này phân phối phần mềm (bản cài đặt tại chỗ, ảnh container giao cho khách) thì phải kèm thông báo
  giấy phép, mã nguồn (hoặc đề nghị cung cấp) của thư viện LGPL và cho phép thay thế/liên kết lại thư viện; (2) giữ nguyên
  thông báo bản quyền; (3) ghi danh mục giấy phép bên thứ ba. Thư viện được dùng qua interface `decodeHeic` thay được
  (file-jobs.ts), nên có thể thay bằng bộ giải mã khác nếu NB-04 yêu cầu. Trên iOS trình duyệt tự chuyển HEIC → JPEG nên
  đường HEIC chỉ là dự phòng.

## R2-11 · Nhập Excel/CSV (FR-056 → FR-063a)

- **Thư viện:** `exceljs` 4.4.0 đã có trong repo. Kiểm tra advisory ngày 2026-12-03: `pnpm audit --prod` báo
  **không có lỗ hổng đã biết**. Rủi ro còn lại: thư viện ít được bảo trì (bản cuối 2023), phụ thuộc `unzipper` 0.10.x,
  `inflight` (đã ngừng hỗ trợ). Giảm thiểu: (1) **tiền kiểm ZIP** trước khi đưa cho exceljs bằng `yauzl` (đọc central
  directory, không giải nén): ≤ 2.000 mục, tổng kích thước khai báo sau giải nén ≤ 50 MB, tỉ lệ nén từng mục ≤ 100,
  từ chối nếu có `xl/vbaProject.bin`, `[Content_Types].xml` khai báo `macroEnabled`, hoặc thư mục `xl/externalLinks/`
  (chỉ cảnh báo và bỏ qua liên kết); (2) đọc bằng `ExcelJS.stream.xlsx.WorkbookReader` với bộ đếm byte thực tế đã giải
  nén, dừng khi vượt 50 MB; (3) chỉ đọc trang tính người dùng chọn; ô công thức dùng **giá trị đã lưu** (`result`),
  không thực thi, dòng có công thức → "Cảnh báo"; bỏ qua hyperlink; (4) chạy trong worker (`app_job`), giới hạn thời gian
  job 120 giây; (5) `pnpm audit` trong CI (đã có) theo dõi advisory mới; nếu exceljs có lỗ hổng không vá, thay bằng
  bộ đọc SheetJS CE qua cùng interface `SpreadsheetReader` (ghi trong Complexity Tracking).
- **Kết quả kiểm tra phụ thuộc khi triển khai (T001, chạy thật ngày 2026-12-03):** thêm phụ thuộc trực tiếp phiên bản chính
  xác vào `apps/api/package.json`: `yauzl` 3.4.0 (MIT, phát hành 2026-06-07), `heic-decode` 2.1.0 (ISC, 2025-07-04; kéo
  `libheif-js` 1.23.5 — **LGPL-3.0**, 2026-10-04, dùng phía máy chủ, chờ NB-04), `pdfkit` 0.20.2 (MIT, 2026-08-30; **không**
  dùng 0.21.0 vì phát hành 2026-11-20, chưa đủ 2 tuần), `archiver` 8.0.0 (MIT, 2026-05-08); dev: `@types/yauzl` 3.4.0,
  `@types/pdfkit` 0.17.7, `@types/archiver` 8.0.0. Mọi gói mới trong lockfile (24 gói gồm phụ thuộc bắc cầu) có ngày phát hành
  ≤ 2026-10-22 (≥ 2 tuần). `pnpm audit --prod` → **"No known vulnerabilities found"**; `pnpm audit --prod --audit-level high`
  → mã thoát 0. Ghi nhận ngoài phạm vi 002: `sharp` 0.35.6 (phụ thuộc có sẵn của 001) có gói nhị phân `@img/*` phát hành
  2026-11-28, chưa đủ 2 tuần theo quy tắc — báo người điều phối, không đổi trong 002.
- **CSV:** tự xử lý (không thêm thư viện): phát hiện BOM; thử giải mã UTF-8 nghiêm ngặt (`TextDecoder('utf-8', { fatal: true })`),
  lỗi → `windows-1258` (Node 22 có ICU đầy đủ), người dùng chọn lại được; đoán dấu phân cách `,` `;` tab theo dòng đầu;
  parser RFC 4180 tối giản (ngoặc kép, xuống dòng trong ô) có unit test.
- **Định dạng tệp:** chỉ `.xlsx`, `.csv` (theo nội dung: ZIP có `xl/workbook.xml` hoặc văn bản không nhị phân); từ chối
  `.xls` (OLE), `.xlsb`, `.xlsm`; ≤ 10 MB, ≤ 5.000 dòng dữ liệu; quét mã độc như R2-09 trước khi đọc.
- **Luồng và trạng thái** (`import_batches.status`): `checking` → `ready_for_review` → `importing` → `completed` |
  `partially_completed` | `failed`; thêm `cancelled`, `undone`. Bước ánh xạ nằm trong `ready_for_review`
  (`mapping_confirmed_at`). Job: `imports.inspect` (đợi quét sạch, tiền kiểm, đọc dòng thô vào staging),
  `imports.validate` (áp ánh xạ, chuẩn hóa, kiểm tra, phát hiện trùng), `imports.apply` (theo khối 100 dòng, mỗi khối
  một transaction), `imports.undo`, `imports.purge` (hằng ngày).
- **Idempotent:** `import_rows (batch_id, row_number)` duy nhất; dòng đã áp có `applied_at` + `result_ref`; bảng đích
  có `import_row_id` UNIQUE nên chạy lại không tạo bản sao; khóa job `idempotencyKey = batchId:stage:attempt-group`.
  Nhận diện tệp đã nhập: `file_sha256` trùng lô `completed` cùng tổ chức → cảnh báo "Tệp đã được nhập ngày …" và mọi dòng
  khớp hồ sơ do lô cũ tạo được đánh dấu "Có thể trùng".
- **Khóa chi nhánh:** bảng `import_branch_locks (branch_id PK)` lấy khi xác nhận (một lô `importing`/chi nhánh, FR-063a),
  nhả khi kết thúc.
- **Staging và dọn dẹp:** `import_rows.raw`/`normalized` chứa dữ liệu cá nhân → xóa nội dung (giữ số dòng/trạng thái/lỗi
  không chứa giá trị) sau 7 ngày hoặc khi hủy; tệp nguồn xóa khỏi kho sau ≤ 7 ngày hoặc khi hủy; báo cáo lỗi 24 giờ.
- **Hoàn tác 48 giờ:** chỉ xóa hồ sơ do lô tạo **chưa có dữ liệu phát sinh** (kiểm tra qua interface `students`
  `listDependentsOf(studentIds)`); trường đã bổ sung trả về trống **chỉ khi giá trị hiện tại vẫn bằng giá trị đã nhập**;
  còn lại liệt kê xử lý tay (FR-063).
- **Cột S2 và đồng ý M1 (founder FQ-3, 2026-12-03):** cột điểm mạnh/sở thích/nhu cầu hỗ trợ chỉ áp vào trẻ có M1 hiệu
  lực tại lúc áp dụng (`validate` và lại trong `apply`). Trường bị từ chối: loại khỏi `raw`/`normalized` **trước** khi ghi
  staging; chỉ lưu `rejected_fields [{column, field, code}]`; hiện ở xem trước, báo cáo kết quả, báo cáo lỗi (không giá
  trị); log chỉ ghi số lượng. Nhập lại sau khi có M1: chế độ "bổ sung trường trống", bỏ qua mục trùng (trẻ + `kind` + nội
  dung đã chuẩn hóa) → idempotent.
- **Xuất báo cáo lỗi / mẫu tệp:** dùng `neutralize()` của platform (chống formula injection: tiền tố `'` cho giá trị bắt đầu
  bằng `= + - @ \t \r`), báo cáo lỗi chỉ chứa số dòng, cột, lý do, giá trị ô lỗi.
- **Đã cân nhắc:** nhập đồng bộ trong request — vượt thời gian, không phục hồi được; SheetJS bản npm cũ — có advisory.

## R2-12 · Chuẩn hóa tên tiếng Việt, trùng lặp, số điện thoại

- **Quyết định:** `normalizeVietnameseName`: NFC → bỏ dấu (NFD + loại dấu kết hợp, `đ/Đ → d`) → chữ thường → gộp
  khoảng trắng. Lưu `students.name_search`, `guardians.name_search`. Trùng FR-005: (a) `name_search` + ngày sinh (hoặc
  tháng/năm khi độ chính xác tháng); (b) mã học sinh; (c) SĐT người giám hộ (E.164) + năm sinh. Kiểm tra toàn tổ chức
  qua hàm `students_find_duplicates(...)` (`SECURITY DEFINER`, chỉ trả `student_id`, mã, chi nhánh hiện tại và cờ
  `in_scope`); ứng dụng chỉ hiển thị thông tin tối thiểu mà người dùng có quyền. Tìm kiếm danh sách: `name_search LIKE
  '%' || q || '%'` (≥ 2 ký tự) trên tập đã lọc phạm vi; không cần `pg_trgm` ở quy mô pilot.
  SĐT: chuẩn hóa về E.164 `+84…` (chấp nhận `0xxxxxxxxx`, `84…`, có khoảng trắng/dấu chấm); không hợp lệ → lỗi.
- **Đã cân nhắc:** so khớp mờ (Levenshtein) — dễ báo trùng sai; để sau kiểm chứng 7 chi nhánh.

## R2-13 · Mã học sinh

- **Quyết định:** `student_org_settings (code_prefix default 'HS', code_padding default 5, next_code_seq)`; cấp mã bằng
  `UPDATE … RETURNING` (khóa dòng) trong transaction tạo trẻ. Mã nhập từ hệ thống cũ giữ nguyên nếu không trùng
  (UNIQUE `(organization_id, student_code)`). Mã không bao giờ xuất hiện trong URL (FR-002).

## R2-14 · Xuất dữ liệu 002 (FR-064 → FR-068)

- **Quyết định:**
  - Danh sách CSV/XLSX: đăng ký exporter vào khung 001 (`registerExporter`): `students.list`, `students.guardians`,
    `students.enrollments`, `students.assignments`, `students.consents`, `students.profile` (S2, không S2F với vai trò
    không có quyền — dùng cùng `app_student_levels`), `students.pseudonymized`.
  - **Bí danh hóa:** mã ngẫu nhiên mới mỗi lần xuất (không lưu bảng ánh xạ), tuổi theo tháng, chỉ cột phân loại; gộp nhóm
    < 5 trẻ thành "khác"; loại mọi văn bản tự do và S3; dòng đầu "Dữ liệu bí danh hóa — vẫn là dữ liệu cá nhân, không phải
    ẩn danh". Test tự động kiểm 0 định danh trực tiếp và 0 văn bản tự do (SC-010).
  - **Trọn bộ một trẻ:** cần **mở rộng platform** thêm loại xuất "gói" (`registerBundleExporter`): ZIP gồm `student.json`,
    các bảng CSV, `tom-tat.pdf`, thư mục `tep-goc/` (chỉ tệp `clean` người xuất có quyền). Thư viện: `archiver` (đã có
    trong cây phụ thuộc qua exceljs, thêm làm phụ thuộc trực tiếp) và `pdfkit` (MIT) với font Be Vietnam Pro tự host.
    S3 chỉ có khi người xuất có mức S3 tại thời điểm chạy job (owner/QL qua mở có lý do, lý do 5). Xác thực lại + MFA,
    audit, hết hạn 24 giờ, chỉ người yêu cầu tải.
- **Đã cân nhắc:** kết xuất PDF bằng Chromium headless — nặng, thêm tiến trình; chỉ JSON — khó đọc với phụ huynh.

## R2-15 · Nhật ký kiểm toán của 002

- **Quyết định:** dùng `recordAudit`/`recordAuditDetached` của 001; danh mục action `student.*`, `guardian.*`,
  `consent.*`, `dsr.*`, `import.*`, `transfer.*`, `file.*` (liệt kê ở contracts/api-v1.md). `branch_id` của sự kiện =
  chi nhánh hiện tại của trẻ **tại thời điểm ghi** (FR-076/FR-077). Redaction danh sách trắng cho mọi `targetType` mới:
  chỉ ID, trạng thái, mã lý do — không tên, không nội dung. Xem S1–S2 gộp 15 phút bằng bảng nhỏ `student_view_marks
  (user, student, section, last_logged_at)` (UPSERT có điều kiện) — tránh truy vấn quét `audit_events`. S3 và tải tệp
  ghi từng lần. Lịch sử truy cập theo trẻ: **không** thêm cột vào `audit_events`; mọi sự kiện 002 ghi
  `target_type = 'student'`, `target_id = student_id` (đối tượng con như hồ sơ khám, tệp ghi ID trong `after` đã qua
  danh sách trắng). Truy vấn "lịch sử truy cập" dùng index mới `(organization_id, target_type, target_id, created_at DESC)`
  trên `audit_events`, tạo trong migration của 002 (chỉ thêm index; thay đổi nhỏ của module audit, nêu trong plan).

## R2-16 · Nháp: trên máy chủ và trên thiết bị

- **Quyết định:** nháp tạo hồ sơ (FR-082a) lưu **trên máy chủ** ở `student_profile_drafts` (chỉ người tạo đọc được qua
  RLS `created_by = app_current_user()`), không cấp mã, job dọn sau 7 ngày không sửa. Nháp offline trên thiết bị
  (US1-6, FR-073): IndexedDB theo khóa người dùng, chỉ S0–S2 cho thao tác đang làm, không S3, không tệp; xóa khi đăng
  xuất, sau 7 ngày, hoặc khi `GET /me/student-access` (gọi lúc khởi động/đồng bộ) không còn trẻ đó. Đồng bộ gửi kèm
  `version`; mất quyền → 404, nháp bị bỏ và thông báo.
- **Lý do:** 001 cấm token trong IndexedDB, không cấm dữ liệu nháp; giới hạn nội dung giảm thiểu rủi ro.

## R2-17 · Khóa "dữ liệu thật" và dữ liệu giả lập

- **Quyết định:** `org_data_controls (organization_id PK, real_data_enabled default false, guardian_v2_enabled,
  bulk_verification_enabled, updated_by, updated_at, reason)` — lớp `platform`; `app_user` chỉ đọc dòng của tổ chức
  hiện hành; ghi qua endpoint nền tảng (QT SaaS, MFA + xác thực lại + lý do, audit nền tảng). Trigger
  `students_real_data_guard` (BEFORE INSERT trên `students`): cho phép khi `organizations.is_synthetic` (khi đó
  `students.is_synthetic` buộc true) hoặc `real_data_enabled = true`; ngược lại lỗi. Nhãn "GIẢ LẬP" ở mọi màn hình/tệp
  xuất/PDF khi `is_synthetic`.
- **Seed:** `apps/api/src/db/seed/students-synthetic.ts` sinh tất định (seed số cố định) **≥ 140 trẻ** cho tổ chức giả lập
  7 chi nhánh (15–25 trẻ/CN, 18 tháng – 12 tuổi), tên từ danh sách giả lập gắn "(GIẢ LẬP)", đủ tình huống FR-070; tệp
  nhập giả lập 3 kiểu ở `apps/api/tests/fixtures/imports/`. Từ chối chạy khi `APP_ENV=production` (như R-26). Không
  dùng thư viện faker (danh sách tên tự soạn, tránh phụ thuộc).

## R2-18 · Thông báo trong ứng dụng

- **Quyết định:** thêm vào `platform` bảng `in_app_notifications (user_id, kind, ref_type, ref_id, read_at)` (tenant, RLS
  thêm `user_id = app_current_user()`), nội dung dựng từ `kind` + mẫu cố định **không chứa dữ liệu trẻ** (FR-030, FR-072).
  Dùng cho: liên kết phụ huynh đổi trạng thái, lô nhập xong, đề nghị chuyển chi nhánh chờ duyệt, yêu cầu dữ liệu sắp
  tới hạn. Module thông báo đầy đủ (đẩy, Zalo…) thuộc 005/009 và sẽ mở rộng bảng này.

## R2-19 · Chuyển chi nhánh

- **Quyết định:** `branch_transfers` (trạng thái `pending → accepted | rejected | expired | cancelled`, `expires_at =
  created_at + 14 ngày`); job hằng ngày `students.expire_transfers`. Áp dụng khi chấp nhận hoặc tới ngày hiệu lực (job
  `students.apply_transfer` theo ngày): đóng/mở `enrollments`, kết thúc phân công không được giữ, cập nhật
  `students.current_branch_id`, nhắc cấp vai trò Phụ huynh ở chi nhánh đích qua thông báo cho QL đích.

## R2-20 · Mã lĩnh vực phát triển và nguồn (contract 002–003)

- **Quyết định — chốt 9 mã `DevelopmentDomain`** (khớp đề xuất `docs/research/003-education-library-research.md` §3.3,
  003 dùng lại nguyên văn): `COMMUNICATION` (Giao tiếp và ngôn ngữ), `SOCIAL_INTERACTION` (Tương tác xã hội),
  `PLAY_ENGAGEMENT` (Chơi và tham gia hoạt động), `SELF_CARE` (Tự phục vụ), `MOTOR` (Vận động), `LEARNING_SKILLS` (Kỹ năng
  học tập), `EMOTION_REGULATION` (Điều hòa cảm xúc), `ADAPTIVE` (Khả năng thích nghi), `SENSORY` (Nhu cầu hỗ trợ cảm giác).
  Mã không đổi nghĩa, không tái sử dụng; ngừng dùng = `status = retired`.
- **Nguồn (FR-042):** `N1_EXTERNAL_PROFESSIONAL`, `N2_EDUCATIONAL_ASSESSMENT`, `N3_TEACHER_OBSERVATION`,
  `N4_PARENT_REPORTED`, `N5_SPECIALIST_JUDGEMENT`, `N6_AI_SUGGESTED` (`locked = true`, không chọn thủ công) + `SYSTEM`
  chỉ cho sự kiện dòng thời gian. N1 chỉ hợp lệ cho nội dung lấy từ hồ sơ khám.
- Cả hai là bảng `global` (không dữ liệu cá nhân, chỉ đọc với role ứng dụng), seed trong migration.

## R2-21 · Chiến lược kiểm thử

- Mở rộng bộ có sẵn của 001: `tests/isolation/route-matrix.test.ts` (mọi route 002 khai báo `resource: student` +
  fixture), `catalog.test.ts` (bảng mới đã phân loại, RLS FORCE), `rls-fail-closed.test.ts` (bảng mới trả 0 dòng khi
  thiếu ngữ cảnh/vai trò).
- Mới: `tests/unit/students/levels-matrix.test.ts` sinh từ `contracts/permissions.md` §3; `tests/isolation/
  student-levels-parity.test.ts` so TS ↔ SQL; `tests/isolation/s3-direct-query.test.ts` (TC-21: truy vấn trực tiếp bằng
  `app_user` thiếu điều kiện → 0 dòng); test consent gate (TC-07, TC-25); test nhập với tệp giả lập (TC-10, TC-11,
  TC-24); test quét log sau bộ test (TC-17, mở rộng `leak-scan.test.ts` với họ tên trẻ giả lập); E2E Playwright 360 px
  (TC-19). Đồng hồ tiêm được cho 30 phút/7 ngày/14 ngày/48 giờ.

## R2-22 · Prototype và kiểm chứng 7 chi nhánh

- **Quyết định:** prototype = chính giao diện 002 chạy với seed giả lập (không làm prototype rời), bật sớm theo thứ tự
  US1 → US2 (thẻ trẻ) → US3 → US4 → US7. Kịch bản kiểm thử và phiếu ghi kết quả ở `specs/002-student-profile/
  validation/` (tạo khi chạy task kiểm chứng). Kết quả SC-008 ghi cả khi < 14 người; **không chặn** phát triển.

## Kết luận

Không còn mục NEEDS CLARIFICATION chặn plan. Founder đã trả lời FQ-1 → FQ-7 ngày 2026-12-03 (spec Clarifications lần 3;
D-33). FQ-5 còn một việc kỹ thuật: benchmark ClamAV (T176) trước khi đề xuất chi phí hạ tầng. Pháp lý (NB-03) không chặn
phát triển với dữ liệu giả lập.
