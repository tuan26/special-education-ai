# Đề xuất Kiến trúc — Modular Monolith tối ưu chi phí

**Phiên bản:** 0.2 — 2026-12-01 · Trạng thái: **D-04, D-05 (có điều kiện), D-08, D-15 đã duyệt**; D-06, D-19 Pending
Liên quan: Hiến chương (`.specify/memory/constitution.md`), `../product/feature-dependencies.md`

> Tài liệu này ở mức kiến trúc. Lựa chọn thư viện chi tiết sẽ được chốt trong `plan.md` của từng
> feature (bắt đầu từ 001) qua `/speckit-plan`.

---

## 1. Tiêu chí lựa chọn

1. Một người (founder) + AI agents vận hành được → **ít ngôn ngữ, ít dịch vụ, ít thành phần chạy**.
2. Chi phí hạ tầng pilot ≤ 3,5 triệu đồng/tháng (ước tính §10.1: 1,5–3,4 triệu).
3. Bảo mật/tenant isolation là thuộc tính của kiến trúc, không phụ thuộc vào việc lập trình viên "nhớ".
4. AI là thành phần thay thế được và có thể tắt mà hệ thống vẫn chạy.
5. AI coding agents viết code tốt và nhất quán (hệ sinh thái phổ biến, kiểu dữ liệu chặt).

## 2. Lựa chọn backend: TypeScript vs FastAPI

| Tiêu chí | **TypeScript (đề xuất)** | FastAPI (Python) |
|---|---|---|
| Số ngôn ngữ trong dự án | 1 (frontend Next.js đã là TS) | 2 |
| Chia sẻ schema/kiểu giữa FE–BE | Trực tiếp (Zod dùng chung → OpenAPI) | Qua sinh mã từ OpenAPI |
| Hệ sinh thái AI/ML | Đủ cho gọi API (SDK chính thức của các LLM/STT provider) | Mạnh hơn nếu tự xử lý mô hình |
| Nhu cầu tự chạy mô hình ML | Không có (Hiến chương VIII: không tự huấn luyện) | — |
| Chi phí vận hành, CI | Một toolchain, một image cơ sở | Hai toolchain |
| Rủi ro | Kỷ luật ranh giới module phải được ép bằng lint | — |

**Đã duyệt (D-04):** TypeScript end-to-end, PostgreSQL, Modular Monolith; **AI integration là module độc lập** (§7). Nếu sau này cần xử lý âm thanh/ML cục bộ, thêm một
worker Python riêng cho đúng phần đó (vẫn là một job type trong cùng hàng đợi).

## 3. Tổng quan kiến trúc

```mermaid
graph LR
  subgraph Client
    PWA[Next.js PWA<br/>giáo viên · chuyên gia · phụ huynh · quản lý]
  end
  subgraph "Máy chủ ứng dụng (1 VM, Docker Compose)"
    RP[Reverse proxy<br/>TLS tự động]
    WEB[web: Next.js]
    API[api: HTTP API<br/>Modular Monolith]
    WK[worker: cùng codebase api<br/>chạy job nền]
  end
  DB[(PostgreSQL<br/>RLS theo tenant<br/>+ hàng đợi job)]
  OBJ[(Object Storage S3<br/>mã hóa, URL ký ngắn hạn)]
  AIP[[AI providers<br/>STT · LLM<br/>qua lớp trừu tượng]]
  MON[[Giám sát lỗi<br/>đã lọc PII]]

  PWA --> RP --> WEB
  RP --> API
  API --> DB
  WK --> DB
  API --> OBJ
  WK --> OBJ
  WK --> AIP
  API --> MON
  WK --> MON
```

- **3 tiến trình, 1 codebase backend:** `web` (Next.js), `api` (HTTP), `worker` (job nền). `api` và
  `worker` là hai entrypoint của cùng một ứng dụng → chung module, chung kiểm tra quyền.
- **PostgreSQL làm cả hàng đợi job** (thư viện queue trên Postgres, ví dụ pg-boss): không cần Redis
  hay message broker → bớt một dịch vụ, job được lưu bền và phục hồi được (FR-115).
- **Không có Redis/Elasticsearch/Kafka** ở MVP. Tìm kiếm thư viện dùng full-text search của
  PostgreSQL (có hỗ trợ bỏ dấu tiếng Việt qua `unaccent`). Bổ sung chỉ khi có số liệu chứng minh.

### Công nghệ đề xuất

