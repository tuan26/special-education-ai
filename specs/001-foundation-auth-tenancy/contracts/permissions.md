# Contract phân quyền — 001

**Ngày:** 2026-12-01, cập nhật 2026-12-02 · Nguồn: spec 001 "Ma trận quyền R0", FR-007, FR-010, FR-010a, FR-025.
Khi triển khai, bảng này được hiện thực bằng `apps/api/src/modules/authz/policy.ts`. Bộ test permission
(TC-03) được **sinh từ bảng này**, nên mọi thay đổi phải sửa cả hai.

## 1. Phạm vi

- `org`: toàn tổ chức.
- `branch:<id>`: một chi nhánh.
- Quyền hiệu lực = quyền của **vai trò đang chọn**, áp trên hợp các phạm vi được gán cho vai trò đó (FR-007).

## 2. Hành động × vai trò

Ký hiệu: `O` = toàn tổ chức · `B` = trong chi nhánh thuộc phạm vi · `self` = chỉ chính mình · `—` = không có.
Chủ TT = owner · QL CN = branch_manager · CG = specialist · GV = teacher · PH = parent · HC = admin_staff.

| Action | Chủ TT | QL CN | CG | GV | PH | HC | Điều kiện thêm |
|---|---|---|---|---|---|---|---|
| `org.read` | O | O | O | O | O | O | thông tin cơ bản |
| `org.update` | O | — | — | — | — | — | |
| `module.read` | O | O | O | O | O | O | |
| `branch.read` | O | B | B | B | — | B | |
| `branch.create` | O | — | — | — | — | — | |
| `branch.update` | O | B | — | — | — | — | QL CN chỉ sửa thông tin, không đổi trạng thái |
| `branch.set_status` | O | — | — | — | — | — | |
| `member.read` | O | B | B | — | — | B | |
| `member.invite` | O | B | — | — | — | — | vai trò được gán: Chủ TT gán mọi vai trò trong tổ chức; QL CN gán GV, CG, HC, PH trong CN mình |
| `member.create_username` | O | B | — | — | — | — | như trên, chỉ cho GV, PH, HC |
| `member.assign_role` | O | B | — | — | — | — | FR-010 + FR-010a |
| `member.deactivate` | O | B | — | — | — | — | FR-010a; FR-020 (không vô hiệu hóa Chủ TT cuối cùng) |
| `recovery.initiate` | O | B | — | — | — | — | Người tạo ≠ chủ tài khoản; QL CN chỉ với người thỏa điều kiện phạm vi FR-010a |
| `recovery.verify` (C2) | O | B | — | — | — | — | Chỉ khi tài khoản **chỉ thuộc** tổ chức hiện hành (FR-013b); người xác minh ≠ chủ tài khoản |
| `recovery.verify` (C3) | O | B | dự phòng | dự phòng | — | dự phòng | Chủ TT, QL CN, hoặc người xác minh dự phòng (`is_recovery_verifier`, có MFA). Chỉ là vai trò xác minh, không thêm quyền (ngoại lệ có giới hạn của FR-010a). Hai người khác nhau; khác tổ chức nếu tài khoản thuộc nhiều tổ chức; mỗi người chỉ nhận một nửa mã (FR-013c) |
| `member.set_recovery_verifier` | O | — | — | — | — | — | Người được chỉ định phải có MFA |
| `audit.read` | O | B | — | — | — | — | QL CN: sự kiện có `branch_id` thuộc CN mình |
| `export.org_admin` | O | — | — | — | — | — | MFA + xác thực lại |
| `export.audit_events` | O | B | — | — | — | — | MFA + xác thực lại |
| `session.manage_own` | self | self | self | self | self | self | |
| `mfa.manage_own` | self | self | self | self | self | self | tắt MFA bị chặn nếu vai trò bắt buộc |

## 3. Quản trị viên SaaS (ngữ cảnh nền tảng — không phải vai trò trong tổ chức)

| Action | Được phép |
|---|---|
| `platform.org.list/create/set_status` | ✔ |
| `platform.module.set` | ✔ |
| `platform.recovery.verify` | ✔ chỉ trong FR-013c(d)(e) (Chủ TT duy nhất của tổ chức duy nhất; hoặc tổ chức không có ai đủ điều kiện, khi đó thời gian chờ 72 giờ). Chỉ nhận một nửa mã; không cấp quyền đọc dữ liệu. Phiên phải ở ngữ cảnh nền tảng |
| Mọi action tenant ở mục 2 | **✘** — bị chặn cả ở ứng dụng lẫn ở DB (role `app_platform`) |

## 4. Bắt buộc MFA (D-16)

Vai trò bắt buộc: QT SaaS, `owner`, `branch_manager`, và mọi vai trò tương lai có action thuộc nhóm
`member.*` (trừ đọc), `recovery.*` hoặc `export.*`. Phiên chưa xác minh MFA chỉ được gọi `/auth/mfa/*`, `/auth/logout`,
`GET /session`.

## 5. Mở rộng cho feature sau

- Feature mới đăng ký action theo dạng `<module>.<verb>` vào policy, và bổ sung dòng vào bảng này qua plan của feature đó.
- Quyền theo đối tượng (trẻ) dùng `SubjectAccessProvider` (`internal-interfaces.md`). Mặc định từ chối khi chưa có provider đăng ký. Vai trò `parent` không có quyền đối tượng nào cho tới khi feature 002 xác minh quan hệ giám hộ (FR-008a, D-27).
