/**
 * Offline drafts on the device (T056, US1-6, FR-073, research R2-16, TC-18).
 *
 * - Only S0–S2 data needed for the task in progress: the level is declared by the caller and anything else (S2F,
 *   S3M, S3, P0) is refused; payloads are plain JSON values (strings, numbers, booleans, arrays, objects) — files,
 *   blobs, binary buffers or other objects are refused, so no attachment can ever be kept on the device.
 * - Bound to the account (T201): stored under `userId:id`, only listed for the user who saved it, and ERASED (not just
 *   hidden) when another account signs in on the device (`claimDevice`, run by the signed-in shell).
 * - Erased: on logout (`clearAll`, the whole device store), 7 days after the last local save without sync (checked on
 *   every read), when `GET /me/student-access` no longer lists the child or lists it as revoked (`reconcileAccess`),
 *   and once synced (`remove`).
 * - No token or session data is ever stored here (001: tokens never in IndexedDB); no file content either — `data:` /
 *   `blob:` URLs are refused like binary values.
 * - A draft that edits an existing server record keeps the version it was based on (`base`); syncing never overwrites
 *   a record changed since (lib/offline/sync.ts: conflict → the person chooses).
 */
export const DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_DRAFT_BYTES = 64 * 1024;
export const OFFLINE_DRAFT_LEVELS = ["S0", "S1", "S2"] as const;
export type OfflineDraftLevel = (typeof OFFLINE_DRAFT_LEVELS)[number];

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };
export type DraftPayload = Record<string, Json>;

export interface OfflineDraft {
  id: string;
  /** Task the draft belongs to, e.g. `student.create`, `profile.item`. */
  kind: string;
  /** Child the draft is about (absent for a profile not created yet). */
  studentId?: string;
  level: OfflineDraftLevel;
  payload: DraftPayload;
  savedAt: string;
  /** Server record this draft edits and the version (updatedAt) it was based on. */
  base?: DraftBase;
}

export interface DraftBase {
  serverId: string;
  updatedAt: string;
}

interface DraftRecord extends OfflineDraft {
  key: string;
  userId: string;
}

/** Storage behind the drafts (IndexedDB in the browser, memory in tests). */
export interface DraftBackend {
  all(): Promise<DraftRecord[]>;
  put(r: DraftRecord): Promise<void>;
  delete(key: string): Promise<void>;
  clear(): Promise<void>;
}

export class OfflineDraftRejectedError extends Error {
  constructor(readonly reason: "level" | "content" | "size") {
    super(`offline draft rejected: ${reason}`);
  }
}

function isPlainJson(v: unknown, depth = 0): boolean {
  if (depth > 8) return false;
  if (typeof v === "string") return !/^\s*(data|blob):/i.test(v); // embedded file content
  if (v === null || typeof v === "boolean") return true;
  if (typeof v === "number") return Number.isFinite(v);
  if (Array.isArray(v)) return v.every((x) => isPlainJson(x, depth + 1));
  if (typeof v === "object") {
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) return false; // Blob, File, Date, ArrayBuffer, typed arrays…
    return Object.values(v as Record<string, unknown>).every((x) => isPlainJson(x, depth + 1));
  }
  return false;
}

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

export interface OfflineDrafts {
  save(
    userId: string,
    input: {
      id?: string;
      kind: string;
      studentId?: string;
      level: OfflineDraftLevel;
      payload: DraftPayload;
      base?: DraftBase;
    },
  ): Promise<OfflineDraft>;
  list(userId: string): Promise<OfflineDraft[]>;
  get(userId: string, id: string): Promise<OfflineDraft | null>;
  remove(userId: string, id: string): Promise<void>;
  /** Logout: everything on the device, every user. */
  clearAll(): Promise<void>;
  /** Account switch: erases the drafts of every OTHER account on the device; returns how many were erased. */
  claimDevice(userId: string): Promise<number>;
  /** Erases drafts of children the user can no longer reach; returns the affected child IDs. */
  reconcileAccess(
    userId: string,
    access: { accessibleStudentIds: readonly string[]; revokedSince: readonly string[] },
  ): Promise<string[]>;
}