| Lớp | Lựa chọn | Lý do |
|---|---|---|
| Monorepo | pnpm workspaces | Có sẵn trong môi trường; nhẹ |
| Frontend | Next.js (App Router) + TypeScript + Tailwind CSS + component dựa trên Radix (shadcn/ui) | Đúng mục 6.1; Radix hỗ trợ accessibility |
| PWA/offline | Service worker + IndexedDB cho bản nháp buổi học | FR-043, mạng yếu |
| API | Node.js + Fastify + Zod (schema → OpenAPI) | Nhẹ, nhanh, schema validation ở biên |
| Truy cập DB | Kysely (query builder có kiểu) + migration up/down | Dễ đặt `SET LOCAL` cho RLS; migration rollback được |
| Database | PostgreSQL 16+ | Mục 6.1 |
| Job queue | pg-boss (trên PostgreSQL) | Idempotency key, retry, lưu trạng thái |
| Auth | Session phía server (cookie HttpOnly, token opaque lưu băm trong DB), mật khẩu argon2id, TOTP cho vai trò đặc quyền | Thu hồi phiên tức thì (FR-003); chi tiết thư viện chốt ở plan 001 |
| Test | Vitest (unit/integration), Testcontainers PostgreSQL, Playwright (E2E, mobile viewport) | Chromium/Playwright có sẵn |
| CI | GitHub Actions: lint, typecheck, test, migration up/down, kiểm tra ranh giới module | Mục 8.5 |
| Deploy | Docker Compose trên 1 VM + reverse proxy TLS tự động | Rẻ, đơn giản; nâng cấp lên 2 VM khi cần |

## 4. Module và ranh giới

Mỗi module là một thư mục `apps/api/src/modules/<module>/` với cấu trúc:
`api/` (route + schema), `application/` (use case), `domain/` (logic thuần, test được),
`infra/` (repository, SQL), `index.ts` (**interface công khai duy nhất**). Quy tắc lint cấm import
vào bên trong module khác. Mỗi module **sở hữu bảng của mình**; module khác chỉ đọc qua interface
công khai (không join chéo module trong code nghiệp vụ; view đọc-chỉ cho báo cáo được phép nếu ghi
rõ trong plan).

| Module | Bảng sở hữu (entity Master Req. mục 7) | Feature | Release |
|---|---|---|---|
| `identity` | User, Credential, Session, MfaFactor, PasswordResetToken | 001 | R0 |
| `tenancy` | Organization, Branch, Membership, Invitation, RoleAssignment, ModuleSetting (= FeatureFlag theo tổ chức ở MR §7) | 001 | R0 |
| `authz` | Không bảng riêng. Role/Permission (MR §7) được hiện thực là **danh mục vai trò cố định + chính sách quyền trong code** (có version, có test), không phải bảng cấu hình, vì 7 vai trò đã xác định và quyền tùy biến làm tăng rủi ro leo thang đặc quyền. Cung cấp cơ chế SubjectAccessGrant (quyền theo đối tượng) để `students` cấp quyền theo trẻ | 001 | R0 |
| `audit` | AuditEvent (append-only) | 001 | R0 |
| `platform` | BackgroundJob (của queue), FileObject, DataExport (khung xuất dữ liệu: mỗi module đăng ký exporter của mình — Hiến chương XIII) | 001 | R0 |
| `students` | Student, Guardian, GuardianRelationship, Enrollment, StudentAssignment (dữ liệu cho SubjectAccessGrant), BranchTransfer, DiagnosticDocument, DevelopmentProfile, TimelineEvent | 002 | R1 |
| `consent` | ConsentRecord, ProcessingPurpose (R1); DataRequest, RetentionPolicy, DataProcessor (R3) | 002, 014 | R1/R3 |
| `library` | SkillDomain, SkillGroup, Skill, SkillGoal, Activity, KnowledgeSource, KnowledgeReview, ContentVersion | 003 | R1 |
| `planning` | Assessment, EducationPlan, PlanVersion, PlanGoal, Approval | 004 | R1 |
| `sessions` | Schedule (tối thiểu), TeachingSession, SessionGoal, Observation, Measurement, Incident | 005 | R1 |
| `progress` | GoalProgress (dẫn xuất), WeeklyReview, MonthlyReview, ParentReport | 007, 008 | R1 |
| `voice` | AudioRecording, Transcript, ExtractionResult | 006 | R2 |
| `ai` | AiTask (hàng đợi + contract), AiProviderConfig, AiModelRoute, AiInvocation, UsageRecord, AiQuota | 006 | R2 |
| `parents` | HomeActivity, ParentObservation, ReportView | 009 | R3 |
| `notifications` | Notification (trong ứng dụng, tối thiểu — 005/R1 cho "Báo sự việc"), NotificationPreference, Web Push, email giao dịch (009/R3) | 005, 009 | R1/R3 |
| `recommendations` | Recommendation, ReviewAlert | 010 | R4 |
| `operations` | Class, Room, StaffProfile, StaffAssignment, Attendance (mở rộng Schedule) | 011 | R5 |
| `billing` | TuitionPlan, Invoice, Payment | 012 | R5 |
| `saas` | Plan, Subscription, SupportTicket, SupportAccessGrant | 013 | R5 |

