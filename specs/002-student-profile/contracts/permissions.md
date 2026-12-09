# Contract phân quyền — 002

**Ngày:** 2026-12-03 · Nguồn: spec 002 "Ma trận quyền 002" (đã cập nhật Clarifications lần 2), FR-025 → FR-035, FR-021 → FR-030.
Mở rộng [001 permissions.md](../../001-foundation-auth-tenancy/contracts/permissions.md) theo §5 của file đó.
Hiện thực: `apps/api/src/modules/authz/domain/policy.ts` (action + grant theo vai trò) và
`apps/api/src/modules/students/access/levels.ts` (mức theo trẻ). Test được **sinh từ các bảng dưới** (TC-05):
`tests/unit/authz/policy-matrix.test.ts` (đọc §2) và `tests/unit/students/levels-matrix.test.ts` (đọc §3). Sửa bảng thì
phải sửa cả code và ngược lại.

## 1. Ký hiệu grant mới (mở rộng `Grant` của 001)

- `O` toàn tổ chức · `B` chi nhánh hiện tại của trẻ thuộc phạm vi vai trò đang chọn · `—` không có.
- `PC` được phân công trẻ (bất kỳ vai trò chăm sóc hợp với vai trò) · `PCL` chỉ **Chuyên gia phụ trách** ·
  `PCT` Chuyên gia tư vấn · `LK` liên kết giám hộ đã xác minh · `R` cần **phiên mở có lý do** còn hiệu lực (FR-033a).
- Grant `PC`/`PCL`/`PCT`/`LK`/`R` được đánh giá qua `SubjectAccessProvider` loại `student` (002 đăng ký) — `can()` của
  001 trả `allowed` ở mức vai trò, rồi `assertStudentLevel` kiểm tra theo trẻ. Mặc định từ chối.

## 2. Action × vai trò

Chủ TT = owner · QL = branch_manager · CG = specialist · GV = teacher · PH = parent · HC = admin_staff. QT SaaS: không
có action nào dưới đây (001/FR-025).

