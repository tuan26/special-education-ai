import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { enqueuePlatformJob, registerBundleJobs } from "../../src/modules/platform/index.ts";
import { registerStudentExporters, TRANSFERS_DAILY_JOB } from "../../src/modules/students/index.ts";
import { dbAs } from "../support/db.ts";
import { TEST_JOB_RING } from "../support/http.ts";
import { insertStudent } from "../support/students-fixtures.ts";
import { us1World, type Us1World } from "../support/us1.ts";

// T200 (FR-086a): one time source per flow. Conditions written AND checked in the database use the database clock.
// The test app clock is fixed at 2026-12-02 while PostgreSQL runs on real time: a built-in app–database skew of days,
// in both directions below (the app clock is also moved far ahead). Deadline boundary: 2 s before / 1 s after.
// "Slow job": the daily job runs long after the deadline and still decides with the time it runs at.
// Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;

beforeAll(async () => {
  w = await us1World(admin, appDb, "DongHo");
  registerBundleJobs({ storage: w.env.storage, now: () => w.env.clock.now() });
  registerStudentExporters({ storage: w.env.storage, now: () => w.env.clock.now() });
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const dbNow = async () => (await sql<{ now: Date }>`select now() as now`.execute(admin)).rows[0]!.now;
/** Moves a deadline in DATABASE time. Triggers are bypassed (the draft trigger re-arms expires_at on every update). */
const setExpiry = (
  table: "branch_transfers" | "student_profile_drafts" | "data_exports",
  id: string,
  offset: string,
) =>
  admin.transaction().execute(async (trx) => {
    await sql`set local session_replication_role = replica`.execute(trx);
    await sql`update ${sql.table(table)} set expires_at = now() + ${offset}::interval where id = ${id}::uuid`.execute(
      trx,
    );
  });

describe("branch transfer offer expiry (14 days) — database clock", () => {
  const request = async (label: string) => {
    const sid = await insertStudent(admin, w.org, { label });
    const r = await (
      await w.as("managerA")
    ).post(`/api/v1/students/${sid}/transfers`, {
      toBranchId: w.org.branchB,
      effectiveOn: "2026-12-02",
      reasonCode: "family_moved",
    });
    expect(r.statusCode, r.body).toBe(201);
    return r.json() as { id: string; expiresAt: string };
  };

  it("expires_at is written by the database (now() + 14 days), not the skewed app clock", async () => {
    const t = await request("Dong Ho 1");
    const diff = new Date(t.expiresAt).getTime() - (await dbNow()).getTime();
    expect(Math.abs(diff - 14 * 86400_000)).toBeLessThan(5 * 60_000);
    expect(w.env.clock.now().getTime()).toBeLessThan((await dbNow()).getTime() - 3_600_000);
  });

  it("boundary: 2 s before the deadline it can be accepted whatever the app clock says; 1 s after it is refused", async () => {
    const before = await request("Dong Ho 2");
    await setExpiry("branch_transfers", before.id, "2 seconds");
    w.env.clock.advance(400 * 86400_000); // app clock far AHEAD of the database: must not expire it
    const mB = await w.as("managerB");
    const view = (await mB.get(`/api/v1/branch-transfers?status=pending`)).json().items as {
      id: string;
      canDecide: boolean;
    }[];
    expect(view.find((x) => x.id === before.id)?.canDecide).toBe(true);
    const ok = await mB.post(`/api/v1/branch-transfers/${before.id}/reject`, {});
    expect(ok.statusCode, ok.body).toBe(200);

    w.env.clock.advance(-400 * 86400_000);
    const after = await request("Dong Ho 3");
    await setExpiry("branch_transfers", after.id, "-1 second");
    const late = await (await w.as("managerB")).post(`/api/v1/branch-transfers/${after.id}/accept`, {});
    expect(late.statusCode).toBe(409);
    const row = await admin
      .selectFrom("branch_transfers")
      .select("status")
      .where("id", "=", after.id)
      .executeTakeFirstOrThrow();
    expect(row.status).toBe("expired");
  });

  it("slow daily job: run long after the deadline it expires the request; run before it, it does not", async () => {
    const early = await request("Dong Ho 4");
    const due = await request("Dong Ho 5");
    await setExpiry("branch_transfers", early.id, "1 hour");
    await setExpiry("branch_transfers", due.id, "-3 days"); // the job was down for days
    await enqueuePlatformJob(
      w.env.queue,
      TEST_JOB_RING,
      "scheduler",
      TRANSFERS_DAILY_JOB,
      {},
      {
        idempotencyKey: `${TRANSFERS_DAILY_JOB}:clock-test`,
      },
    );
    const out = await w.env.drain();
    expect(
      out.every((o) => o.status === "done"),
      JSON.stringify(out),
    ).toBe(true);
    const status = async (id: string) =>
      (
        await admin
          .selectFrom("branch_transfers")
          .select("status")
          .where("id", "=", id)
          .executeTakeFirstOrThrow()
      ).status;
    expect(await status(due.id)).toBe("expired");
    expect(await status(early.id)).toBe("pending");
  });
});

describe("server draft expiry (7 days) — database clock", () => {
  it("a draft past its expiry is gone for the user before the daily purge runs; 2 s before it is still usable", async () => {
    const m = await w.as("managerA");
    const mk = async () =>
      (await m.post("/api/v1/student-drafts", { payload: { fullName: "Bé Nháp Giờ (GIẢ LẬP)" } })).json() as {
        id: string;
      };
    const live = await mk();
    const dead = await mk();
    await setExpiry("student_profile_drafts", live.id, "2 seconds");
    await setExpiry("student_profile_drafts", dead.id, "-1 second");
    w.env.clock.advance(-30 * 86400_000); // app clock far behind: must not revive the expired draft
    const ids = ((await m.get("/api/v1/student-drafts")).json().items as { id: string }[]).map((d) => d.id);
    expect(ids).toContain(live.id);
    expect(ids).not.toContain(dead.id);
    expect(
      (await m.put(`/api/v1/student-drafts/${dead.id}`, { payload: { fullName: "Bé (GIẢ LẬP)" } }))
        .statusCode,
    ).toBe(404);
    expect(
      (await m.put(`/api/v1/student-drafts/${live.id}`, { payload: { fullName: "Bé (GIẢ LẬP)" } }))
        .statusCode,
    ).toBe(200);
    w.env.clock.advance(30 * 86400_000);
  });
});

describe("export expiry (24 h) — database clock", () => {
  it("written with now() + 24 h; expired 1 s after the deadline, available 2 s before, whatever the app clock", async () => {
    const m = await w.as("managerA");
    const r = await m.post("/api/v1/exports", { exportKey: "students.enrollments", format: "csv" });
    expect(r.statusCode, r.body).toBe(201);
    const id = (r.json() as { id: string }).id;
    await w.env.drain();
    const row = await admin
      .selectFrom("data_exports")
      .select(["completed_at", "expires_at"])
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    expect(row.expires_at!.getTime() - row.completed_at!.getTime()).toBe(24 * 3600_000);
    expect(Math.abs(row.completed_at!.getTime() - (await dbNow()).getTime())).toBeLessThan(5 * 60_000);

    await setExpiry("data_exports", id, "2 seconds");
    expect((await m.get(`/api/v1/exports/${id}`)).json().status).toBe("ready");
    expect((await m.get(`/api/v1/exports/${id}/download`)).statusCode).toBe(302);
    await setExpiry("data_exports", id, "-1 second");
    expect((await m.get(`/api/v1/exports/${id}`)).json().status).toBe("expired");
    expect((await m.get(`/api/v1/exports/${id}/download`)).statusCode).toBe(404);
  });
});