## 5. Tách biệt tenant (FR-110, Hiến chương VI) — *D-15 đã duyệt 2026-12-02*

Mô hình: **một database, một schema, cột `organization_id` trên mọi bảng thuộc tenant**, hai lớp bảo vệ. RLS là lớp bắt buộc nhưng không duy nhất. Tách biệt áp dụng cho 11 kênh: database, API, object storage, tác vụ nền, cache, xử lý AI, RAG/vector, nhập/xuất, thông báo, log, sao lưu/khôi phục (chi tiết: spec 001 FR-021a). Role ứng dụng không BYPASSRLS, không sở hữu bảng; mọi bảng tenant FORCE RLS; có kiểm tra danh mục tự động:

1. **Lớp ứng dụng:** mọi request có `TenantContext` (người dùng, tổ chức đang hoạt động, vai trò,
   phạm vi). Repository bắt buộc nhận context; không có hàm truy vấn "không tenant". Mọi thao tác
   đi qua `authz.can(actor, action, resource)`.
2. **Lớp database — Row-Level Security:** mỗi transaction đặt `SET LOCAL app.organization_id`; chính
   sách RLS trên mọi bảng tenant chỉ cho thấy dòng khớp. Ứng dụng kết nối bằng role **không có**
   `BYPASSRLS`. **Tác vụ nền cũng chạy bằng role ứng dụng**, với ngữ cảnh tổ chức lấy từ payload (FR-021a). Role đặc quyền chỉ dùng cho migration. Thao tác của QT SaaS dùng role nền tảng riêng, không có quyền trên bảng nghiệp vụ tenant.
3. **Kiểm thử:** bộ test tự động tạo 2 tổ chức × 2 chi nhánh × nhiều vai trò, thử mọi endpoint với
   ID chéo → phải trả 404 (không lộ sự tồn tại). Chạy trong CI cho mọi PR.

Khóa chính dùng UUID (v7 — có thứ tự thời gian) để không đoán được ID và index tốt.

Quyền theo trẻ: chính sách mặc định — giáo viên chỉ thấy trẻ được phân công; chuyên gia thấy trẻ
được phân công hoặc trẻ trong chi nhánh được cấp phạm vi; quản lý chi nhánh thấy trẻ trong chi
nhánh; nhân viên hành chính chỉ thấy trường hành chính (không thấy dữ liệu chuyên môn); quản trị
SaaS không thấy dữ liệu trẻ (D-06).

## 6. ERD mức khái niệm (R0–R1)

```mermaid
erDiagram
  ORGANIZATION ||--o{ BRANCH : has
  ORGANIZATION ||--o{ MEMBERSHIP : has
  USER ||--o{ MEMBERSHIP : holds
  MEMBERSHIP ||--o{ ROLE_ASSIGNMENT : grants
  BRANCH ||--o{ ROLE_ASSIGNMENT : "scopes (optional)"
  USER ||--o{ SESSION : has
  ORGANIZATION ||--o{ AUDIT_EVENT : records

  BRANCH ||--o{ STUDENT : enrolls
  STUDENT ||--o{ GUARDIAN_RELATIONSHIP : has
  GUARDIAN ||--o{ GUARDIAN_RELATIONSHIP : has
  STUDENT ||--o{ STUDENT_ASSIGNMENT : "assigned to"
  MEMBERSHIP ||--o{ STUDENT_ASSIGNMENT : "teacher/specialist"
  STUDENT ||--o{ CONSENT_RECORD : has
  STUDENT ||--o{ DIAGNOSTIC_DOCUMENT : has
  STUDENT ||--|| DEVELOPMENT_PROFILE : has
  STUDENT ||--o{ BRANCH_TRANSFER : history

  SKILL_DOMAIN ||--o{ SKILL : contains
  SKILL ||--o{ SKILL_GOAL : has
  SKILL_GOAL }o--o{ ACTIVITY : "suggested"

  STUDENT ||--o{ ASSESSMENT : has
  STUDENT ||--o{ EDUCATION_PLAN : has
  EDUCATION_PLAN ||--o{ PLAN_VERSION : versions
  PLAN_VERSION ||--o{ PLAN_GOAL : contains
  PLAN_GOAL }o--|| SKILL_GOAL : "based on (optional)"
  PLAN_VERSION ||--o{ APPROVAL : approvals

  STUDENT ||--o{ TEACHING_SESSION : attends
  TEACHING_SESSION ||--o{ OBSERVATION : records
  OBSERVATION ||--o{ MEASUREMENT : has
  MEASUREMENT }o--|| PLAN_GOAL : measures
  PLAN_GOAL ||--o{ GOAL_PROGRESS : derived
  STUDENT ||--o{ WEEKLY_REVIEW : has
```