| Action | Chủ TT | QL | CG | GV | PH | HC | Điều kiện thêm |
|---|---|---|---|---|---|---|---|
| `student.read_minimal` (S0) | O | B | PC; B (chỉ S0) | PC | — | B | |
| `student.read_admin` (S1) | O | B | PC | — | — | B | GV chỉ qua `students_teacher_contact` |
| `student.create` | O | B | — | — | — | B | FR-069; 4 trường |
| `student.update_basic` | O | B | — | — | — | B | HC: trừ trẻ `withdrawn`/`merged` |
| `student.set_status` | O | B | — | — | — | B | `active` cần M1 + người giám hộ; HC không mở lại `withdrawn` |
| `student.merge` 🔐 | O | B | — | — | — | — | QL: quyền với **cả hai** hồ sơ |
| `student.delete_mistaken` 🔐 | O | B | — | — | — | — | ≤ 7 ngày, không dữ liệu phát sinh (FR-064) |
| `student.draft.manage` | self | self | — | — | — | self | |
| `guardian.manage` | O | B | — | — | — | B | tạo/sửa người giám hộ, quan hệ, "Hạn chế", kết thúc |
| `guardian.verify_relationship` | O | B | — | — | — | — | V1; V2/hàng loạt khóa (FR-027b) |
| `guardian_link.create` | O | B | — | — | — | B | HC chỉ tạo `pending` |
| `guardian_link.decide` | O | B | — | — | — | — | xác minh/từ chối/thu hồi; người xác minh ≠ chủ tài khoản |
| `guardian.read_my_children` | — | — | — | — | LK | — | trang "Con của tôi" (P0) |
| `assignment.manage` | O | B | — | — | — | — | người được phân công có vai trò hợp lệ |
| `consent.record` | O | B | — | — | — | B | chỉ quan hệ đã xác minh (FR-016) |
| `consent.read_state` | O | B | PC | — | LK (trẻ của mình) | B | |
| `consent.form.manage` | O | — | — | — | — | — | |
| `dsr.record` | O | B | — | — | — | B | |
| `dsr.process` | O | B | — | — | — | — | giao, đổi trạng thái, đóng |
| `profile.read` (S2) | O | B | PC | PC | — | — | |
| `profile.read_family` (S2F) | O | B | PC | — | — | — | FR-025a (FQ-1, founder xác nhận) |
| `profile.edit_domains` | — | — | PCL | — | — | — | mô tả lĩnh vực, mong muốn gia đình (FR-044) |
| `profile.add_quick_items` | — | — | PC | PC | — | — | sở thích, điểm mạnh, động lực, cách hỗ trợ hữu ích, mốc |
| `profile.edit_items` | — | — | PC | — | — | — | nhu cầu hỗ trợ, lưu ý an toàn, phương pháp đã áp dụng, yếu tố môi trường; M2 với nội dung sức khỏe |
| `profile.share_family_priority` | O | B | PCL | — | — | — | cờ "chia sẻ với giáo viên" |
| `profile.mark_essential_safety` | O | B | PCL | — | — | — | chỉ `safety_note`; lý do bắt buộc (FR-018c, FQ-4/6) |
| `consent_review.decide` | O | B | — | — | — | — | người chịu trách nhiệm xem xét; xác nhận căn cứ chỉ cho mục `essential_safety` (FR-018c) |
| `prior_assessment.create` | — | — | PCL | — | — | — | FR-038a: người có quyền sửa hồ sơ phát triển (Chuyên gia phụ trách) |
| `s3.read_meta` (S3M) | O | B | PC | — | — | — | |
| `s3.read_content` (S3) | R | R | PCL; PCT+R | — | — | — | FQ-2 (founder xác nhận 2026-12-03) |
| `s3.create` | O | B | PC | — | — | — | M2; ghi được khi chỉ có S3M nhưng không đọc lại nội dung (data-model §3.2); loại `diagnosis` chỉ nguồn `guardian` |
| `s3.verify` | R | — | PCL; PCT+R | — | — | — | người thứ hai (FR-035) |
| `s3.share_recommendation` | — | — | PCL | — | — | — | nguồn đã xác minh; xác nhận không sai lệch + lưu nguồn/phiên bản gốc (FR-033c, FQ-7) |
| `shared_recommendation.read` | O | B | PC | PC | — | — | |
| `sensitive_access.open` | O | B | PCT | — | — | — | lý do + ghi chú, 30 phút; cần grant với **trẻ đó** (O; B = CN hiện tại của trẻ; PCT = phân công tư vấn hiệu lực). Lý do không tạo quyền (FQ-2): thiếu grant → từ chối ở API và `WITH CHECK` (data-model §2.5) |
| `sensitive_access.list_all` | O | — | — | — | — | — | |
| `document.upload` | O | B | PC | — | — | B | loại theo mức: HC chỉ S1; S3 cần quyền `s3.create` + M2; ảnh cần M3 |
| `document.read` | theo mức | | | | | | mức của `doc_type` (data-model §2.8) |
| `document.delete` | O | B | — | — | — | — | xóa mềm có lý do |
| `timeline.read` | O | B | PC | PC | — | — | lọc theo mức từng sự kiện |
| `milestone.add` | — | — | PC | PC | — | — | |
| `import.run` | O | B | — | — | — | B | HC chỉ trường S0–S1 |
| `import.undo` 🔐 | O | self | — | — | — | self | người nhập hoặc Chủ TT, ≤ 48 giờ |
| `export.students_list` | O | B | — | — | — | — | MFA + xác thực lại (`export.*`) |
| `export.students_pseudonymized` | O | B | — | — | — | — | |
| `export.student_bundle` | O | B | — | — | — | — | lý do; S3 chỉ qua mở có lý do |
| `transfer.request` | O | B (nguồn) | — | — | — | — | |
| `transfer.decide` | O | B (đích) | — | — | — | — | người quản lý cả hai CN được chuyển trực tiếp |
| `access_log.read` | O | B | — | — | — | — | theo chi nhánh tại thời điểm sự kiện |
| `student_settings.manage` | O | — | — | — | — | — | mã học sinh, người xác minh thứ hai, hạn yêu cầu dữ liệu |

