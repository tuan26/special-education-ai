import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/errors";
import { resolveConflict, syncOfflineDraft, type SyncDeps } from "@/lib/offline/draft-sync";
import {
  DRAFT_TTL_MS,
  OfflineDraftRejectedError,
  createOfflineDrafts,
  memoryDraftBackend,
  type DraftPayload,
  type OfflineDraft,
  type OfflineDrafts,
} from "@/lib/offline/drafts";

// T201 (FR-073): device drafts are bound to the account (another account signing in erases them), never hold file
// content, and syncing goes through the ordinary endpoint: the server re-checks permission + consent (refusal → the
// device copy is erased), a record changed since the draft is never overwritten (conflict → the person chooses), and
// without network nothing is lost. Synthetic data only (GIẢ LẬP).
const T0 = new Date("2026-12-09T02:00:00Z").getTime();
let now = T0;
let store: OfflineDrafts;
const A = "00000000-0000-4000-8000-0000000000a1";
const B = "00000000-0000-4000-8000-0000000000b2";
const CHILD = "00000000-0000-4000-8000-0000000000c1";
const SERVER_DRAFT = "00000000-0000-4000-8000-0000000000d1";
const V1 = "2026-12-09T01:00:00.000Z";
const V2 = "2026-12-09T01:30:00.000Z";

beforeEach(() => {
  now = T0;
  store = createOfflineDrafts({ backend: memoryDraftBackend(), now: () => now });
  vi.unstubAllGlobals();
});

const saveFor = (userId: string, base?: { serverId: string; updatedAt: string }) =>
  store.save(userId, {
    kind: "student.create",
    level: "S1",
    payload: { fullName: "Bé Đồng Bộ (GIẢ LẬP)" },
    ...(base ? { base } : {}),
  });

describe("bound to the account (FR-073, T201)", () => {
  it("another account signing in on the device erases the previous account's drafts (not only hides them)", async () => {
    await saveFor(A);
    await saveFor(A);
    const mine = await saveFor(B);
    expect(await store.claimDevice(B)).toBe(2);
    expect(await store.list(A)).toEqual([]);
    expect((await store.list(B)).map((d) => d.id)).toEqual([mine.id]);
    // The same account again: nothing erased.
    expect(await store.claimDevice(B)).toBe(0);
  });

  it("keeps the server version it was based on; expires after 7 days whatever happens", async () => {
    const d = await saveFor(A, { serverId: SERVER_DRAFT, updatedAt: V1 });
    expect(d.base).toEqual({ serverId: SERVER_DRAFT, updatedAt: V1 });
    now = T0 + DRAFT_TTL_MS;
    expect(await store.list(A)).toEqual([]);
  });

  it("never stores file content: data: / blob: URLs are refused like binary values", async () => {
    const bads: DraftPayload[] = [
      { photo: "data:image/jpeg;base64,/9j/4AAQ" },
      { list: ["blob:https://app.example/123"] },
      { nested: { doc: " DATA:application/pdf;base64,JVBER" } },
    ];
    for (const bad of bads)
      await expect(
        store.save(A, { kind: "profile.item", studentId: CHILD, level: "S2", payload: bad }),
      ).rejects.toBeInstanceOf(OfflineDraftRejectedError);
    // Ordinary text mentioning "data" is fine.
    await expect(
      store.save(A, {
        kind: "profile.item",
        studentId: CHILD,
        level: "S2",
        payload: { note: "dữ liệu: ổn" },
      }),
    ).resolves.toBeTruthy();
  });
});

describe("sync through the ordinary endpoint (server re-checks)", () => {
  const deps = (
    draft: OfflineDraft,
    over: Partial<SyncDeps<string>> = {},
  ): SyncDeps<string> & { send: ReturnType<typeof vi.fn> } => {
    const send = vi.fn(async () => "ok");
    return { store, userId: A, draft, send, ...over } as never;
  };

  it("synced → device copy removed; the base record id is sent so the server applies its own checks", async () => {
    const d = await saveFor(A, { serverId: SERVER_DRAFT, updatedAt: V1 });
    const x = deps(d, { current: async () => ({ updatedAt: V1 }) });
    expect(await syncOfflineDraft(x)).toEqual({ kind: "synced", result: "ok" });
    expect(x.send).toHaveBeenCalledWith(d, SERVER_DRAFT);
    expect(await store.list(A)).toEqual([]);
  });

  it("record changed since the draft was saved → conflict, nothing sent, draft kept", async () => {
    const d = await saveFor(A, { serverId: SERVER_DRAFT, updatedAt: V1 });
    const x = deps(d, { current: async () => ({ updatedAt: V2 }) });
    expect(await syncOfflineDraft(x)).toEqual({ kind: "conflict", server: { updatedAt: V2 } });
    expect(x.send).not.toHaveBeenCalled();
    expect((await store.list(A)).map((y) => y.id)).toEqual([d.id]);
  });

  it("server answers version_conflict (changed between check and send) → conflict, draft kept", async () => {
    const d = await saveFor(A, { serverId: SERVER_DRAFT, updatedAt: V1 });
    const x = deps(d, {
      current: async () => ({ updatedAt: V1 }),
      send: vi.fn(async () => {
        throw new ApiError({ status: 409, code: "version_conflict" });
      }),
    });
    expect((await syncOfflineDraft(x)).kind).toBe("conflict");
    expect(await store.list(A)).toHaveLength(1);
  });

  it("base record gone (expired / deleted) → sent as new; nothing to overwrite", async () => {
    const d = await saveFor(A, { serverId: SERVER_DRAFT, updatedAt: V1 });
    const x = deps(d, { current: async () => null });
    expect((await syncOfflineDraft(x)).kind).toBe("synced");
    expect(x.send).toHaveBeenCalledWith(d, null);
  });

  it("refused for lost access or missing consent → device copy erased, reason returned", async () => {
    for (const [status, code] of [
      [409, "consent_required"],
      [404, "not_found"],
      [403, "role_required"],
    ] as const) {
      const d = await saveFor(A);
      const x = deps(d, {
        send: vi.fn(async () => {
          throw new ApiError({ status, code });
        }),
      });
      expect(await syncOfflineDraft(x)).toEqual({ kind: "denied", code });
      expect(await store.get(A, d.id)).toBeNull();
    }
  });

  it("no network or session expired (401) → kept for later", async () => {
    const d = await saveFor(A);
    for (const err of [
      new ApiError({ status: 0, code: "network_error" }),
      new ApiError({ status: 401, code: "unauthenticated" }),
    ]) {
      const x = deps(d, {
        send: vi.fn(async () => {
          throw err;
        }),
      });
      expect(["offline", "failed"]).toContain((await syncOfflineDraft(x)).kind);
      expect(await store.get(A, d.id)).not.toBeNull();
    }
  });

  it("conflict resolution: 'server' drops the device copy without sending; 'device' sends on purpose", async () => {
    const d1 = await saveFor(A, { serverId: SERVER_DRAFT, updatedAt: V1 });
    const keepServer = deps(d1);
    expect(await resolveConflict(keepServer, "server")).toEqual({ kind: "discarded" });
    expect(keepServer.send).not.toHaveBeenCalled();
    expect(await store.get(A, d1.id)).toBeNull();

    const d2 = await saveFor(A, { serverId: SERVER_DRAFT, updatedAt: V1 });
    const keepDevice = deps(d2);
    expect(await resolveConflict(keepDevice, "device")).toEqual({ kind: "synced", result: "ok" });
    expect(keepDevice.send).toHaveBeenCalledWith(d2, SERVER_DRAFT);
    expect(await store.get(A, d2.id)).toBeNull();
  });
});
