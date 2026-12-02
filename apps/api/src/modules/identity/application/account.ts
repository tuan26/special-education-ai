import { withDbContext } from "../../../db/context.ts";
import { NotFoundError } from "../../../shared/errors.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { recordAuditDetached } from "../../audit/index.ts";
import type { AuthState } from "./guard.ts";

/** Own sessions, security notifications and profile (T069, T076, FR-016, FR-016b). */
type Deps = Pick<ServiceDeps, "db" | "clock">;
type Meta = { ip: string; requestId: string };

function deviceSummary(ua: string | null): string {
  if (!ua) return "Thiết bị không xác định";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
      ? "Chrome"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Trình duyệt";
  const os = /Android/.test(ua)
    ? "Android"
    : /iPhone|iPad/.test(ua)
      ? "iPhone/iPad"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return os ? `${browser} trên ${os}` : browser;
}

export async function listSessions(deps: Deps, auth: AuthState) {
  const now = deps.clock.now();
  return withDbContext(deps.db, { organizationId: null, userId: auth.user.id }, async (trx) => {
    const rows = await trx
      .selectFrom("sessions")
      .select([
        "id",
        "user_agent_summary",
        "last_seen_at",
        "created_at",
        "idle_timeout_seconds",
        "absolute_expires_at",
        "remember_device",
      ])
      .where("user_id", "=", auth.user.id)
      .where("revoked_at", "is", null)
      .where("absolute_expires_at", ">", now)
      .orderBy("last_seen_at", "desc")
      .execute();
    return rows
      .filter((r) => now.getTime() - r.last_seen_at.getTime() <= r.idle_timeout_seconds * 1000)
      .map((r) => ({
        id: r.id,
        deviceSummary: deviceSummary(r.user_agent_summary),
        lastSeenAt: r.last_seen_at,
        createdAt: r.created_at,
        rememberDevice: r.remember_device,
        current: r.id === auth.session.id,
      }));
  });
}

export async function revokeOwnSessions(
  deps: Deps,
  auth: AuthState,
  target: { id: string } | { others: true },
  meta: Meta,
) {
  const now = deps.clock.now();
  const count = await withDbContext(deps.db, { organizationId: null, userId: auth.user.id }, async (trx) => {
    let q = trx
      .updateTable("sessions")
      .set({ revoked_at: now, revoked_reason: "user_revoked" })
      .where("user_id", "=", auth.user.id)
      .where("revoked_at", "is", null);
    q = "id" in target ? q.where("id", "=", target.id) : q.where("id", "!=", auth.session.id);
    return Number((await q.executeTakeFirst()).numUpdatedRows);
  });
  if ("id" in target && count === 0) throw NotFoundError();
  await recordAuditDetached(deps.db, {
    organizationId: null,
    actorType: "user",
    actorUserId: auth.user.id,
    action: "id" in target ? "session.revoked" : "session.revoked_all_others",
    outcome: "success",
    targetType: "session",
    targetId: "id" in target ? target.id : null,
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
}

export async function listNotifications(
  deps: Deps,
  auth: AuthState,
  cursor: string | undefined,
  limit: number,
) {
  return withDbContext(deps.db, { organizationId: null, userId: auth.user.id }, async (trx) => {
    let q = trx
      .selectFrom("security_notifications")
      .select(["id", "event_type", "created_at", "read_at"])
      .where("user_id", "=", auth.user.id)
      .orderBy("id", "desc")
      .limit(limit + 1);
    if (cursor) q = q.where("id", "<", cursor);
    const rows = await q.execute();
    const items = rows
      .slice(0, limit)
      .map((r) => ({ id: r.id, eventType: r.event_type, createdAt: r.created_at, readAt: r.read_at }));
    return { items, nextCursor: rows.length > limit ? items[items.length - 1]!.id : null };
  });
}

export async function markNotificationRead(deps: Deps, auth: AuthState, id: string) {
  const n = await withDbContext(deps.db, { organizationId: null, userId: auth.user.id }, async (trx) =>
    Number(
      (
        await trx
          .updateTable("security_notifications")
          .set({ read_at: deps.clock.now() })
          .where("id", "=", id)
          .where("read_at", "is", null)
          .executeTakeFirst()
      ).numUpdatedRows,
    ),
  );
  return n;
}

export async function updateProfile(deps: Deps, auth: AuthState, input: { displayName: string }, meta: Meta) {
  await withDbContext(deps.db, { organizationId: null, userId: auth.user.id }, (trx) =>
    trx
      .updateTable("users")
      .set({ display_name: input.displayName.trim() })
      .where("id", "=", auth.user.id)
      .execute(),
  );
  await recordAuditDetached(deps.db, {
    organizationId: null,
    actorType: "user",
    actorUserId: auth.user.id,
    action: "user.profile_updated",
    outcome: "success",
    ipAddress: meta.ip,
    requestId: meta.requestId,
  });
}
