# Contract nội bộ — 002

**Ngày:** 2026-12-03. Interface công khai (`index.ts`) của các module 002 và các **mở rộng** interface 001. Chữ ký TypeScript
chỉ mô tả contract, không phải code. Mọi interface đọc là **chỉ đọc**, nhận `TenantContext`, kiểm tra quyền bên trong,
và trả dữ liệu theo **mức truy cập** của người gọi (không bao giờ trả nhiều hơn). Feature sau (003–010) **chỉ** dùng
các interface này; không đọc bảng 002 trực tiếp (Hiến chương VIII).

## 1. Mở rộng interface của 001 (cần duyệt cùng plan 002)

```ts
// db/context.ts — thêm vai trò đang chọn (R2-03). Tương thích ngược.
withDbContext(db, { organizationId, userId, activeRole?: OrgRole }, fn, opts?);

// authz — grant theo trẻ
type Grant = "O" | "B" | "self" | "PC" | "PCL" | "PCT" | "LK" | "R" | null;
// SubjectAccessProvider giữ nguyên chữ ký; 002 đăng ký subjectType "student" với action dạng "student:<level>".

// platform/files — mục đích tệp do module đăng ký (thay cho if/else theo purpose ở download.ts)
registerFilePurpose(purpose: FilePurpose, rule: {
  maxBytes: number; contentTypes: string[]; scan: boolean;
  canRead(db: TenantDb, ctx: TenantContext, file: FileRow): Promise<boolean>;   // gọi mỗi lần cấp liên kết
  auditDownload: boolean;
}): void;
storeUpload(db, ctx, input: { purpose; bytes: Readable; declaredName?: string }): Promise<FileRef>; // kiểm tra nội dung, giới hạn, lưu vào vùng cách ly, scan_status = pending
interface MalwareScanner { scan(input: Readable, opts: { timeoutMs: number }): Promise<"clean" | "infected" | "error">; } // ClamdScanner | FakeScanner; "error"/timeout → scan_status "failed" (FR-051a)
readFileContent(db, ctx, fileId): Promise<Readable>; // ném FileNotReadyError khi scan_status ∉ {clean, not_required} — dùng bởi tải xuống, xử lý ảnh, imports

// platform/export — xuất dạng gói (ZIP) cho trọn bộ một trẻ
registerBundleExporter(def: {
  key: string; action: Action;
  build(db: TenantDb, ctx: TenantContext, params: unknown): AsyncIterable<{ path: string; content: Buffer | Readable }>;
}): void;

// platform/notifications
notifyUser(db, ctx, input: { userId: string; kind: NotificationKind; refType: string; refId: string }): Promise<void>;
```

## 2. `modules/students` (index.ts)