Nguyên tắc toàn vẹn lịch sử:
- `PlanVersion` đã duyệt **bất biến**; sửa = tạo phiên bản mới. `Measurement` tham chiếu
  `PlanGoal` của phiên bản cụ thể → báo cáo cũ luôn tái tạo được.
- Quan sát đã xác nhận không bị sửa đè: sửa = tạo bản ghi sửa đổi + lý do (FR-043).
- `GoalProgress` là dữ liệu **dẫn xuất**, có thể tính lại từ `Measurement`.
- Xóa mềm (soft delete) cho dữ liệu nghiệp vụ; xóa cứng chỉ qua quy trình xóa dữ liệu (FR-112) có audit.
- Khóa ngoại đầy đủ (referential integrity); mọi bảng tenant có index bắt đầu bằng `organization_id`.

**Migration strategy:** mỗi feature thêm migration của riêng nó; mỗi migration có `down`; thay đổi
phá vỡ theo mô hình expand → migrate → contract qua hai lần phát hành; CI chạy up → down → up.

**Backup:** sao lưu toàn phần hằng ngày + WAL liên tục (khôi phục theo thời điểm), mã hóa, lưu ở
object storage khác vùng/khác nhà cung cấp; thử restore định kỳ hằng tháng (runbook).

## 7. Kiến trúc AI (R2, R4)

> Thiết kế chi tiết AI Provider Abstraction cho 5 loại tác vụ (STT, trích xuất, tạo báo cáo, đề xuất IEP, phân tích tiến bộ): `docs/architecture/ai-provider-abstraction.md`. Benchmark: `docs/business/ai-evaluation-plan.md`.

Quy trình theo mục 6.3 Master Requirements, triển khai như chuỗi job idempotent:

```
Audio (tải lên, mã hóa) → [job] STT → Transcript
  → [job] Trích xuất: LLM structured output với danh sách mục tiêu ĐANG ÁP DỤNG của trẻ
  → Kiểm tra schema → Kiểm tra quy tắc nghiệp vụ (số liệu phải xuất hiện trong transcript,
    mục tiêu phải thuộc IEP đang áp dụng, đánh dấu chưa rõ)
  → ExtractionResult (nháp) → Giáo viên xác nhận → Observation chính thức (module sessions)
```

- **Module AI độc lập (D-04, D-08):** nghiệp vụ lõi chỉ biết các **contract có phiên bản**:
  `AiTaskRequest` / `AiTaskResult` dạng JSON Schema. Mỗi loại tác vụ (transcribe, extract_observation,
  classify, summarize, draft_plan) có schema đầu vào/đầu ra riêng. Module lõi (`sessions`, `planning`…)
  **không import SDK của nhà cung cấp**, và quy tắc lint chặn điều này.
- **Ports & adapters:** `SpeechToTextPort`, `StructuredGenerationPort` với adapter cho từng nhà cung cấp,
  cộng một adapter giả lập (fake) cho test và demo. Đổi provider hoặc model = đổi cấu hình theo loại tác
  vụ, không sửa nghiệp vụ.
- **Ranh giới thực thi độc lập ngôn ngữ:** tác vụ AI được ghi vào hàng đợi trên PostgreSQL với payload
  JSON theo schema. Bộ thực thi hiện tại viết bằng TypeScript. Nếu sau này cần, một **service Python** có
  thể nhận cùng contract (đọc cùng hàng đợi hoặc qua HTTP nội bộ) mà không thay đổi module lõi.
