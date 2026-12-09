# Data Model — Feature 003 Thư viện giáo dục

**Ngày:** 2026-12-08. Migration 0040–0042. Mọi bảng `library_*` thuộc lớp registry **`shared_catalog`** (plan, R3-01) trừ khi
ghi khác. Không bảng nào chứa dữ liệu trẻ.

## 1. Quy ước chung

- `organization_id uuid NULL` — NULL = thư viện chung (D-42), khác NULL = thư viện riêng của tổ chức.
- RLS ENABLE + FORCE. Chính sách `app_user`/`app_job`:
  - SELECT: `organization_id = app_current_org()` OR (`organization_id IS NULL` AND trạng thái phiên bản ∈ {published, deprecated}).
    Lọc thêm theo vai trò (Draft chỉ người biên soạn/kiểm định/quản lý) ở hàm đọc + service.
  - INSERT/UPDATE/DELETE: chỉ `organization_id = app_current_org()`; DELETE bị chặn với hàng phiên bản (dùng Archived).
- `app_platform`: đọc/ghi hàng `organization_id IS NULL` khi người dùng có `platform_library_roles` phù hợp (kiểm ở hàm).
- Trigger `library_same_scope_ref()`: mọi tham chiếu giữa mục (kỹ năng nền, mục tiêu↔hoạt động, `derived_from`) chỉ được trỏ
  tới mục **cùng tổ chức** hoặc **thư viện chung**.
- Thời gian: `timestamptz` UTC, `now()` của DB (FR-086a của 002 áp dụng).

## 2. Bảng

### 2.1 `library_skill_groups`
`id`, `organization_id NULL`, `code` (UNIQUE theo phạm vi, ví dụ `COM.REQ`, riêng: `ORG-<mã>.…`), `domain_code` FK
`development_domains`, `name_vi`, `status` (`active|retired`), `created_at`, `created_by`. Mã không tái sử dụng (UNIQUE gồm cả
`retired`).

### 2.2 `library_items` — định danh ổn định
| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| organization_id | uuid NULL | |
| kind | text | `skill \| goal \| activity \| document` |
| code | text | UNIQUE `(coalesce(organization_id, zero_uuid), code)`; không tái sử dụng |
| skill_group_id | uuid NULL | bắt buộc khi `kind = skill` |
| derived_from_version_id | uuid NULL | sao chép từ thư viện chung (FR-041) |
| share_scope | text | riêng: `org \| branches`; chung: `global` |
| is_sample | boolean | nội dung mẫu FR-070 (luôn Draft cho tới khi chuyên gia thật kiểm định) |
| is_test_fixture | boolean | dữ liệu kiểm thử quy trình FR-073 (mã `TEST-`); CHECK không đồng thời `is_sample` |
| hidden | boolean | Archived ẩn khỏi danh sách |
| created_at, created_by | | |

`library_item_branches (item_id, branch_id)` khi `share_scope = branches`.

### 2.3 `library_item_versions` — mỗi phiên bản một hàng
| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| item_id | uuid FK | |
| organization_id | uuid NULL | sao từ item (RLS) |
| version | int | UNIQUE `(item_id, version)` |
| status | text | `draft \| review_requested \| approved \| published \| deprecated \| archived` |
| change_kind | text NULL | `minor \| major` (từ v2) |
| title_vi | text | |
| summary_vi | text | mục đích/mô tả ngắn |
| primary_domain_code | text FK | |
| secondary_domain_codes | text[] | |
| evidence_level | text | `A \| B \| C \| D`; D chỉ khi `organization_id IS NOT NULL` (CHECK) |
| limitations_vi | text | |
| safety_codes | text[] | danh mục FR-015 |
| safety_notes_vi | text | |
| specialist_required | text[] | `OT \| SLP \| BEHAVIOR` |
| content | jsonb | theo `kind`, schema Zod (§3) |
| search_text | text | chuẩn hóa không dấu; GIN `gin_trgm_ops` |
| independence_ack_at | timestamptz NULL | cam kết biên soạn độc lập (FR-060) |
| author_id | uuid | người biên soạn phiên bản |
| row_version | int | khóa lạc quan khi sửa Draft |
| submitted_at, approved_at, published_at, deprecated_at, archived_at | timestamptz | |
| deprecated_reason | text NULL | `superseded \| safety \| evidence \| other` + ghi chú |

