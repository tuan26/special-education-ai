import { ImportBatch, ImportResult } from "@sea/contracts";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signIn } from "../../support/auth.ts";
import { dbAs } from "../../support/db.ts";
import { Browser } from "../../support/http.ts";
import { allRows, upload, uploadAndValidate, us7World, type Us7World } from "../../support/us7.ts";
import { buildSpreadsheet, eicar } from "../../fixtures/imports/build.ts";

// T125 (TC-10, TC-24, FR-060, FR-063, FR-063a): retry after an interruption, the same file again (file_sha256),
// branch lock, cancel in every state, cell edit → re-check, undo within / after 48 h, manual-undo list.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us7World;

type Owner = Awaited<ReturnType<Us7World["as"]>>;
type Sent = { name: string; data: unknown };

beforeAll(async () => {
  w = await us7World(admin, appDb, "NhapLai");
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const queue = () => w.env.queue as unknown as { sent: Sent[]; send: (...a: unknown[]) => Promise<unknown> };

/** Holds every job enqueued while `fn` runs (as if the worker had stopped) and returns them. */
async function holdingJobs(fn: () => Promise<void>): Promise<Sent[]> {
  const q = queue();
  const held: Sent[] = [];
  const orig = q.send;
  q.send = async (name: unknown, data: unknown) => {
    held.push({ name: name as string, data });
    return "held";
  };
  try {
    await fn();
  } finally {
    q.send = orig;
  }
  return held;
}

async function batch(b: Owner, id: string) {
  return ImportBatch.parse((await b.get(`/api/v1/imports/${id}`)).json());
}

async function confirm(b: Owner, id: string) {
  const v = (await batch(b, id)).version;
  return b.post(`/api/v1/imports/${id}/confirm`, { version: v });
}

const createdCount = async (batchId: string) =>
  (await admin.selectFrom("students").select("id").where("import_batch_id", "=", batchId).execute()).length;

describe("retry after an interruption (FR-060)", () => {
  it("re-delivered apply chunks and lost row markers never create a child twice", async () => {
    const owner = await w.as("owner");
    const { batchId } = await uploadAndValidate(w, owner, await buildSpreadsheet("A", 301));
    const importable = (await allRows(owner, batchId)).filter(
      (r) => r.status === "valid" || r.status === "warning",
    ).length;
    expect(importable).toBeGreaterThan(100);
    expect((await confirm(owner, batchId)).statusCode).toBe(202);
    const chunk0 = structuredClone(queue().sent.find((j) => j.name === "imports.apply")!);
    // The worker processes chunk 0 and "crashes" before chunk 1 is picked up.
    const held = await holdingJobs(() => w.drain());
    expect(held.map((j) => j.name)).toEqual(["imports.apply"]);
    const afterCrash = await createdCount(batchId);
    expect(afterCrash).toBeGreaterThan(80); // chunk 0 = the first 100 importable rows (in-file duplicates skipped)
    expect(afterCrash).toBeLessThan(importable);
    // Worst case: the per-row "applied" markers of 5 rows are lost although their children exist.
    const lost = await admin
      .selectFrom("import_rows")
      .select("id")
      .where("batch_id", "=", batchId)
      .where("result", "=", "created")
      .orderBy("row_number")
      .limit(5)
      .execute();
    await admin
      .updateTable("import_rows")
      .set({ applied_at: null, result: null })
      .where(
        "id",
        "in",
        lost.map((l) => l.id),
      )
      .execute();
    // The queue re-delivers chunk 0 (at-least-once) and then the held chunk 1.
    queue().sent.push(chunk0, ...held);
    await w.drain();
    const done = await batch(owner, batchId);
    expect(done.status).toBe("partially_completed");
    expect(done.counts.created).toBe(importable);
    expect(done.counts.failed).toBe(0);
    expect(await createdCount(batchId)).toBe(importable);
    const byRow = await admin
      .selectFrom("students")
      .select((eb) => ["import_row_id", eb.fn.countAll<string>().as("n")])
      .where("import_batch_id", "=", batchId)
      .groupBy("import_row_id")
      .having((eb) => eb.fn.countAll(), ">", 1)
      .execute();
    expect(byRow).toHaveLength(0);
    // A late duplicate delivery after completion is a no-op.
    queue().sent.push(structuredClone(chunk0));
    await w.drain();
    expect(await createdCount(batchId)).toBe(importable);
  });

  it("the same file again is recognised by its SHA-256 and every child is a possible duplicate", async () => {
    const owner = await w.as("owner");
    const file = await buildSpreadsheet("A", 302);
    const { batchId: first } = await uploadAndValidate(w, owner, file);
    expect((await batch(owner, first)).previousImport).toBeNull();
    expect((await confirm(owner, first)).statusCode).toBe(202);
    await w.drain();
    const created = await createdCount(first);
    const { batchId: again } = await uploadAndValidate(w, owner, file);
    const b = await batch(owner, again);
    expect(b.previousImport?.batchId).toBe(first);
    expect(b.counts.duplicate).toBeGreaterThanOrEqual(created);
    expect((await confirm(owner, again)).statusCode).toBe(202);
    await w.drain();
    expect((await batch(owner, again)).counts.created).toBe(0);
  });
});

describe("branch lock (FR-063a)", () => {
  it("a second import into a branch that is being imported waits for the first one", async () => {
    const owner = await w.as("owner");
    const manager = await w.as("managerA");
    const { batchId: one } = await uploadAndValidate(w, owner, await buildSpreadsheet("A", 303));
    const { batchId: two } = await uploadAndValidate(w, manager, await buildSpreadsheet("A", 304));
    expect((await confirm(owner, one)).statusCode).toBe(202);
    const held = await holdingJobs(() => w.drain()); // batch one is mid-import, holding the branch lock
    expect((await batch(owner, one)).status).toBe("importing");
    const locked = await confirm(manager, two);
    expect(locked.statusCode).toBe(409);
    expect(locked.json().code).toBe("branch_locked");
    expect((await batch(manager, two)).status).toBe("ready_for_review");
    queue().sent.push(...held);
    await w.drain();
    expect((await batch(owner, one)).status).toBe("partially_completed");
    expect(
      await admin.selectFrom("import_branch_locks").select("batch_id").where("batch_id", "=", one).execute(),
    ).toHaveLength(0);
    expect((await confirm(manager, two)).statusCode).toBe(202);
    await w.drain();
    expect((await batch(manager, two)).status).toBe("partially_completed");
  });
});

describe("cancel in every state (FR-063a)", () => {
  const sourceGone = async (batchId: string) => {
    const b = await admin
      .selectFrom("import_batches")
      .select(["source_file_id", "purged_at"])
      .where("id", "=", batchId)
      .executeTakeFirstOrThrow();
    expect(b.source_file_id).toBeNull();
    expect(b.purged_at).not.toBeNull();
  };

  it("checking → cancelled: the source file is removed and nothing is staged", async () => {
    const owner = await w.as("owner");
    const file = await buildSpreadsheet("A", 305);
    const up = await upload(w, owner, "/api/v1/imports", file.fileName, file.buffer);
    const id = up.json().batchId as string;
    const fileId = (
      await admin
        .selectFrom("import_batches")
        .select("source_file_id")
        .where("id", "=", id)
        .executeTakeFirstOrThrow()
    ).source_file_id!;
    const c = await owner.post(`/api/v1/imports/${id}/cancel`, {});
    expect(c.statusCode, c.body).toBe(200);
    expect(c.json().status).toBe("cancelled");
    await w.drain(); // the pending scan / inspect jobs find nothing to do
    expect((await batch(owner, id)).status).toBe("cancelled");
    await sourceGone(id);
    const f = await admin
      .selectFrom("file_objects")
      .select("deleted_at")
      .where("id", "=", fileId)
      .executeTakeFirstOrThrow();
    expect(f.deleted_at).not.toBeNull();
  });

  it("ready_for_review (after validation) → cancelled: staged values are erased", async () => {
    const owner = await w.as("owner");
    const { batchId } = await uploadAndValidate(w, owner, await buildSpreadsheet("A", 306));
    expect((await owner.post(`/api/v1/imports/${batchId}/cancel`, {})).json().status).toBe("cancelled");
    await sourceGone(batchId);
    const staged = await admin
      .selectFrom("import_rows")
      .select(["raw", "normalized"])
      .where("batch_id", "=", batchId)
      .execute();
    expect(staged.length).toBe(150);
    expect(staged.every((r) => r.raw === null && r.normalized === null)).toBe(true);
    expect(await createdCount(batchId)).toBe(0);
    // A cancelled batch cannot be confirmed.
    expect((await confirm(owner, batchId)).statusCode).toBe(409);
  });

  it("importing → stops after the current chunk; applied rows stay and can be undone", async () => {
    const owner = await w.as("owner");
    const { batchId } = await uploadAndValidate(w, owner, await buildSpreadsheet("A", 307));
    expect((await confirm(owner, batchId)).statusCode).toBe(202);
    const held = await holdingJobs(() => w.drain());
    expect((await owner.post(`/api/v1/imports/${batchId}/cancel`, {})).statusCode).toBe(200);
    queue().sent.push(...held);
    await w.drain();
    const b = await batch(owner, batchId);
    expect(b.status).toBe("partially_completed");
    const importable = (await allRows(owner, batchId)).filter((r) => r.result === "created").length;
    expect(b.counts.created).toBe(importable);
    // Only chunk 0 (100 rows, possible duplicates skipped) was applied before the stop.
    expect(importable).toBeGreaterThan(0);
    expect(importable).toBeLessThan(b.counts.valid + b.counts.warning);
    expect(b.canUndo).toBe(true);
    expect(await createdCount(batchId)).toBe(importable);
    expect(
      await admin
        .selectFrom("import_branch_locks")
        .select("batch_id")
        .where("batch_id", "=", batchId)
        .execute(),
    ).toHaveLength(0);
  });

  it("failed → cancelled; completed → 409 (use undo instead)", async () => {
    const owner = await w.as("owner");
    const e = await upload(w, owner, "/api/v1/imports", "eicar.csv", eicar());
    const failed = e.json().batchId as string;
    await w.drain();
    expect((await batch(owner, failed)).status).toBe("failed");
    expect((await owner.post(`/api/v1/imports/${failed}/cancel`, {})).json().status).toBe("cancelled");

    const { batchId } = await uploadAndValidate(w, owner, await buildSpreadsheet("A", 308));
    await confirm(owner, batchId);
    await w.drain();
    const c = await owner.post(`/api/v1/imports/${batchId}/cancel`, {});
    expect(c.statusCode).toBe(409);
    expect(c.json().code).toBe("invalid_transition");
  });
});

describe("cell edit → re-check (FR-057)", () => {
  const FIX: Record<string, [number, string]> = {
    fullName: [0, "Bé Sửa Lại (GIẢ LẬP)"],
    dateOfBirth: [1, "01/02/2020"],
    branch: [3, "Chi nhánh 1"],
    startDate: [4, "01/09/2025"],
    guardianPhone: [6, "0900 000 123"],
    relation: [7, "Mẹ"],
  };

  it("fixing the cell of an error row makes it importable and bumps the batch version", async () => {
    const owner = await w.as("owner");
    const file = await buildSpreadsheet("A", 309);
    const { batchId } = await uploadAndValidate(w, owner, file);
    const errors = file.manifest.rows.filter((m) => m.kind === "error" && FIX[m.error!.field]);
    expect(errors.length).toBeGreaterThanOrEqual(3);
    const before = await batch(owner, batchId);
    for (const m of errors) {
      const [col, value] = FIX[m.error!.field]!;
      const r = await owner.patch(`/api/v1/imports/${batchId}/rows/${m.rowNumber + 1}`, {
        values: { [String(col)]: value },
      });
      expect(r.statusCode, r.body).toBe(200);
      expect(
        r.json().issues.filter((i: { severity: string }) => i.severity === "error"),
        `row ${m.rowNumber + 1}`,
      ).toEqual([]);
      expect(["valid", "warning", "duplicate"]).toContain(r.json().status);
    }
    const after = await batch(owner, batchId);
    expect(after.counts.error).toBe(before.counts.error - errors.length);
    expect(after.version).toBeGreaterThan(before.version);
    // Confirming with the version seen before the edits is refused.
    const stale = await owner.post(`/api/v1/imports/${batchId}/confirm`, { version: before.version });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().code).toBe("version_conflict");
    // Clearing a required cell makes the row an error again; editing an unknown column is refused.
    const target = errors[0]!.rowNumber + 1;
    const cleared = await owner.patch(`/api/v1/imports/${batchId}/rows/${target}`, { values: { "0": "" } });
    expect(cleared.json().status).toBe("error");
    expect(
      (await owner.patch(`/api/v1/imports/${batchId}/rows/${target}`, { values: { "40": "x" } })).statusCode,
    ).toBe(400);
  });
});

describe("undo (FR-063)", () => {
  it("within 48 h: the batch is undone and created children are listed for manual handling with reasons", async () => {
    const owner = await w.as("owner");
    const { batchId } = await uploadAndValidate(w, owner, await buildSpreadsheet("A", 310));
    await confirm(owner, batchId);
    await w.drain();
    const created = await admin
      .selectFrom("students")
      .select(["id", "version"])
      .where("import_batch_id", "=", batchId)
      .orderBy("id")
      .execute();
    // One imported child has since been edited by staff → reason "edited".
    const edited = created[0]!;
    const e = await owner.patch(`/api/v1/students/${edited.id}`, {
      preferredName: "Bin",
      version: edited.version,
    });
    expect(e.statusCode, e.body).toBe(200);
    // Teachers and other managers cannot undo; nobody else's batch is visible.
    expect((await (await w.as("managerB")).post(`/api/v1/imports/${batchId}/undo`, {})).statusCode).toBe(404);

    const u = await owner.post(`/api/v1/imports/${batchId}/undo`, {});
    expect(u.statusCode, u.body).toBe(202);
    await w.drain();
    const b = await batch(owner, batchId);
    expect(b.status).toBe("undone");
    expect(b.canUndo).toBe(false);
    const result = ImportResult.parse((await owner.get(`/api/v1/imports/${batchId}/result`)).json());
    // FR-063 + D-35: children without data added after the import are removed (imports_undo_created_student);
    // only the edited one is listed for manual handling.
    expect(result.manualUndo).toHaveLength(1);
    const forEdited = result.manualUndo.find((m) => m.studentId === edited.id)!;
    expect(forEdited.reasons).toContain("edited");
    const left = await admin
      .selectFrom("students")
      .select("id")
      .where("import_batch_id", "=", batchId)
      .execute();
    expect(left.map((s) => s.id)).toEqual([edited.id]);
    const removedIds = created.filter((c) => c.id !== edited.id).map((c) => c.id);
    expect(removedIds.length).toBeGreaterThan(0);
    for (const t of ["student_details", "enrollments", "timeline_events", "guardian_relationships"] as const)
      expect(
        await admin.selectFrom(t).select("student_id").where("student_id", "in", removedIds).execute(),
        t,
      ).toEqual([]);
    const deletedAudit = await admin
      .selectFrom("audit_events")
      .select(["target_id", "reason", "after", "before"])
      .where("action", "=", "student.deleted")
      .where("target_id", "in", removedIds)
      .execute();
    expect(deletedAudit).toHaveLength(removedIds.length);
    expect(deletedAudit.every((a) => a.reason === "import_undo")).toBe(true);
    expect(JSON.stringify(deletedAudit)).not.toContain("GIẢ LẬP");
    // Undo again → 409.
    expect((await owner.post(`/api/v1/imports/${batchId}/undo`, {})).statusCode).toBe(409);
  });

  it("after 48 h → 409 undo_expired; a stale session must re-authenticate first", async () => {
    const owner = await w.as("owner");
    const { batchId } = await uploadAndValidate(w, owner, await buildSpreadsheet("A", 311));
    await confirm(owner, batchId);
    await w.drain();
    w.env.clock.advance(16 * 60_000);
    const stale = await owner.post(`/api/v1/imports/${batchId}/undo`, {});
    expect(stale.statusCode).toBe(403);
    expect(stale.json().code).toBe("reauth_required");
    w.env.clock.advance(48 * 3600_000);
    // FR-063b / FR-086a (T199): the window is decided by the DATABASE clock, so 48 h pass in database time.
    await admin
      .updateTable("import_batches")
      .set({ completed_at: sql<Date>`now() - interval '48 hours 1 minute'` })
      .where("id", "=", batchId)
      .execute();
    const fresh = await signIn(admin, new Browser(w.env.app), w.env.clock, w.org.ownerUserId);
    expect((await batch(fresh, batchId)).canUndo).toBe(false);
    const late = await fresh.post(`/api/v1/imports/${batchId}/undo`, {});
    expect(late.statusCode).toBe(409);
    expect(late.json().code).toBe("undo_expired");
  });
});