- **Định tuyến model theo tác vụ:** cấu hình `task_type → provider/model/effort`. Mặc định là model chi
  phí thấp; chỉ nâng model khi eval chứng minh cần thiết (D-08).
- **Giảm thiểu dữ liệu:** chỉ gửi transcript + mã mục tiêu + mô tả mục tiêu; thay tên trẻ bằng
  nhãn ("Trẻ"); không gửi chẩn đoán, ngày sinh, thông tin gia đình.
- **Không có AI → vẫn chạy:** lỗi/timeout/vượt hạn mức → giữ audio + transcript (nếu có) → giáo
  viên nhập thủ công; job retry có giới hạn.
- **Kiểm soát chi phí (Hiến chương X):** kiểm tra quota của trung tâm **trước** mỗi lần gọi. Mỗi lần gọi
  ghi `AiInvocation` (trung tâm, loại tác vụ, provider, model, token/giây âm thanh, chi phí ước tính),
  được tổng hợp thành `UsageRecord`. Cảnh báo ở 80% quota; khi vượt quota, tác vụ không thiết yếu bị
  dừng, chức năng thủ công vẫn chạy.
- **Eval:** bộ câu mẫu tiếng Việt giả lập (đọc bởi nhiều giọng vùng miền) + đáp án chuẩn; chạy
  trước mỗi lần đổi model/prompt; chỉ số: độ chính xác trường, tỷ lệ bịa số liệu (mục tiêu 0).

### Lựa chọn provider (D-08)

| Thành phần | Phương án | Ghi chú |
|---|---|---|
| STT tiếng Việt | (a) Provider Việt Nam (FPT.AI, Viettel AI…) · (b) API quốc tế (OpenAI, Google, …) · (c) Tự chạy Whisper/PhoWhisper | (a) dữ liệu ở trong nước, cần đánh giá chất lượng giọng trẻ/lớp học; (b) chất lượng tốt, chuyển dữ liệu ra nước ngoài; (c) cần GPU → không phù hợp ngân sách. **Đề xuất: so sánh (a) và (b) bằng eval trước khi chọn.** |
| LLM trích xuất, phân loại, tổng hợp | Model chi phí thấp (ứng viên: Claude Haiku 5.5) · nâng lên Sonnet 5.5 chỉ khi eval không đạt | Structured outputs; chọn bằng thực nghiệm E2 |
| LLM nháp IEP (R4) | Ứng viên: Claude Sonnet 5.5 | Khối lượng thấp; có thể so sánh với nhà cung cấp khác qua cùng contract |