```ts
type AccessLevel = "S0" | "S1" | "S2" | "S2F" | "S3M" | "S3" | "P0";

// Quyền theo trẻ — dùng bởi mọi feature có dữ liệu gắn trẻ (004–010)
getStudentLevels(ctx, studentId): Promise<ReadonlySet<AccessLevel>>;        // rỗng = không tồn tại hoặc ngoài phạm vi
assertStudentLevel(ctx, studentId, level: AccessLevel): Promise<void>;       // NotFound (404) + audit "denied"

// Trẻ tôi phụ trách (005)
listMyAssignedStudents(ctx): Promise<Array<{ studentId; studentCode; displayName; ageMonths; careRole; branchId }>>;
onAssignmentChanged(handler: (e: { organizationId; studentId; membershipId; change: "started" | "ended" }) => Promise<void>): void;

// Thành phần nhận diện trẻ (FR-086) — S0
getStudentChip(ctx, studentId): Promise<{ studentId; displayName; initials; ageMonths; photoUrl?: string; isSynthetic: boolean }>;

// Hồ sơ cho lập kế hoạch (004) — S2 (+S2F nếu có quyền) + khuyến nghị đã xác minh/đã chia sẻ, kèm nguồn và ngày
getPlanningProfile(ctx, studentId): Promise<{
  domains: Array<{ code: DevelopmentDomainCode; dataState; description?; doesWell?; difficulties?; source; recordedOn }>;
  items: Array<{ id; kind: ProfileItemKind; content; category?; domainCode?; source; recordedOn; status }>;
  sharedRecommendations: Array<{ text; facilityName; examinedOn }>;
  verifiedAssessmentSummaries?: Array<{ recordType; facilityName; examinedOn; recommendations }>; // chỉ khi người gọi có S3
  priorEducationalAssessments: Array<{ assessor; assessedOn; toolName?; summary; source: "N2_EDUCATIONAL_ASSESSMENT" }>;
}>; // KHÔNG bao giờ trả hồ sơ khám chưa xác minh như dữ liệu chính thức (FR-037)

// Góc nhìn tối thiểu cho AI (006/010) — chỉ khi consent gate M5 cho phép; bí danh hóa ≠ ẩn danh
getAiMinimalView(ctx, studentId): Promise<
  | { allowed: false; reason: ConsentDenyReason }
  | { allowed: true; pseudonymLabel: string; ageMonths: number;
      items: Array<{ kind; content; domainCode?; source; recordedOn }> }>; // không tên, không ngày sinh, không S1/S2F/S3
getPseudonymLabel(ctx, studentId): Promise<string>;

// Người giám hộ được nhận thông tin (008/009) — FR-013a
listInfoRecipients(ctx, studentId): Promise<Array<{ relationshipId; guardianId; displayName; relationType; isPrimaryContact;
  linkedMembershipIds: string[] }>>; // chỉ verified + active + may_be_contacted

// Liên kết phụ huynh đã xác minh (009)
listVerifiedChildrenOfCurrentParent(ctx): Promise<Array<{ studentId; displayName; branchId }>>;

// Dòng thời gian dùng chung (004, 005, 007, 008, 010 đăng ký loại sự kiện)
registerTimelineEventType(def: { type: string; ownerFeature: string; sensitivity: Exclude<AccessLevel, "S3" | "P0">;
  summaryKey: string; allowedParams: string[] }): void;
appendTimelineEvent(db: TenantDb, ctx, e: { type; studentId; occurredOn: string; source: SourceCode; refType; refId;
  domainCode?: DevelopmentDomainCode; params?: Record<string, string | number> }): Promise<void>; // append-only, cùng transaction
queryTimeline(ctx, studentId, f: { types?; from?; to?; domainCode?; cursor?; limit? }): Promise<Page<TimelineEventView>>;

// Danh mục ổn định
DEVELOPMENT_DOMAIN_CODES: readonly DevelopmentDomainCode[];   // 9 mã R2-20
SOURCE_CODES: readonly SourceCode[];                          // N1..N6 + SYSTEM

// Cho imports (không dùng bởi feature khác)
importApi: {
  findDuplicates(db, ctx, candidate): Promise<DuplicateCandidate[]>;
  createFromImport(db, ctx, row: ImportStudentInput & { importBatchId; importRowId }): Promise<{ studentId; guardianIds }>;
  fillEmptyFromImport(db, ctx, studentId, fields, ref): Promise<{ filled: Record<string, unknown> }>;
  listDependentsOf(db, ctx, studentIds): Promise<Map<string, string[]>>; // dữ liệu phát sinh chặn hoàn tác
  undoImported(db, ctx, ref): Promise<{ removed: string[]; reverted: string[]; manual: string[] }>;
};
```

Đăng ký lúc khởi động: `registerSubjectAccessProvider({ subjectType: "student", … })`, `registerConsentSubjectDirectory(…)`
(cài đặt cổng của `consent`), exporter `students.*`, mục đích tệp `student_document`/`student_photo`, job
`students.purge_drafts`, `students.expire_transfers`, `students.apply_transfer`, `students.end_invalid_assignments`.

## 3. `modules/consent` (index.ts) — consent gate dùng chung

