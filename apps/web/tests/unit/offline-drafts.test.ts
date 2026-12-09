import { beforeEach, describe, expect, it } from "vitest";
import {
  DRAFT_TTL_MS,
  OfflineDraftRejectedError,
  createOfflineDrafts,
  memoryDraftBackend,
  type OfflineDrafts,
} from "@/lib/offline/drafts";

// T056 (US1-6, TC-18, FR-073): device drafts hold only S0–S2 data for the current task (no S3, no files), keyed by user;
// erased on logout, after 7 days without sync, and when GET /me/student-access no longer lists the child.
const T0 = new Date("2026-12-07T02:00:00Z").getTime();
let now = T0;
let drafts: OfflineDrafts;
const USER = "00000000-0000-4000-8000-0000000000a1";
const OTHER_USER = "00000000-0000-4000-8000-0000000000a2";
const CHILD = "00000000-0000-4000-8000-0000000000c1";
const CHILD_2 = "00000000-0000-4000-8000-0000000000c2";
const createPayload = { fullName: "Bé Thử GIẢ LẬP", dateOfBirth: "2021-04-02", branchId: "b1" };

beforeEach(() => {
  now = T0;
  drafts = createOfflineDrafts({ backend: memoryDraftBackend(), now: () => now });
});

describe("offline drafts: content (FR-073)", () => {
  it("keeps an S0–S2 draft for its user only", async () => {
    const d = await drafts.save(USER, { kind: "student.create", level: "S1", payload: createPayload });
    expect(d.savedAt).toBe(new Date(T0).toISOString());
    expect((await drafts.list(USER)).map((x) => x.id)).toEqual([d.id]);
    expect(await drafts.list(OTHER_USER)).toEqual([]);
    const again = await drafts.save(USER, {
      id: d.id,
      kind: "student.create",
      level: "S1",
      payload: { ...createPayload, fullName: "Đổi tên GIẢ LẬP" },
    });
    expect(again.id).toBe(d.id);
    expect((await drafts.list(USER))[0]!.payload.fullName).toBe("Đổi tên GIẢ LẬP");
  });

  it("refuses S3 / S3M / S2F levels and anything that is not a plain value (files, blobs, binary)", async () => {
    for (const level of ["S3", "S3M", "S2F", "P0", ""])
      await expect(
        drafts.save(USER, {
          kind: "profile.item",
          studentId: CHILD,
          level: level as never,
          payload: { text: "x" },
        }),
      ).rejects.toBeInstanceOf(OfflineDraftRejectedError);
    for (const bad of [
      { file: new Blob(["%PDF"]) },
      { nested: { bytes: new Uint8Array([1, 2]) } },
      { list: [new ArrayBuffer(4)] },
      { when: new Date() },
    ])
      await expect(
        drafts.save(USER, { kind: "profile.item", studentId: CHILD, level: "S2", payload: bad as never }),
      ).rejects.toBeInstanceOf(OfflineDraftRejectedError);
    await expect(
      drafts.save(USER, {
        kind: "profile.item",
        studentId: CHILD,
        level: "S2",
        payload: { text: "x".repeat(70_000) },
      }),
    ).rejects.toBeInstanceOf(OfflineDraftRejectedError);
    expect(await drafts.list(USER)).toEqual([]);
  });
});

describe("offline drafts: erasure (TC-18)", () => {
  it("expire 7 days after the last local save without sync", async () => {
    const d = await drafts.save(USER, { kind: "student.create", level: "S1", payload: createPayload });
    now = T0 + DRAFT_TTL_MS - 1;
    expect(await drafts.list(USER)).toHaveLength(1);
    now = T0 + DRAFT_TTL_MS;
    expect(await drafts.list(USER)).toEqual([]);
    expect(await drafts.get(USER, d.id)).toBeNull();
  });

  it("logout erases every draft on the device", async () => {
    await drafts.save(USER, { kind: "student.create", level: "S1", payload: createPayload });
    await drafts.save(OTHER_USER, { kind: "student.create", level: "S1", payload: createPayload });
    await drafts.clearAll();
    expect(await drafts.list(USER)).toEqual([]);
    expect(await drafts.list(OTHER_USER)).toEqual([]);
  });

  it("access loss: drafts of children no longer accessible (or revoked) are erased; create drafts stay", async () => {
    const keep = await drafts.save(USER, {
      kind: "profile.item",
      studentId: CHILD,
      level: "S2",
      payload: { text: "Thích xếp hình" },
    });
    await drafts.save(USER, {
      kind: "profile.item",
      studentId: CHILD_2,
      level: "S2",
      payload: { text: "Thích vẽ" },
    });
    const create = await drafts.save(USER, { kind: "student.create", level: "S1", payload: createPayload });
    const removed = await drafts.reconcileAccess(USER, { accessibleStudentIds: [CHILD], revokedSince: [] });
    expect(removed).toEqual([CHILD_2]);
    expect((await drafts.list(USER)).map((d) => d.id).sort()).toEqual([keep.id, create.id].sort());
    // A child listed as revoked is erased even if it is still in an (older) accessible list.
    expect(
      await drafts.reconcileAccess(USER, { accessibleStudentIds: [CHILD], revokedSince: [CHILD] }),
    ).toEqual([CHILD]);
    expect((await drafts.list(USER)).map((d) => d.id)).toEqual([create.id]);
  });

  it("a synced draft is removed from the device", async () => {
    const d = await drafts.save(USER, { kind: "student.create", level: "S1", payload: createPayload });
    await drafts.remove(USER, d.id);
    expect(await drafts.list(USER)).toEqual([]);
  });
});

describe("access reconciliation (GET /me/student-access)", () => {
  it("asks only when drafts concern children, from the oldest draft, and erases what is no longer reachable", async () => {
    const { reconcileDrafts } = await import("@/lib/offline/sync");
    const calls: string[] = [];
    const fetchAccess = async (since: string) => {
      calls.push(since);
      return { accessibleStudentIds: [CHILD], revokedSince: [] };
    };
    await drafts.save(USER, { kind: "student.create", level: "S1", payload: createPayload });
    expect(await reconcileDrafts(drafts, USER, fetchAccess)).toEqual([]);
    expect(calls).toEqual([]);
    await drafts.save(USER, {
      kind: "profile.item",
      studentId: CHILD_2,
      level: "S2",
      payload: { text: "a" },
    });
    now += 60_000;
    await drafts.save(USER, { kind: "profile.item", studentId: CHILD, level: "S2", payload: { text: "b" } });
    expect(await reconcileDrafts(drafts, USER, fetchAccess)).toEqual([CHILD_2]);
    expect(calls).toEqual([new Date(T0).toISOString()]);
  });

  it("offline / API error → nothing erased (the 7-day limit still applies)", async () => {
    const { reconcileDrafts } = await import("@/lib/offline/sync");
    await drafts.save(USER, { kind: "profile.item", studentId: CHILD, level: "S2", payload: { text: "b" } });
    expect(
      await reconcileDrafts(drafts, USER, async () => {
        throw new TypeError("Failed to fetch");
      }),
    ).toEqual([]);
    expect(await drafts.list(USER)).toHaveLength(1);
  });
});
