import { isApiError } from "../api/errors";
import type { OfflineDraft, OfflineDrafts } from "./drafts";

/**
 * Sending an offline draft when the network is back (T201, FR-073). Pure logic (no React), used by the screens.
 *
 * - The draft is sent through the ORDINARY API endpoint: the server re-checks permission and consent on every request
 *   (no offline-only path, nothing trusted from the device).
 * - Conflict, never overwrite: when the draft edits a server record (`base`) and that record changed since the draft
 *   was saved — seen before sending (`current`) or answered by the server (409 `version_conflict` / `conflict`) — the
 *   draft is kept and the outcome is `conflict`; the screen shows both versions and the person chooses
 *   (`resolveConflict`).
 * - Refused because the person lost access or the processing basis is missing (403/404, `consent_required`,
 *   `role_required`): the draft is erased from the device (FR-073) and the outcome says why.
 * - No network: the draft stays (the 7-day limit still applies).
 */
export type SyncOutcome<T> =
  | { kind: "synced"; result: T }
  | { kind: "conflict"; server: { updatedAt: string } | null }
  | { kind: "denied"; code: string }
  | { kind: "offline" }
  | { kind: "failed"; code: string };

export interface SyncDeps<T> {
  store: OfflineDrafts;
  userId: string;
  draft: OfflineDraft;
  /** Current version of the server record the draft edits (`base.serverId`), null when it no longer exists. */
  current?: (serverId: string) => Promise<{ updatedAt: string } | null>;
  /** Sends the draft (ordinary endpoint). `serverId` is null when the base record no longer exists. */
  send: (draft: OfflineDraft, serverId: string | null) => Promise<T>;
}

// 401 (session expired) is NOT a loss of access: the draft stays until the person signs in again.
const DENIED = new Set(["consent_required", "not_found", "role_required"]);
const CONFLICT = new Set(["version_conflict", "conflict"]);

function isOffline(e: unknown): boolean {
  return (
    (isApiError(e) && e.code === "network_error") ||
    (typeof navigator !== "undefined" && navigator.onLine === false)
  );
}

async function sendAndClassify<T>(deps: SyncDeps<T>, serverId: string | null): Promise<SyncOutcome<T>> {
  const { store, userId, draft } = deps;
  try {
    const result = await deps.send(draft, serverId);
    await store.remove(userId, draft.id);
    return { kind: "synced", result };
  } catch (e) {
    if (isOffline(e)) return { kind: "offline" };
    if (isApiError(e)) {
      if (DENIED.has(e.code) || e.status === 403 || e.status === 404) {
        await store.remove(userId, draft.id);
        return { kind: "denied", code: e.code };
      }
      if (CONFLICT.has(e.code)) return { kind: "conflict", server: null };
      return { kind: "failed", code: e.code };
    }
    return { kind: "failed", code: "unknown" };
  }
}

export async function syncOfflineDraft<T>(deps: SyncDeps<T>): Promise<SyncOutcome<T>> {
  const { draft } = deps;
  let serverId: string | null = draft.base?.serverId ?? null;
  if (draft.base && deps.current) {
    let cur: { updatedAt: string } | null;
    try {
      cur = await deps.current(draft.base.serverId);
    } catch (e) {
      if (isOffline(e)) return { kind: "offline" };
      return { kind: "failed", code: isApiError(e) ? e.code : "unknown" };
    }
    if (cur && cur.updatedAt !== draft.base.updatedAt) return { kind: "conflict", server: cur };
    if (!cur) serverId = null; // the record is gone (expired / deleted): send as new, nothing to overwrite
  }
  return sendAndClassify(deps, serverId);
}

/**
 * The person's choice after a conflict: `server` keeps the server version (the device draft is erased); `device`
 * sends the device version on purpose (still re-checked by the server) and erases the draft once accepted.
 */
export async function resolveConflict<T>(
  deps: SyncDeps<T>,
  choice: "server" | "device",
): Promise<SyncOutcome<T> | { kind: "discarded" }> {
  if (choice === "server") {
    await deps.store.remove(deps.userId, deps.draft.id);
    return { kind: "discarded" };
  }
  return sendAndClassify(deps, deps.draft.base?.serverId ?? null);
}
