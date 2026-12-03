import type { Kysely, Transaction } from "kysely";
import { withDbContext } from "../../../db/context.ts";
import type { DB } from "../../../db/types.ts";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { newId } from "../../../shared/ids.ts";
import { enqueuePlatformJob } from "../../platform/index.ts";

/**
 * Security notifications (FR-016a, FR-016b): in-app row + email job (when the account has an email).
 * Event types are a fixed catalog; content is built from templates, never from secrets.
 */
export const SECURITY_EVENTS = [
  "password_changed",
  "password_reset",
  "mfa_enabled",
  "mfa_disabled",
  "mfa_reset",
  "mfa_factor_added",
  "mfa_factor_removed",
  "mfa_recovery_regenerated",
  "mfa_recovery_code_used",
  "account_recovery_regenerated",
  "account_recovery_code_used",
  "email_added",
  "email_changed",
  "new_device_login",
  "account_locked",
  "recovery_requested",
  "session_revoked_by_other",
  "token_reuse",
  "role_changed",
] as const;
export type SecurityEvent = (typeof SECURITY_EVENTS)[number];

export async function insertNotification(
  trx: Transaction<DB> | Kysely<DB>,
  userId: string,
  event: SecurityEvent,
  now: Date,
): Promise<string> {
  const id = newId();
  await trx
    .insertInto("security_notifications")
    .values({ id, user_id: userId, event_type: event, created_at: now, read_at: null, email_sent_at: null })
    .execute();
  return id;
}

/** Inserts the notification (own user context) and queues its email. */
export async function notifySecurityEvent(
  deps: Pick<ServiceDeps, "db" | "jobs" | "clock">,
  userId: string,
  event: SecurityEvent,
  opts: { alsoTo?: string } = {},
): Promise<void> {
  const now = deps.clock.now();
  const id = await withDbContext(deps.db, { organizationId: null, userId }, (trx) =>
    insertNotification(trx, userId, event, now),
  );
  await queueNotificationEmail(deps, userId, id, opts.alsoTo);
}

export async function queueNotificationEmail(
  deps: Pick<ServiceDeps, "jobs">,
  userId: string,
  notificationId: string,
  alsoTo?: string,
): Promise<void> {
  await enqueuePlatformJob(
    deps.jobs.queue,
    deps.jobs.ring,
    "identity",
    "security_notice.email",
    { userId, notificationId, ...(alsoTo ? { alsoTo } : {}) },
    { idempotencyKey: `sn:${notificationId}` },
  );
}