🔐 = xác thực lại (≤ 15 phút). Bắt buộc MFA (D-16) mở rộng: action `export.*`, `student.merge`,
`student.delete_mistaken`, `guardian.verify_relationship`, `guardian_link.decide` (vai trò owner/QL vốn đã bắt buộc MFA).

## 3. Mức truy cập theo trẻ (nguồn của `computeStudentLevels` và `app_student_levels`)

| Vai trò đang chọn | Quan hệ với trẻ | S0 | S1 | S2 | S2F | S3M | S3 | P0 |
|---|---|---|---|---|---|---|---|---|
| owner | — | ✔ | ✔ | ✔ | ✔ | ✔ | R | — |
| branch_manager | CN của trẻ trong phạm vi | ✔ | ✔ | ✔ | ✔ | ✔ | R | — |
| branch_manager | CN ngoài phạm vi | — | — | — | — | — | — | — |
| specialist | `lead_specialist` hiệu lực | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | — |
| specialist | `consulting_specialist` hiệu lực | ✔ | ✔ | ✔ | ✔ | ✔ | R | — |
| specialist | không phân công, CN trong phạm vi | ✔ | — | — | — | — | — | — |
| teacher | `lead_teacher`/`teacher` hiệu lực | ✔ | — | ✔ | — | — | — | — |
| teacher | không phân công | — | — | — | — | — | — | — |
| admin_staff | CN trong phạm vi | ✔ | ✔ | — | — | — | — | — |
| parent | liên kết + quan hệ đã xác minh, vai trò bao phủ CN | — | — | — | — | — | — | ✔ |
| parent | liên kết `pending/rejected/revoked`, quan hệ `restricted/ended/unverified` | — | — | — | — | — | — | — |
| bất kỳ | trẻ `withdrawn` (FR-007a): chỉ Chủ TT và QL CN của đoạn theo học cuối giữ mức (vẫn gỡ theo rút đồng ý); GV/CG/HC mất mọi mức; PH mất P0 | | | | | | | |

Gỡ mức khi rút đồng ý: xem data-model §3.1 (ngoại lệ duy nhất: mục `essential_safety` đã xác nhận căn cứ — FR-018c). "R" = chỉ khi có phiên mở có lý do hợp lệ (trẻ đó, người đó, ≤ 30 phút).
Thay đổi so với ma trận R0 của 001: Chuyên gia phạm vi chi nhánh chỉ thấy S0 của trẻ không được phân công (spec 002,
Assumptions) — 001 `permissions.md` §5 cho phép feature bổ sung; ma trận R0 không bị nới rộng.

## 4. Ánh xạ thao tác ↔ consent gate (FR-017)

| Mục đích thiếu/rút | Thao tác bị chặn (tầng nghiệp vụ) |
|---|---|
| M1 | ghi S2/S2F, mốc, `prior_assessment.create`, phân công chuyên môn mới (`lead_specialist`/`consulting_specialist`), `student.set_status → active`, áp dụng trường S2 của lô nhập (kiểm tra lại trong job — FR-017b) |
| M2 | `s3.create`, tải tài liệu S3, tạo `safety_note` có `hasHealthContent` |
| M3 | đặt ảnh đại diện; job xử lý ảnh trẻ (kiểm tra lại trong job — FR-017b) |
| M4 | (009) chia sẻ trực tuyến cho người giám hộ — 002 chỉ trả trạng thái |
| M5 | (006/010) mọi xử lý AI; còn chặn khi khóa dữ liệu thật tắt và trẻ không giả lập (FR-017a); job AI PHẢI dùng `openConsentCheckpoint` (FR-017b) |