Partial UNIQUE `(item_id) WHERE status = 'published'`. Trigger bất biến: khi `status ∈ {approved, published, deprecated}`
chỉ được đổi `status` + mốc thời gian + `deprecated_reason` qua `library_transition`.

### 2.4 Bảng con có thể lọc (thuộc phiên bản)
- `library_version_tags (version_id, tag_type, tag_code, polarity)` — `tag_type`: `ebp \| method \| support_need \| interest_category
  \| material \| setting \| communication_modality`; `polarity`: `suitable \| unsuitable` (cho nhu cầu hỗ trợ). Index
  `(tag_type, tag_code)`.
- `library_skill_prerequisites (target_version_id, prerequisite_item_id, kind)` — `REQUIRED \| SUPPORTIVE`; kiểm tra chu trình
  ở hàm chuyển trạng thái (R3-05).
- `library_goal_skills (goal_version_id, skill_item_id, is_primary)`.
- `library_goal_activities (goal_version_id, activity_item_id)`.
- `library_version_sources (version_id, source_id, note)`.

### 2.5 `library_sources`
`id`, `organization_id NULL`, `source_type` (`article \| guideline \| legal_text \| concept \| other`), `citation`, `url_or_doi`,
`license_group` (`PD \| OPEN_COM \| OPEN_NC \| PERMISSION \| CITE_ONLY \| UNVERIFIED`), `checked_on` (date), `created_by`.

### 2.6 `library_reviews`
`id`, `version_id`, `organization_id NULL`, `reviewer_id`, `review_type` (`general \| OT \| SLP \| BEHAVIOR`), `decision`
(`approve \| request_changes`), `checklist` jsonb (8 điểm FR-032: đạt/không + ghi chú), `comment_vi` (bắt buộc khi
`request_changes`), `created_at`. Append-only.

### 2.7 `library_version_events` (append-only, cho 004)
`id` bigserial, `organization_id NULL`, `item_id`, `version`, `event` (`published \| deprecated`), `change_kind`, `reason`,
`created_at`.

### 2.8 Danh mục dùng chung
- `library_catalog_entries (id, organization_id NULL, catalog, code, label_vi, status, version)` — `catalog`: `support_need_tag
  \| material \| ebp \| method \| setting \| vague_verb \| safety`. Thẻ nhu cầu hỗ trợ gắn `group_code` (7 nhóm 002).
- `library_terms (id, organization_id NULL, term_norm, synonyms_norm text[], status)` — từ đồng nghĩa đã duyệt (FR-050).
- `library_support_scale (code, rank)` lớp `global` — 5 mức D-18 mặc định + 3 giá trị đặc biệt (FR-021);
  `library_support_scale_labels (organization_id, code, label_vi, hidden)` lớp `tenant`.

### 2.9 Tổ chức
- `library_org_settings (organization_id PK, require_independent_review_documents boolean default true, …)` — lớp `tenant`.
- `library_hidden_global_items (organization_id, item_id)` — lớp `tenant` (FR-044).
- `library_feedback (id, organization_id, version_id, kind, text_vi, created_by, status, created_at)` — lớp `tenant` (FR-036).
- `library_import_batches (id, organization_id, file_id, status, row_errors jsonb, created_by, created_at)` — lớp `tenant`.

### 2.10 Nền tảng
- `platform_library_roles (user_id, role, granted_by, granted_at, revoked_at)` — lớp `platform`; `role`: `author \| reviewer \|
  reviewer_ot \| reviewer_slp \| reviewer_behavior \| manager`.

