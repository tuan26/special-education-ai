# API Contract v1 — 003 Thư viện giáo dục

**Ngày:** 2026-12-08. Nguồn thật khi triển khai: schema Zod `packages/contracts/src/v1/library/` → OpenAPI 3.1. Mọi quy ước
001/002 giữ nguyên (UUID trong URL, 404 ngoài phạm vi, `version` cho khóa lạc quan, 🔐 xác thực lại, Ⓜ MFA).

## 1. Đọc và tìm kiếm (tổ chức — `tenantRoutes`)

| Method & Path | Body / Query | Response | Quyền | Audit |
|---|---|---|---|---|
| `POST /library/search` | `{ q?: ≥2 ký tự, kinds?[], domainCodes?[], skillGroupIds?[], skillItemIds?[], prerequisiteOf?, supportNeedTags?[], interestCategories?[], materials?[], settings?[], modalities?[], maxDuration?, evidenceLevels?[], source?: "global"\|"org"\|"all", statuses?[] (chỉ biên soạn/kiểm định), cursor?, limit? }` | `{ items: LibraryListItem(mã, phiên bản, loại, tên, tóm tắt, lĩnh vực, mức bằng chứng, trạng thái, nguồn thư viện), nextCursor }` | `library.read` | — |
| `GET /library/items/{itemId}` | `?version=` (mặc định Published hiện hành hoặc bản người biên soạn được xem) | `LibraryItemDetail` theo loại + `prerequisites[]` + `nextSkills[]` + `relatedActivities[]` / `relatedGoals[]` + `sources[]` + `reviews` (chỉ biên soạn/kiểm định) | `library.read` | — |
| `GET /library/items/{itemId}/versions` | — | lịch sử phiên bản (số, trạng thái, người, thời điểm, lý do, loại thay đổi) | `library.read` | — |
| `GET /library/items/{itemId}/versions/compare` | `?a=&b=` | khác biệt theo trường | `library.read` | — |
| `GET /library/catalogs` | — | 9 lĩnh vực, nhóm kỹ năng, thẻ nhu cầu hỗ trợ, nhóm sở thích, giáo cụ, bối cảnh, an toàn, thẻ thực hành, thang mức hỗ trợ (nhãn theo tổ chức) | `library.read` | — |

## 2. Biên soạn và kiểm định (thư viện riêng)

| Method & Path | Body | Response | Quyền | Audit |
|---|---|---|---|---|
| `POST /library/items` | `{ kind, skillGroupId?, shareScope, branchIds?, version: DraftInput }` | `201` | `library.author` | `library.item.created` |
| `POST /library/items/{itemId}/copy-to-draft` | `{ fromVersionId }` (thư viện chung) | `201` mục `ORG-…` + `derivedFrom` | `library.author` | `library.item.copied` |
| `PUT /library/versions/{versionId}` | `DraftInput + rowVersion` | `200` / `409 version_conflict` | `library.author` (chỉ Draft) | `library.version.updated` |
| `POST /library/items/{itemId}/new-version` | `{ changeKind: "minor"\|"major" }` | `201` Draft v(n+1) | `library.author` | `library.version.created` |
| `POST /library/versions/{versionId}/validate` | — | `{ ok, errors: [{ field, code }] }` (kiểm tra tự động FR-012, FR-015, FR-022, DAG) | `library.author` | — |
| `POST /library/versions/{versionId}/submit` | `{ independenceAck: true }` | `200` / `422 validation_failed` | `library.author` | `library.version.submitted` |
| `GET /library/review-queue` | — | phiên bản chờ kiểm định (không gồm của mình) | `library.review` | — |
| `POST /library/versions/{versionId}/reviews` | `{ reviewType, decision, checklist, comment? }` | `200` / `403 self_review_forbidden` | `library.review` (+ chuyên ngành) | `library.version.reviewed` |
| `POST /library/versions/{versionId}/publish` 🔐 | — | `200` / `409 specialist_review_missing` | `library.publish` | `library.version.published` |
| `POST /library/versions/{versionId}/deprecate` | `{ reason, note? }` | `200` | `library.publish` hoặc `library.review` | `library.version.deprecated` |
| `POST /library/versions/{versionId}/archive` | — | `200` | `library.manage` | `library.version.archived` |
| `POST /library/global-items/{itemId}/hide` / `unhide` | — | `200` | `library.manage` | `library.global.hidden` |
| `POST /library/versions/{versionId}/feedback` | `{ kind: "hard_to_apply"\|"unsafe"\|"suggestion", text }` | `201` | `library.read` | `library.feedback.created` |
| `GET/PUT /library/settings` | chính sách kiểm định, nhãn thang mức hỗ trợ | `200` | `library.manage` | `library.settings.updated` |

## 3. Tài liệu nội bộ, nhập/xuất

| Method & Path | Body | Response | Quyền | Audit |
|---|---|---|---|---|
| `POST /library/documents` | multipart (quét bắt buộc) + tiêu đề, mô tả, mục liên kết | `201` (Draft, `scanStatus: pending`) | `library.author` | `library.document.uploaded` |
| `GET /library/documents/{itemId}/download-link` | — | liên kết ≤ 5 phút khi `clean` / `409 file_not_clean` | `library.read` | `library.document.downloaded` |
| `POST /library/imports` | multipart XLSX/CSV/JSON | `201 batch` | `library.import` | `library.import.created` |
| `GET /library/imports/{batchId}` | — | xem trước lỗi theo dòng | `library.import` | — |
| `POST /library/imports/{batchId}/confirm` | — | `200` (tạo Draft) | `library.import` | `library.import.confirmed` |
| `POST /library/exports` 🔐 | `{ format: "xlsx"\|"csv"\|"json", kinds?[] }` | `202` qua khung xuất 001 (kiểm quyền 4 bước như 002 FR-065a) | `library.export` | `library.export.requested` |

## 4. Thư viện hệ thống (nền tảng — vai trò `platform_library_roles`, Ⓜ)

Cùng các route §2 dưới tiền tố `/platform/library/…`, ghi hàng `organization_id IS NULL`; luôn yêu cầu kiểm định độc lập;
quản lý danh mục chung (`/platform/library/catalogs`, `/platform/library/terms`); gán/thu hồi vai trò thư viện nền tảng
(`/platform/library/roles`, chỉ QT SaaS, 🔐).

## 5. Mã lỗi mới

`validation_failed` (422, kèm danh sách trường), `self_review_forbidden` (403), `specialist_review_missing` (409),
`cycle_detected` (422), `cross_scope_reference` (422), `file_not_clean` (409), `version_conflict` (409, có sẵn).