export function createOfflineDrafts(deps: { backend: DraftBackend; now?: () => number }): OfflineDrafts {
  const now = deps.now ?? (() => Date.now());
  const { backend } = deps;
  const strip = ({ key: _k, userId: _u, ...d }: DraftRecord): OfflineDraft => d;
  /** Live drafts of the user; expired ones (any user) are deleted on the way. */
  async function live(userId: string): Promise<DraftRecord[]> {
    const out: DraftRecord[] = [];
    for (const r of await backend.all()) {
      if (now() - new Date(r.savedAt).getTime() >= DRAFT_TTL_MS) await backend.delete(r.key);
      else if (r.userId === userId) out.push(r);
    }
    return out;
  }
  return {
    async save(userId, input) {
      if (!(OFFLINE_DRAFT_LEVELS as readonly string[]).includes(input.level))
        throw new OfflineDraftRejectedError("level");
      if (!isPlainJson(input.payload) || Array.isArray(input.payload))
        throw new OfflineDraftRejectedError("content");
      if (new TextEncoder().encode(JSON.stringify(input.payload)).length > MAX_DRAFT_BYTES)
        throw new OfflineDraftRejectedError("size");
      const id = input.id ?? newId();
      const rec: DraftRecord = {
        key: `${userId}:${id}`,
        userId,
        id,
        kind: input.kind,
        ...(input.studentId ? { studentId: input.studentId } : {}),
        level: input.level,
        payload: structuredClone(input.payload),
        savedAt: new Date(now()).toISOString(),
        ...(input.base ? { base: { serverId: input.base.serverId, updatedAt: input.base.updatedAt } } : {}),
      };
      await backend.put(rec);
      return strip(rec);
    },
    async list(userId) {
      return (await live(userId)).map(strip).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    },
    async get(userId, id) {
      const r = (await live(userId)).find((x) => x.id === id);
      return r ? strip(r) : null;
    },
    async remove(userId, id) {
      await backend.delete(`${userId}:${id}`);
    },
    async clearAll() {
      await backend.clear();
    },
    async claimDevice(userId) {
      let n = 0;
      for (const r of await backend.all())
        if (r.userId !== userId) {
          await backend.delete(r.key);
          n++;
        }
      return n;
    },
    async reconcileAccess(userId, access) {
      const ok = new Set(access.accessibleStudentIds);
      const revoked = new Set(access.revokedSince);
      const lost = new Set<string>();
      for (const r of await live(userId)) {
        if (!r.studentId) continue;
        if (!ok.has(r.studentId) || revoked.has(r.studentId)) {
          await backend.delete(r.key);
          lost.add(r.studentId);
        }
      }
      return [...lost];
    },
  };
}

export function memoryDraftBackend(): DraftBackend {
  const m = new Map<string, DraftRecord>();
  return {
    all: async () => [...m.values()].map((r) => structuredClone(r)),
    put: async (r) => void m.set(r.key, structuredClone(r)),
    delete: async (key) => void m.delete(key),
    clear: async () => m.clear(),
  };
}

const DB_NAME = "sea-offline-drafts";
const STORE = "drafts";

/** Browser backend: one IndexedDB database, one object store keyed by `userId:id`. */
export function indexedDbDraftBackend(factory: IDBFactory = indexedDB): DraftBackend {
  let opening: Promise<IDBDatabase> | null = null;
  const open = () =>
    (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = factory.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "key" });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }));
  const run = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  };
  return {
    all: () => run("readonly", (s) => s.getAll() as IDBRequest<DraftRecord[]>),
    put: async (r) => void (await run("readwrite", (s) => s.put(r))),
    delete: async (key) => void (await run("readwrite", (s) => s.delete(key))),
    clear: async () => void (await run("readwrite", (s) => s.clear())),
  };
}

let shared: OfflineDrafts | null = null;
/** The device store (null where IndexedDB is unavailable: server rendering, private modes that block it). */
export function deviceDrafts(): OfflineDrafts | null {
  if (typeof indexedDB === "undefined") return null;
  return (shared ??= createOfflineDrafts({ backend: indexedDbDraftBackend() }));
}

/** Logout hook: erases every draft on the device; never blocks the logout. */
export async function clearDeviceDrafts(): Promise<void> {
  await deviceDrafts()
    ?.clearAll()
    .catch(() => undefined);
}
