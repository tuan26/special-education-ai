# Special Education AI SaaS

Nền tảng SaaS tích hợp AI cho trung tâm giáo dục đặc biệt tại Việt Nam: hồ sơ trẻ, IEP, ghi nhận
buổi học (kể cả bằng giọng nói), theo dõi tiến bộ, báo cáo phụ huynh, vận hành đa chi nhánh.

**Trạng thái:** giai đoạn phân tích ban đầu (Release 0 chưa bắt đầu code). Phát triển theo
Spec-Driven Development với GitHub Spec-Kit v1.4.5.

## Tài liệu

| Tài liệu | Đường dẫn |
|---|---|
| Hiến chương dự án | `.specify/memory/constitution.md` |
| Master Requirements v2.0 (bản gốc) | `docs/product/master-requirements-v2.0.md` |
| Báo cáo kiểm tra ban đầu | `docs/00-bao-cao-kiem-tra-ban-dau.md` |
| Product Backlog + truy vết FR | `docs/product/product-backlog.md` |
| Dependency giữa feature | `docs/product/feature-dependencies.md` |
| Phạm vi MVP | `docs/product/mvp-scope.md` |
| Kiến trúc & chi phí | `docs/architecture/architecture-proposal.md` |
| Thiết kế UX/UI theo vai trò | `docs/ux/ux-design.md` |
| Quyết định đã duyệt / Pending | `docs/decisions/decisions-for-approval.md` |
| Mô hình chi phí AI (trung tâm 40 trẻ) | `docs/business/ai-cost-model.md` |
| Phân bổ ngân sách 100 triệu | `docs/business/budget-allocation.md` |
| Đánh giá vị trí lưu trữ & luồng dữ liệu | `docs/legal/data-residency-assessment.md` |
| Spec feature 001 | `specs/001-foundation-auth-tenancy/spec.md` |
| Hướng dẫn cho AI agents | `CLAUDE.md` |

## Cài Spec-Kit

```bash
uv tool install specify-cli --from git+https://github.com/github/spec-kit.git@v1.4.5
```