Giá LLM tham khảo (USD / 1 triệu token, vào/ra) — nguồn: bảng giá chính thức trong tài liệu Claude API của Anthropic (https://platform.claude.com/docs/en/about-claude/pricing), bản lưu ngày 2026-11-03, tra cứu 2026-12-01; **phải tra lại trước khi chốt ngân sách**:
Haiku 5.5: 0,10 / 0,50 · Sonnet 5.5: 2 / 10 · Opus 5.5: 4 / 20. Chính sách lưu giữ dữ liệu
(bao gồm khả năng zero-data-retention theo thỏa thuận) **phải được xác minh với điều khoản hiện hành
trước khi gửi dữ liệu thật** (FR-113).

## 8. Bảo mật nền (FR-110, FR-111)

- TLS mọi kết nối; HSTS; cookie `HttpOnly; Secure; SameSite=Lax`; chống CSRF.
- Mã hóa lưu trữ: ổ đĩa VM/DB mã hóa; backup mã hóa; object storage mã hóa phía server; file nhạy
  cảm truy cập qua URL ký ≤ 5 phút sau kiểm tra quyền.
- Log có cấu trúc, **danh sách trắng trường được ghi**; không ghi body request, tên trẻ, nội dung
  ghi chú; giám sát lỗi bật lọc PII.
- Rate limit đăng nhập/khôi phục mật khẩu; khóa tạm theo tài khoản + IP.
- Secret qua biến môi trường/secret store; quét secret trong CI.
- Header bảo mật (CSP, X-Frame-Options…); kiểm tra dependency tự động.

## 9. Triển khai và hạ tầng (D-05)

| Môi trường | Cấu hình | Dữ liệu |
|---|---|---|
| Local | Docker Compose (Postgres, MinIO giả lập S3) | Giả lập |
| Staging | 1 VM nhỏ | Giả lập |
| Production | 1 VM 4 vCPU/8 GB (app + worker), PostgreSQL trên VM riêng hoặc dịch vụ managed, object storage | Thật (sau cổng FR-116) |

**Vị trí lưu trữ (D-05 — đã duyệt có điều kiện):** **ưu tiên** cloud tại Việt Nam cho production,
nhưng chưa phải kết luận pháp lý. Phải hoàn tất `docs/legal/data-residency-assessment.md` (vị trí lưu
trữ, backup, nhà cung cấp, dữ liệu xuyên biên giới, nghĩa vụ pháp lý) trước khi có dữ liệu thật.
Staging/dev đặt ở đâu cũng được vì chỉ chứa dữ liệu giả lập.

## 10. Ước tính chi phí

Tỷ giá giả định 1 USD ≈ 26.000 đ. Mọi con số là **ước tính để ra quyết định**, cần báo giá thực tế.

### 10.1. Hạ tầng hằng tháng

| Hạng mục | R0–R1 (dev/staging) | Pilot (production + staging) |
|---|---|---|
| VM ứng dụng | 300–600 nghìn | 800 nghìn – 1,5 triệu |
| PostgreSQL (VM riêng/managed) | dùng chung VM | 500 nghìn – 1,2 triệu |
| Object storage + backup (≤ 200 GB) | ~50 nghìn | 150–400 nghìn |
| Email giao dịch, giám sát lỗi, CI | gói miễn phí | 0–300 nghìn |
| Tên miền, chứng chỉ | ~30 nghìn (300 nghìn/năm) | ~30 nghìn |
| **Cộng** | **~0,4–0,7 triệu** | **~1,5–3,4 triệu** |

### 10.2. Chi phí AI

Xem mô hình đầy đủ cho trung tâm 40 trẻ tại `docs/business/ai-cost-model.md` (tạo bằng
`docs/business/ai_cost_model.py`). Tóm tắt, **chưa kiểm chứng**: tổ hợp đề xuất (Haiku 5.5 cho trích
xuất/phân loại/tổng hợp, Sonnet 5.5 chỉ cho nháp IEP) tốn ~6.300 đ/trẻ/tháng ở R2–R3 và ~8.000 đ/trẻ ở
R4, với giá STT trung bình. STT là khoản lớn nhất. Mục tiêu chi phí AI: D-20 (Pending).

### 10.3. Ngân sách

Xem `docs/business/budget-allocation.md` (D-13: nguyên tắc đã duyệt, con số Pending).

## 11. Thực tế triển khai Feature 001 (cập nhật 2026-12-02)

- **Monorepo:** `apps/api` (Fastify 5, Kysely, pg-boss), `apps/web` (Next.js 16, Tailwind 4, Radix), `packages/contracts` (Zod → OpenAPI).
- **Module API:** `identity`, `tenancy`, `authz`, `audit`, `platform` (jobs, email, files, export). Chỉ import qua `index.ts`;
  dependency-cruiser kiểm tra trong CI (vòng lặp chỉ tính phụ thuộc lúc chạy).
- **Role DB:** `app_owner` (NOLOGIN, sở hữu), `app_migrator`, `app_user` (API), `app_job` (worker), `app_platform` (QT SaaS).
  Truy vấn trước xác thực chỉ qua hàm `SECURITY DEFINER` hẹp. Migration 0001–0013 (danh mục: data-model.md §5).
- **Phiên:** session phía máy chủ, access 15 phút, refresh xoay vòng (`__Secure-rt`, giới hạn đường dẫn), CSRF double-submit + Origin.
- **Job:** pg-boss trên Postgres, phong bì ký HMAC; liên kết một lần (lời mời, đặt lại mật khẩu, mở khóa) được sinh **trong job**
  nên token gốc không nằm trong bảng hàng đợi. Lịch chạy định kỳ (kiểm tra chuỗi audit, cảnh báo lỗi) do worker tự đặt vào hàng đợi.
- **Tệp:** adapter ổ đĩa cục bộ + liên kết ký 5 phút; adapter S3-compatible bổ sung khi chốt nhà cung cấp (D-05).
- **Email:** SMTP (Mailpit ở dev/E2E); nhà cung cấp production chờ quyết định.
- **Triển khai:** `infra/compose/prod.yml` (Caddy, web, api, worker, Postgres + pgBackRest). Chưa triển khai.
