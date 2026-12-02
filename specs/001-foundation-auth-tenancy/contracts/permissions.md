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
| `recovery.org_assist` (C2) | O | B | — | — | — | — | Chỉ tài khoản thuộc duy nhất tổ chức hiện hành và không có vai trò bắt buộc MFA; người xác minh ≠ chủ tài khoản; QL CN thêm điều kiện phạm vi FR-010a (FR-013b) |
| `member.replace_account` | O | B | — | — | — | — | QL CN chỉ trong CN mình, không với vai trò quản lý; không tự động chuyển quyền; vai trò `owner` cho tài khoản mới chỉ do Chủ TT khác gán; người thực hiện ≠ chủ tài khoản (FR-013c(b), FR-020) |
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
| `platform.audit.read` | ✔ chỉ sự kiện cấp nền tảng (`audit_events.organization_id IS NULL`) |
| Đặt lại thông tin xác thực của người dùng | **✘** — QT SaaS không có chức năng này (C3 chưa kích hoạt, FR-013c) |
| Mọi action tenant ở mục 2 | **✘** — bị chặn cả ở ứng dụng lẫn ở DB (role `app_platform`) |

## 4. Bắt buộc MFA (D-16)

Vai trò bắt buộc: QT SaaS, `owner`, `branch_manager`, và mọi vai trò tương lai có action thuộc nhóm
`member.*` (trừ đọc), `recovery.*` hoặc `export.*`. Phiên chưa xác minh MFA chỉ được gọi `/auth/mfa/*`, `/auth/logout`,
`GET /session`.

## 5. Mở rộng cho feature sau

- Feature mới đăng ký action theo dạng `<module>.<verb>` vào policy, và bổ sung dòng vào bảng này qua plan của feature đó.
- Quyền theo đối tượng (trẻ) dùng `SubjectAccessProvider` (`internal-interfaces.md`). Mặc định từ chối khi chưa có provider đăng ký. Vai trò `parent` không có quyền đối tượng nào cho tới khi feature 002 xác minh quan hệ giám hộ (FR-008a, D-27).
