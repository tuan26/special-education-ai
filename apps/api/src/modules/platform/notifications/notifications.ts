import type { Kysely, Transaction } from "kysely";
import { withDbContext } from "../../../db/context.ts";
import type { DB } from "../../../db/types.ts";
import { NotFoundError, ValidationError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import type { TenantContext } from "../../authz/index.ts";

/**
 * In-app notifications (T031, research R2-18, data-model §2.11, FR-030, FR-072).
 * Text comes ONLY from a fixed template per `kind` — no parameters, so no child data can ever be interpolated.
 * The reference (`refType`, `refId`) lets the client open the object through that feature's own permission check.
 * INSERT and SELECT are separate RLS policies: a sender can notify an active member of the same organization but
 * cannot read the row back (no RETURNING).
 */
export const NOTIFICATION_TEMPLATES = {
  "guardian_link.status_changed": {
    title: "Liên kết tài khoản phụ huynh đã thay đổi",
    body: "Trạng thái liên kết tài khoản phụ huynh vừa được cập nhật. Mở ứng dụng để xem chi tiết.",
  },
  "import.finished": {
    title: "Lô nhập dữ liệu đã xử lý xong",
    body: "Lô nhập dữ liệu của bạn đã xử lý xong. Mở ứng dụng để xem kết quả.",
  },
  "transfer.pending": {
    title: "Có đề nghị chuyển chi nhánh chờ duyệt",
    body: "Một đề nghị chuyển chi nhánh đang chờ bạn xem xét.",
  },
  "transfer.parent_role_needed": {
    title: "Cần cấp vai trò Phụ huynh ở chi nhánh mới",
    body: "Một trẻ vừa chuyển chi nhánh có tài khoản phụ huynh liên kết chưa có vai trò ở chi nhánh mới. Mở ứng dụng để cấp vai trò.",
  },
  "transfer.decided": {
    title: "Đề nghị chuyển chi nhánh đã được xử lý",
    body: "Một đề nghị chuyển chi nhánh của bạn vừa được chấp nhận, từ chối hoặc hết hạn. Mở ứng dụng để xem.",
  },
  "dsr.due_soon": {
    title: "Yêu cầu dữ liệu sắp tới hạn",
    body: "Có yêu cầu dữ liệu sắp tới hạn xử lý. Mở sổ yêu cầu dữ liệu để xem.",
  },
  "dsr.overdue": {
    title: "Yêu cầu dữ liệu đã quá hạn",
    body: "Có yêu cầu dữ liệu đã quá hạn xử lý. Mở sổ yêu cầu dữ liệu để xem.",
  },
  "export.ready": {
    title: "Tệp xuất dữ liệu đã sẵn sàng",
    body: "Tệp xuất dữ liệu bạn yêu cầu đã sẵn sàng tải trong 24 giờ.",
  },
  "file.malware_detected": {
    title: "Tệp tải lên bị từ chối",
    body: "Một tệp bạn tải lên không an toàn và đã bị loại bỏ. Vui lòng kiểm tra lại tệp gốc.",
  },
  "file.scan_failed": {
    title: "Chưa xác nhận được tệp an toàn",
    body: "Một tệp bạn tải lên chưa được xác nhận an toàn nên chưa mở được. Vui lòng thử tải lại sau.",
  },
  "file.processing_stopped": {
    title: "Tệp tải lên chưa được xử lý",
    body: "Một tệp bạn tải lên đã dừng xử lý. Mở ứng dụng để xem chi tiết.",
  },
} as const satisfies Record<string, { title: string; body: string }>;

export type NotificationKind = keyof typeof NOTIFICATION_TEMPLATES;
const KIND_RE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){1,3}$/;
const REF_RE = /^[a-z][a-z0-9_]{1,40}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function notifyUser(
  trx: Transaction<DB>,
  ctx: Pick<TenantContext, "organizationId">,
  input: { userId: string; kind: NotificationKind; refType: string; refId: string },
): Promise<void> {
  if (!Object.hasOwn(NOTIFICATION_TEMPLATES, input.kind) || !KIND_RE.test(input.kind))
    throw new Error(`unknown notification kind ${String(input.kind)}`);
  if (!REF_RE.test(input.refType) || !UUID_RE.test(input.refId) || !UUID_RE.test(input.userId))
    throw new Error("invalid notification reference");
  // No RETURNING: the sender has no SELECT on another user's notifications.
  await trx
    .insertInto("in_app_notifications")
    .values({
      id: newId(),
      organization_id: ctx.organizationId,
      user_id: input.userId,
      kind: input.kind,
      ref_type: input.refType,
      ref_id: input.refId,
    })
    .execute();
}

type Deps = { db: Kysely<DB> };
const own = (ctx: TenantContext) => ({ organizationId: ctx.organizationId, userId: ctx.userId }) as const;

export async function listMyNotifications(
  deps: Deps,
  ctx: TenantContext,
  q: { cursor?: string; limit?: number; unreadOnly?: boolean } = {},
) {
  const limit = Math.min(Math.max(q.limit ?? 20, 1), 100);
  if (q.cursor && !UUID_RE.test(q.cursor))
    throw ValidationError([{ path: "cursor", message: "Không hợp lệ" }]);
  return withDbContext(deps.db, own(ctx), async (trx) => {
    let query = trx
      .selectFrom("in_app_notifications")
      .select(["id", "kind", "ref_type", "ref_id", "created_at", "read_at"])
      .where("user_id", "=", ctx.userId)
      .orderBy("id", "desc")
      .limit(limit + 1);
    if (q.cursor) query = query.where("id", "<", q.cursor);
    if (q.unreadOnly) query = query.where("read_at", "is", null);
    const rows = await query.execute();
    const unread = await trx
      .selectFrom("in_app_notifications")
      .select((eb) => eb.fn.countAll<string>().as("n"))
      .where("user_id", "=", ctx.userId)
      .where("read_at", "is", null)
      .executeTakeFirstOrThrow();
    const page = rows.slice(0, limit);
    return {
      items: page.map((r) => {
        const t = (NOTIFICATION_TEMPLATES as Record<string, { title: string; body: string }>)[r.kind] ?? {
          title: "Thông báo",
          body: "Bạn có một thông báo mới.",
        };
        return {
          id: r.id,
          kind: r.kind,
          title: t.title,
          body: t.body,
          refType: r.ref_type,
          refId: r.ref_id,
          createdAt: r.created_at,
          readAt: r.read_at,
        };
      }),
      nextCursor: rows.length > limit ? page[page.length - 1]!.id : null,
      unreadCount: Number(unread.n),
    };
  });
}

/** Idempotent; another user's (or organization's) notification is indistinguishable from a missing one. */
export async function markNotificationRead(
  deps: Deps & { clock: { now(): Date } },
  ctx: TenantContext,
  id: string,
) {
  await withDbContext(deps.db, own(ctx), async (trx) => {
    const n = await trx
      .selectFrom("in_app_notifications")
      .select(["id", "read_at"])
      .where("id", "=", id)
      .where("user_id", "=", ctx.userId)
      .executeTakeFirst();
    if (!n) throw NotFoundError();
    if (!n.read_at)
      await trx
        .updateTable("in_app_notifications")
        .set({ read_at: deps.clock.now() })
        .where("id", "=", id)
        .where("user_id", "=", ctx.userId)
        .execute();
  });
}
