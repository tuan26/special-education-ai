# Phân tích Dependency giữa các Feature

**Phiên bản:** 0.1 — 2026-12-01 · Liên quan: `product-backlog.md`, `../architecture/architecture-proposal.md`

## 1. Đồ thị phụ thuộc

Mũi tên `A --> B` nghĩa là **B cần A** (A phải hoàn thành, hoặc ít nhất contract của A phải ổn định,
trước khi B triển khai).

```mermaid
graph TD
  F001[001 foundation-auth-tenancy<br/>R0]
  F002[002 student-profile<br/>R1]
  F003[003 goal-library<br/>R1]
  F004[004 iep-management<br/>R1]
  F005[005 teaching-sessions<br/>R1]
  F007[007 progress-tracking<br/>R1]
  F008[008 weekly-report<br/>R1]
  F006[006 voice-observation<br/>R2]
  F009[009 parent-portal<br/>R3]
  F014[014 privacy-data-rights<br/>R3 · chờ D-02]
  F010[010 specialist-recommendations<br/>R4]
  F011[011 multi-branch-operations<br/>R5]
  F012[012 commercial-billing<br/>R5]
  F013[013 saas-subscriptions<br/>R5]

  F001 --> F002
  F001 --> F003
  F002 --> F004
  F003 --> F004
  F004 --> F005
  F005 --> F007
  F004 --> F007
  F007 --> F008
  F005 --> F006
  F008 --> F009
  F002 --> F009
  F003 --> F009
  F002 --> F014
  F009 --> F014
  F007 --> F010
  F003 --> F010
  F006 --> F010
  F005 --> F011
  F002 --> F012
  F011 --> F012
  F006 --> F013
```

## 2. Bảng phụ thuộc chi tiết

| Feature | Phụ thuộc cứng | Contract cần ổn định trước | Có thể làm song song với |
|---|---|---|---|
| 001 | — | Mô hình Organization/Branch/User/Membership/RoleAssignment/Invitation/ModuleSetting; API authz `can(actor, action, resource)`; AuditEvent; tenant context | — (nền tảng, làm tuần tự) |
| 002 | 001 | Student, Guardian, StudentAssignment (cấp quyền theo trẻ), ConsentRecord, TimelineEvent | 003 |
| 003 | 001 | SkillDomain/SkillGoal/Activity + trạng thái kiểm định + phiên bản | 002 |
| 004 | 002, 003 | EducationPlan/PlanVersion/PlanGoal, **định nghĩa loại chỉ số đo** (dùng bởi 005, 007) | — |
| 005 | 004 | TeachingSession, Observation, Measurement, trường `source` | 007 (khi contract Measurement đã chốt) |
| 007 | 004, 005 | GoalProgress (dẫn xuất, tính lại được) | 008 (phần khung) |
| 008 | 007 | WeeklyReview, MonthlyReview, ParentReport (trạng thái duyệt/công bố) | — |
| 006 | 005 (+ 001 job queue) | Transcript, ExtractionResult → **tạo Observation nháp qua API của 005** | 009 (khác module) |
| 009 | 002, 003, 008 | ParentReport đã duyệt, HomeActivity, ParentObservation | 006 |
| 014 *(chờ D-02)* | 002, 009 | ConsentRecord (từ 002), DataRequest, RetentionPolicy | 010 |
| 010 | 003, 006, 007 | Recommendation, ReviewAlert; AI provider abstraction (từ 006) | 014, 011 |
| 011 | 005 (lịch tối thiểu sẽ được mở rộng, không viết lại) | Schedule/Class/Attendance | 010 |
| 012 | 002, 011 | TuitionPlan, Invoice, Payment | 013 |
| 013 | 001 (ModuleSetting), 006 (UsageRecord) | Plan, Subscription, SupportAccessGrant (mở rộng ModuleSetting của 001 và UsageRecord của 006, không sở hữu chúng) | 012 |

## 3. Đường găng (critical path) đến MVP thử nghiệm

```
001 → 002 → 004 → 005 → 007 → 008 → 009          (R0 → R1 → R3)
              ↑            ↘ 006 (R2)
             003
```

- **003 (thư viện)** không nằm trên đường găng phần mềm nhưng **nội dung** thư viện (NB-02) là rủi ro
  lớn nhất về lịch: IEP không dùng được nếu thư viện trống. Phải bắt đầu biên soạn ngay khi chốt
  cấu trúc phân cấp (FR-020).
- **Contract đo lường (Measurement type)** chốt ở 004 là điểm ghép nối quan trọng nhất: 005, 006,
  007, 008, 010 đều phụ thuộc. Sai ở đây gây sửa dây chuyền → phải được duyệt trong plan 004.
- **006 phụ thuộc 005 chứ không ngược lại:** AI chỉ là một cách khác để tạo Observation nháp. Điều
  này bảo đảm R1 chạy không AI và mọi lỗi AI có đường lui là nhập thủ công.

## 4. Phụ thuộc xuyên suốt (cross-cutting) do 001 cung cấp

| Năng lực | Dùng bởi | Ghi chú |
|---|---|---|
| Tenant context + lọc tenant 2 lớp | Tất cả | Không feature nào được tự viết truy vấn bỏ qua tenant |
| Authorization service (vai trò × phạm vi × trẻ) | Tất cả | 002 bổ sung nguồn dữ liệu "trẻ được phân công" |
| AuditEvent | Tất cả | Mỗi feature đăng ký loại sự kiện riêng |
| Background job queue (idempotent, retry) | 002 import, 006, 008, 009 thông báo, 010 | |
| File storage + URL ký ngắn hạn | 002, 006 (audio), 008 (PDF) | |
| ModuleSetting (bật tắt module — tương ứng FeatureFlag ở MR §7) | 006, 009, 010, 013 | |
| Khung UI theo vai trò + design system | Tất cả | |

## 5. Quy tắc phối hợp AI Agents theo dependency

1. Chỉ cho agent chạy song song trên các cặp feature ở cột "Có thể làm song song", **sau khi**
   contract tương ứng đã được merge vào `specs/<feature>/contracts/`.
2. Mỗi agent chỉ sửa thư mục module của mình; thay đổi contract dùng chung phải qua plan được duyệt.
3. Mỗi lần ghép (merge) bắt buộc chạy integration test của cả hai module và bộ test tenant isolation.
