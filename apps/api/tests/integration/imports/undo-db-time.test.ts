import { ImportBatch, ImportResult } from "@sea/contracts";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../../src/db/context.ts";
import type { TenantContext } from "../../../src/modules/authz/index.ts";
import { undoBatch } from "../../../src/modules/imports/application/batch-service.ts";
import { fixedClock } from "../../../src/shared/clock.ts";
import { buildSpreadsheet } from "../../fixtures/imports/build.ts";
import { dbAs } from "../../support/db.ts";
import { TEST_JOB_RING } from "../../support/http.ts";
import { assign } from "../../support/students-fixtures.ts";
import { uploadAndValidate, us7World, type Us7World } from "../../support/us7.ts";

// T199 (FR-063b, FR-086a): the 48-hour undo window is decided by the DATABASE clock in the service, the job and the
// database functions — never by the API clock alone. The test app clock is fixed at 2026-12-02 while the database runs
// on real time, so every assertion below also proves the app–database clock skew is irrelevant.
// Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us7World;
type B = Awaited<ReturnType<Us7World["as"]>>;

beforeAll(async () => {
  w = await us7World(admin, appDb, "HoanTacDB");
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

let seed = 400;
async function importedBatch(b: B): Promise<string> {
  const { batchId } = await uploadAndValidate(w, b, await buildSpreadsheet("A", seed++));
  const v = ImportBatch.parse((await b.get(`/api/v1/imports/${batchId}`)).json()).version;
  expect((await b.post(`/api/v1/imports/${batchId}/confirm`, { version: v })).statusCode).toBe(202);
  await w.drain();
  return batchId;
}
/** Moves the import back in DATABASE time (the 0020 trigger recomputes undo_deadline = completed_at + 48 h). */
const completedAgo = (batchId: string, interval: string) =>
  sql`update import_batches set completed_at = now() - ${interval}::interval where id = ${batchId}::uuid`.execute(
    admin,
  );
const children = async (batchId: string) =>
  (await admin.selectFrom("students").select("id").where("import_batch_id", "=", batchId).execute()).map(
    (s) => s.id,
  );
const batchRow = (batchId: string) =>
  admin
    .selectFrom("import_batches")
    .select(["status", "undone_at", "undo_requested_at", "completed_at", "undo_deadline"])
    .where("id", "=", batchId)
    .executeTakeFirstOrThrow();
const view = async (b: B, id: string) => ImportBatch.parse((await b.get(`/api/v1/imports/${id}`)).json());
const undoAudit = (batchId: string) =>
  admin
    .selectFrom("audit_events")
    .select(["outcome", "reason", "after"])
    .where("action", "=", "import.undone")
    .where("target_id", "=", batchId)
    .orderBy("seq")
    .execute();

function ownerCtx(): TenantContext {
  return {
    userId: w.org.ownerUserId,
    organizationId: w.org.orgId,
    activeRole: "owner",
    scopes: [{ kind: "org" }],
    requestId: "test-direct",
    mfaVerified: true,
    lastAuthAt: new Date(),
    recoveryReady: true,
  };
}
const serviceDeps = (now: Date) => ({
  db: appDb,
  clock: fixedClock(now),
  jobs: { queue: w.env.queue, ring: TEST_JOB_RING },
  files: { storage: w.env.storage, signingKey: "test-file-signing-key-0123456789abcdef" },
});
const meta = { ip: "127.0.0.1", requestId: "test-direct" };

describe("import undo window = database time (FR-063b)", () => {
  it("completed_at and the deadline come from the database clock, not the (skewed) app clock", async () => {
    const owner = await w.as("owner");
    const id = await importedBatch(owner);
    const b = await batchRow(id);
    const { rows } = await sql<{ now: Date }>`select now() as now`.execute(admin);
    // The app clock is days behind the database; completed_at follows the database.
    expect(Math.abs(new Date(b.completed_at!).getTime() - rows[0]!.now.getTime())).toBeLessThan(5 * 60_000);
    expect(w.env.clock.now().getTime()).toBeLessThan(rows[0]!.now.getTime() - 3_600_000);
    expect(new Date(b.undo_deadline!).getTime() - new Date(b.completed_at!).getTime()).toBe(48 * 3600_000);
    expect((await view(owner, id)).canUndo).toBe(true);
  });

  it("direct service call: the app clock cannot extend or shorten the window", async () => {
    const owner = await w.as("owner");
    const late = await importedBatch(owner);
    await completedAgo(late, "48 hours 1 minute");
    // App clock says "just imported" (well inside 48 h) — the database says expired.
    await expect(undoBatch(serviceDeps(new Date(0)), ownerCtx(), late, meta)).rejects.toMatchObject({
      status: 409,
      code: "undo_expired",
    });
    expect((await view(owner, late)).canUndo).toBe(false);

    const fresh = await importedBatch(owner);
    // App clock says "a year later" — the database says still inside the window.
    const r = await undoBatch(serviceDeps(new Date("2030-01-01T00:00:00Z")), ownerCtx(), fresh, meta);
    expect(r.status).toBe("accepted");
    expect((await batchRow(fresh)).undo_requested_at).not.toBeNull();
    await w.drain();
    expect((await batchRow(fresh)).status).toBe("undone");
  });

  it("database function: refuses after the deadline and for a role that may not undo, even without the API", async () => {
    const owner = await w.as("owner");
    const id = await importedBatch(owner);
    const call = (userId: string, role: string) =>
      withDbContext(appDb, { organizationId: w.org.orgId, userId, activeRole: role as never }, (trx) =>
        sql`select imports_undo_request(${id}::uuid)`.execute(trx),
      ).then(
        () => "ok",
        (e: { code?: string }) => e.code,
      );
    // A teacher (no undo right) and a manager who did not import it are refused in the database.
    expect(await call(w.org.teacherAUserId, "teacher")).toBe("42501");
    expect(await call(w.org.managerAUserId, "branch_manager")).toBe("42501");
    // Boundary: 1 second before the deadline → allowed; after it → P0044.
    await completedAgo(id, "48 hours 0 minutes 1 second");
    expect(await call(w.org.ownerUserId, "owner")).toBe("P0044");
    await completedAgo(id, "47 hours 59 minutes 30 seconds");
    expect(await call(w.org.ownerUserId, "owner")).toBe("ok");
    expect(await call(w.org.ownerUserId, "owner")).toBe("P0043"); // one request per batch
  });

  it("two concurrent requests: exactly one succeeds, one undo job runs", async () => {
    const owner = await w.as("owner");
    const owner2 = await w.as("owner");
    const id = await importedBatch(owner);
    const sentBefore = w.env.queue.sent.length;
    const [a, b] = await Promise.all([
      owner.post(`/api/v1/imports/${id}/undo`, {}),
      owner2.post(`/api/v1/imports/${id}/undo`, {}),
    ]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([202, 409]);
    expect([a, b].find((r) => r.statusCode === 409)!.json().code).toBe("conflict");
    expect(w.env.queue.sent.slice(sentBefore).filter((j) => j.name === "imports.undo")).toHaveLength(1);
    const audits = await undoAudit(id);
    expect(audits.filter((x) => (x.after as { status?: string }).status === "requested")).toHaveLength(1);
    await w.drain();
    expect((await batchRow(id)).status).toBe("undone");
    expect(await children(id)).toEqual([]);
  });

  it("background job that runs after the deadline (queue backlog) does nothing and audits undo_expired", async () => {
    const owner = await w.as("owner");
    const id = await importedBatch(owner);
    const before = await children(id);
    expect(before.length).toBeGreaterThan(0);
    expect((await owner.post(`/api/v1/imports/${id}/undo`, {})).statusCode).toBe(202);
    // The worker picks the job up only after the window closed (database time).
    await completedAgo(id, "49 hours");
    await w.drain();
    const b = await batchRow(id);
    expect(b.status).toBe("partially_completed");
    expect(b.undone_at).toBeNull();
    expect(b.undo_requested_at).toBeNull();
    expect((await children(id)).sort()).toEqual([...before].sort());
    expect((await undoAudit(id)).at(-1)).toMatchObject({ outcome: "failure", reason: "undo_expired" });
    // The database refuses the definer and the status change too, whoever calls them.
    const definer = await withDbContext(
      dbAs("app_job"),
      { organizationId: w.org.orgId, userId: w.org.ownerUserId, activeRole: "owner" },
      (trx) =>
        sql<{
          ok: boolean;
        }>`select imports_undo_created_student(${before[0]!}::uuid, ${id}::uuid) as ok`.execute(trx),
    );
    expect(definer.rows[0]!.ok).toBe(false);
    await expect(
      admin.updateTable("import_batches").set({ status: "undone" }).where("id", "=", id).execute(),
    ).rejects.toThrow(/undo_expired/);
  });

  it("deadline passes while the job runs (slow job): the whole run is rolled back, nothing undone", async () => {
    const owner = await w.as("owner");
    const id = await importedBatch(owner);
    const kids = await children(id);
    expect((await owner.post(`/api/v1/imports/${id}/undo`, {})).statusCode).toBe(202);
    // Deadline in ~2 s (database time); a concurrent transaction holds one child for 4 s so the job is slow.
    await completedAgo(id, "47 hours 59 minutes 58 seconds");
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let locked!: () => void;
    const isLocked = new Promise<void>((r) => (locked = r));
    const holder = admin.transaction().execute(async (trx) => {
      await sql`select 1 from students where id = ${kids[kids.length - 1]!}::uuid for update`.execute(trx);
      locked();
      await held;
    });
    await isLocked;
    const timer = setTimeout(release, 4_000);
    try {
      await w.drain();
    } finally {
      clearTimeout(timer);
      release();
      await holder;
    }
    const b = await batchRow(id);
    expect(b.status).toBe("partially_completed");
    expect(b.undone_at).toBeNull();
    expect((await children(id)).sort()).toEqual([...kids].sort());
    const rows = await admin
      .selectFrom("import_rows")
      .select(["result_refs", "issues"])
      .where("batch_id", "=", id)
      .where("result", "=", "created")
      .execute();
    expect(rows.some((r) => JSON.stringify(r.result_refs).includes('"undone"'))).toBe(false);
    expect((await undoAudit(id)).at(-1)).toMatchObject({ outcome: "failure", reason: "undo_expired" });
  }, 30_000);

  it("children edited after the import or used by another feature are kept and listed; the rest is undone", async () => {
    const owner = await w.as("owner");
    const id = await importedBatch(owner);
    const kids = await children(id);
    expect(kids.length).toBeGreaterThanOrEqual(3);
    const [edited, assigned] = kids;
    await admin
      .updateTable("students")
      .set({ preferred_name: "Bin", version: sql`version + 1` })
      .where("id", "=", edited!)
      .execute();
    await assign(admin, w.org, assigned!, w.staff.teacherAMembershipId, "teacher");
    expect((await owner.post(`/api/v1/imports/${id}/undo`, {})).statusCode).toBe(202);
    await w.drain();
    expect((await batchRow(id)).status).toBe("undone");
    const left = await children(id);
    expect(left).toContain(edited);
    expect(left).toContain(assigned);
    const result = ImportResult.parse((await owner.get(`/api/v1/imports/${id}/result`)).json());
    const reasons = Object.fromEntries(result.manualUndo.map((m) => [m.studentId, m.reasons]));
    expect(reasons[edited!]).toContain("edited");
    expect(reasons[assigned!]).toContain("assignment");
    // Kept children are never deleted and their later work stays.
    expect(
      await admin
        .selectFrom("student_assignments")
        .select("id")
        .where("student_id", "=", assigned!)
        .execute(),
    ).toHaveLength(1);
    expect(left.length).toBeLessThan(kids.length);
  });
});