## 3. Schema `content` theo loại (Zod, `packages/contracts/src/v1/library/`)

- **skill:** `description_vi`, `developmental_stage_hint_vi?`.
- **goal:** `observable_behavior_vi`, `condition_vi`, `support_level_target` (mã thang), `measurement` { `primary`: {type, params},
  `secondary?` }, `mastery` (union theo loại chỉ số: ngưỡng + đơn vị + số buổi + số người/bối cảnh), `generalization`,
  `maintenance`, `applicability` { `communication_modalities[]`, `settings[]`, `not_applicable_when_vi` },
  `support_strategies_vi`, `materials_vi[]`, `family_friendly_text_vi?`.
- **activity:** `purpose_vi`, `steps_vi[]` (đánh số), `duration_minutes`, `difficulty` { easier_vi[], harder_vi[] },
  `support_by_level` { mã mức → hướng dẫn }, `fading_vi`, `interest_adaptations` { nhóm sở thích → gợi ý },
  `support_need_adaptations` { thẻ → gợi ý }, `data_recording` { measurement type + hướng dẫn }, `stop_conditions_vi[]`,
  `home_guidance_vi?` (bắt buộc khi có bối cảnh `HOME`).
- **document:** `description_vi`, `file_id` (mục đích `library_document`).

Loại chỉ số (FR-020): `FREQUENCY`, `DURATION`, `COUNT`, `TRIAL_PERCENT` (cần `min_opportunities`), `INDEPENDENT_PERCENT`,
`TASK_ANALYSIS` (cần `steps`), `PROMPT_LEVEL`, `LATENCY`, `GENERALIZATION`, `MAINTENANCE`, `QUALITATIVE`. `%` chỉ hợp lệ với
`TRIAL_PERCENT`, `INDEPENDENT_PERCENT`, `TASK_ANALYSIS`.

## 4. Hàm và trigger

| Hàm | Kiểu | Ai gọi | Việc |
|---|---|---|---|
| `library_transition(version_id, to_status, reason?)` | SECURITY DEFINER | `app_user`, `app_platform` | Kiểm vai trò, độc lập tác giả–kiểm định, kiểm định chuyên ngành, kiểm tra tự động đã đạt (cờ từ service), chu trình DAG; công bố → deprecate bản cũ + ghi `library_version_events` + audit |
| `library_check_cycle(version_id)` | STABLE | nội bộ | CTE đệ quy |
| `library_same_scope_ref()` | trigger | — | chặn tham chiếu chéo tổ chức |
| `library_versions_immutable()` | trigger | — | bất biến từ approved |
| `library_query_goals(filters jsonb)`, `library_query_activities(filters jsonb)`, `library_query_version(code, version)`, `library_query_events_since(id)` | SECURITY DEFINER, STABLE | `app_user`, `app_job` | Contract `LibraryQuery`: tenant hiện tại + chung; chỉ Published (trừ `library_query_version`); mức A–C khi `purpose = 'ai'` |

## 5. Migration

| # | Tên | Nội dung |
|---|---|---|
| 0040 | `library_core` | bảng §2, RLS, trigger, registry `shared_catalog`, `platform_library_roles`, seed thang mức hỗ trợ + danh mục khởi tạo (Draft/active theo loại) |
| 0041 | `library_search` | index trgm trên `search_text`, index thẻ, hàm tìm kiếm có phân trang |
| 0042 | `library_query` | hàm contract, `library_version_events`, quyền EXECUTE |

## 6. Đánh giá dữ liệu cá nhân

003 chỉ lưu dữ liệu tài khoản nhân sự (id người biên soạn/kiểm định) và nội dung chuyên môn. Phản hồi thực địa và trường văn bản
tự do có cảnh báo không nhập dữ liệu trẻ; quét rò rỉ (leak-scan) của 002 mở rộng sang bảng 003 trong test bảo mật.