```ts
type PurposeCode = "M1_EDUCATION_RECORD" | "M2_HEALTH_RECORD" | "M3_CHILD_PHOTO" | "M4_GUARDIAN_ONLINE_SHARING" | "M5_AI_PROCESSING";
type ConsentDenyReason = "consent_missing" | "consent_refused" | "consent_withdrawn" | "consent_conflict" | "real_data_locked" | "unknown";

// ĐIỂM KIỂM TRA DÙNG CHUNG — mọi feature PHẢI gọi trước khi xử lý dữ liệu trẻ theo mục đích (FR-017).
checkProcessing(ctx, studentId, purpose: PurposeCode): Promise<{ allowed: true; formVersionId: string } | { allowed: false; reason: ConsentDenyReason }>;
assertProcessing(ctx, studentId, purpose): Promise<void>;     // ném ConsentRequiredError (→ 409 consent_required) + audit "consent.gate.denied"
getConsentStates(ctx, studentId): Promise<Record<PurposeCode, { state: "granted" | "refused" | "withdrawn" | "conflict" | "none"; formVersionId?: string }>>;
// Fail-closed: lỗi DB/thiếu dữ liệu/không xác định → allowed:false reason "unknown".

// Kiểm tra lại trong tác vụ nền (FR-017b, FQ-4/6) — BẮT BUỘC cho mọi job xử lý dữ liệu trẻ theo mục đích (002 imports.apply,
// files.normalize_image ảnh trẻ; 006/010 job AI). Mỗi assert đọc trạng thái mới nhất từ DB, không cache.
openConsentCheckpoint(ctx, studentId, purposes: PurposeCode[]): Promise<{
  assertStillAllowed(): Promise<void>; // ném ConsentWithdrawnDuringJobError → job dừng phần thuộc mục đích đó, audit "consent.gate.denied"
}>; // ném ngay khi gate đã chặn lúc job bắt đầu (job đang chờ không chạy)
// M5: thêm điều kiện org_data_controls.real_data_enabled || student.is_synthetic (FR-017a). 002 không gọi AI.

// Khóa nền tảng
getDataControls(ctx): Promise<{ realDataEnabled: boolean; guardianV2Enabled: boolean; bulkVerificationEnabled: boolean }>;

// Cổng ngược (tránh phụ thuộc vòng) — students cài đặt
interface ConsentSubjectDirectory {
  studentExistsInScope(db, ctx, studentId): Promise<{ branchId: string; isSynthetic: boolean } | null>;
  relationshipCanConsent(db, ctx, relationshipId, studentId): Promise<boolean>; // active + authority + verified
  onPurposeWithdrawn(db, ctx, studentId, purpose: PurposeCode): Promise<void>;   // thu hồi khuyến nghị chia sẻ; mục essential_safety → consent_review_status "needs_review" + người chịu trách nhiệm (FR-018c)
}
registerConsentSubjectDirectory(d: ConsentSubjectDirectory): void;

// Sổ yêu cầu dữ liệu (dùng bởi 014 sau này)
listOpenDataRequests(ctx, f?): Promise<Page<DataRequestView>>;
```

## 4. `modules/imports` (index.ts)

```ts
registerImportTarget(def: { key: "students"; fields: ImportFieldDef[]; apply: …; undo: … }): void; // 002 chỉ đăng ký "students"
// Routes và job nội bộ; không feature nào khác gọi ở 002.
interface SpreadsheetReader { // thay được exceljs bằng thư viện khác (R2-11)
  listSheets(file: Readable): Promise<string[]>;
  readRows(file: Readable, sheet: string, limits: { maxRows: number; maxInflatedBytes: number }): AsyncIterable<RawRow>;
}
```

## 5. Job mới (payload chỉ chứa ID, ký HMAC theo R-12 của 001)

| Job | Tenant | Idempotency key | Ghi chú |
|---|---|---|---|
| `files.scan` | ✔ | `fileId` | hàng đợi riêng, `CLAMD_MAX_CONCURRENCY` (mặc định 1), timeout/tệp; `clean` → rời vùng cách ly; lỗi/timeout → `failed` (thử lại có giới hạn), không bao giờ coi là sạch (FR-051a) |
| `files.normalize_image` | ✔ | `fileId` | chỉ sau `clean`; HEIC → JPEG, bỏ metadata; ảnh trẻ: `openConsentCheckpoint` M3 trước khi ghi |
| `imports.inspect` / `imports.validate` / `imports.apply` / `imports.undo` | ✔ | `batchId:stage:n` | chạy với vai trò người nhập (payload đã ký có `activeRole`); chỉ đọc tệp `clean`; `validate` loại trường S2 thiếu M1 trước khi ghi staging; `apply` dùng `openConsentCheckpoint` M1 cho mỗi trẻ (FR-017b, FQ-3) |
| `imports.purge` | ✔ (system) | `orgId:date` | xóa tệp nguồn/staging > 7 ngày, báo cáo lỗi > 24 giờ |
| `students.purge_drafts` | ✔ (system) | `orgId:date` | nháp > 7 ngày |
| `students.expire_transfers` / `students.apply_transfer` | ✔ (system) | `transferId` | 14 ngày / ngày hiệu lực |
| `students.end_invalid_assignments` | ✔ (system) | `orgId:date` | kết thúc phân công khi membership/vai trò mất (quyền đã mất tức thì nhờ hàm quyền; job chỉ dọn dữ liệu) |
| `consent.dsr_due_reminders` | ✔ (system) | `orgId:date` | thông báo ≤ 7 ngày/quá hạn |
| `export.student_bundle` | ✔ | `exportId` | gói ZIP trọn bộ một trẻ |

Tác nhân `system` thêm vào danh sách trắng: `system:students-maintenance`, `system:imports-maintenance`, `system:consent-reminders`.
