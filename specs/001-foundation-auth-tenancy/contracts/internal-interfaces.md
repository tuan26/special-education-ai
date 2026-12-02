# Contract nội bộ dùng chung — 001

**Ngày:** 2026-12-01, cập nhật 2026-12-02
Đây là interface công khai (`index.ts`) mà feature 001 cung cấp cho các feature sau. Theo Hiến chương
VIII, module khác **chỉ** được dùng các interface này. Mọi thay đổi phải qua plan được duyệt, vì nhiều
feature phụ thuộc vào chúng.

Chữ ký viết bằng TypeScript chỉ để mô tả contract; không phải code triển khai.

## 1. Tenant context (`modules/tenancy`)

```ts
interface TenantContext {
  readonly userId: string;
  readonly organizationId: string;
  readonly activeRole: OrgRole;
  readonly scopes: ReadonlyArray<{ kind: "org" } | { kind: "branch"; branchId: string }>;
  readonly requestId: string;
}
// Mở transaction, đặt app.org_id / app.user_id (SET LOCAL), chạy fn, commit/rollback.
withTenantTx<T>(ctx: TenantContext, fn: (db: TenantDb) => Promise<T>): Promise<T>;
```

Không có API nào để truy vấn dữ liệu tenant khi không có `TenantContext`. `TenantContext` chỉ được tạo từ phiên phía máy chủ (`resolveTenantContext(session)`) hoặc từ payload job đã kiểm tra (`runTenantJob`), không bao giờ từ input client (FR-022b). Hàm `resolveTenantContext` kiểm tra membership còn hoạt động, tổ chức không bị tạm ngừng, vai trò còn hiệu lực; nếu không đạt thì ném `TenantContextError` (dẫn tới 403 + audit).

## 2. Authorization (`modules/authz`)

```ts
can(ctx: TenantContext, action: Action, resource?: ResourceRef): Promise<Decision>;
// Decision = { allowed: true } | { allowed: false; reason: DenyReason }
// Route bị từ chối trả 404 (ngoài phạm vi) hoặc 403 (mfa_required | reauth_required | module_disabled).
assertCan(ctx, action, resource?): Promise<void>; // throws NotFound | Forbidden, tự ghi audit "denied"

interface SubjectAccessProvider {         // feature 002 trở đi đăng ký
  subjectType: string;                   // ví dụ "student"
  canAccess(ctx: TenantContext, subjectId: string, action: Action): Promise<boolean>;
}
registerSubjectAccessProvider(p: SubjectAccessProvider): void;
```

## 3. Audit (`modules/audit`)

```ts
recordAudit(db: TenantDb, e: AuditEventInput): Promise<void>;          // cùng transaction với hành động
recordAuditDetached(e: AuditEventInput): Promise<void>;                 // transaction riêng (denied/failure)
registerAuditRedaction(targetType: string, allowedFields: string[]): void; // danh sách trắng trước/sau
```

## 4. Background jobs (`modules/platform`)

```ts
// Job thuộc tenant: organizationId và actorUserId lấy từ ctx, KHÔNG nhận từ tham số.
enqueueTenantJob<P extends JobPayload>(ctx: TenantContext, name: TenantJobName, payload: P, opts: {
  idempotencyKey: string; runAt?: Date; retryLimit?: number;
}): Promise<{ jobId: string; deduplicated: boolean }>;
enqueuePlatformJob<P>(name: PlatformJobName /* danh sách trắng */, payload: P, opts: { idempotencyKey: string }): Promise<{ jobId: string; deduplicated: boolean }>;
// enqueueTenantJob ghi actor từ ctx và ký HMAC (jobName|orgId|actor|idempotencyKey|hash(payload)).
// Khi chạy: runTenantJob kiểm tra chữ ký TRƯỚC, rồi organizationId có, tổ chức còn hoạt động, actor còn membership (R-12);
// thiếu/sai → thất bại an toàn, không retry, audit + cảnh báo.
registerJobHandler<P>(name: JobName, handler: (ctx: JobContext, payload: P) => Promise<void>): void;
// JobContext có TenantContext dạng system khi payload có organizationId.
// Payload chỉ chứa ID, không chứa dữ liệu nhạy cảm. Schema Zod được kiểm tra khi enqueue và khi xử lý.
```

## 5. Files (`modules/platform`)

```ts
storeFile(db, ctx, input: { purpose: FilePurpose; contentType: string; bytes: Uint8Array | Readable }): Promise<FileRef>;
getDownloadUrl(db, ctx, fileId: string): Promise<{ url: string; expiresAt: Date }>; // ≤ 5 phút, sau assertCan
registerFilePurpose(purpose: FilePurpose, rule: { maxBytes: number; contentTypes: string[]; readAction: Action }): void;
```

## 6. Data export (`modules/platform`)

```ts
registerExporter(def: {
  key: string; action: Action;                 // ví dụ "export.org_admin"
  sheets: Array<{ name: string; columns: Column[]; rows: (db: TenantDb, ctx: TenantContext) => AsyncIterable<Row> }>;
}): void;
// Định dạng: csv (UTF-8 BOM, chống formula injection), xlsx. Chạy bằng job; tệp hết hạn sau 24 giờ.
```

## 7. Email (`modules/platform`)

```ts
interface EmailSender { send(msg: { to: string; template: EmailTemplate; vars: Record<string, string> }): Promise<void>; }
// Template cố định, đã duyệt; không chứa dữ liệu trẻ. Gửi qua job "email.send".
```

## 8. Error reporting

```ts
interface ErrorReporter { capture(err: unknown, meta: { source: "api" | "worker" | "web"; requestId?: string }): void; }
// Adapter mặc định: ops_error_events (đã lọc). Adapter ngoài chỉ thêm sau khi D-19 được duyệt.
```

## 9. Security notifications (`modules/identity`)

```ts
notifySecurityEvent(userId: string, event: SecurityEventType): Promise<void>;
// Ghi security_notifications + enqueue email (nếu có email). Mẫu cố định, không chứa bí mật (FR-016b).
// SecurityEventType gồm: password_changed, password_reset, mfa_enabled, mfa_disabled, mfa_factor_added,
// mfa_factor_removed, recovery_codes_regenerated, email_changed, new_device_login, account_locked,
// recovery_c2_requested, session_revoked_by_other, token_reuse_detected, account_replaced.
```

## 10. Clock

```ts
interface Clock { now(): Date; } // tiêm vào identity để test hết hạn phiên (TC-29)
```
