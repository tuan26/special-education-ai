import { StudentDraft } from "@sea/contracts";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { TEST_JOB_RING } from "../../support/http.ts";
import { us1World, type Us1World } from "../../support/us1.ts";
import { uuidv7 } from "uuidv7";
import { createOrg } from "../../support/fixtures.ts";
import { enqueuePlatformJob } from "../../../src/modules/platform/index.ts";
import { enqueueDraftPurge, PURGE_DRAFTS_DAILY_JOB } from "../../../src/modules/students/index.ts";

// T044 (FR-082a): server drafts are visible to their creator only, never get a student code, and are purged by the
// `students.purge_drafts` job 7 days after the last change.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;

beforeAll(async () => {
  w = await us1World(admin, appDb, "Nhap");
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("student drafts", () => {
  it("create, update, list: only the creator sees them; no student code is allocated", async () => {
    const m = await w.as("managerA");
    const c = await m.post("/api/v1/student-drafts", {
      payload: { fullName: "Bé Nháp (GIẢ LẬP)", branchId: w.org.branchA },
    });
    expect(c.statusCode, c.body).toBe(201);
    const d = StudentDraft.parse(c.json());
    expect(new Date(d.expiresAt).getTime() - new Date(d.updatedAt).getTime()).toBeCloseTo(7 * 86400_000, -4);

    const u = await m.put(`/api/v1/student-drafts/${d.id}`, {
      payload: { fullName: "Bé Nháp (GIẢ LẬP)", dateOfBirth: "2021-01-01" },
    });
    expect(u.statusCode, u.body).toBe(200);
    expect(u.json().payload.dateOfBirth).toBe("2021-01-01");

    const list = await m.get("/api/v1/student-drafts");
    expect(list.json().items.map((x: { id: string }) => x.id)).toEqual([d.id]);

    const owner = await w.as("owner");
    expect((await owner.get("/api/v1/student-drafts")).json().items).toEqual([]);
    expect((await owner.put(`/api/v1/student-drafts/${d.id}`, { payload: {} })).statusCode).toBe(404);
    expect((await owner.delete(`/api/v1/student-drafts/${d.id}`)).statusCode).toBe(404);

    const settings = await admin
      .selectFrom("student_org_settings")
      .select("next_code_seq")
      .where("organization_id", "=", w.org.orgId)
      .executeTakeFirst();
    expect(settings?.next_code_seq ?? 1).toBe(1);
    expect(
      await admin.selectFrom("students").select("id").where("organization_id", "=", w.org.orgId).execute(),
    ).toEqual([]);
  });

  it("a payload with fields outside the creation flow (S2+ data) or of the wrong type is rejected", async () => {
    const m = await w.as("managerA");
    expect((await m.post("/api/v1/student-drafts", { payload: { diagnosis: "x" } })).statusCode).toBe(400);
    expect((await m.post("/api/v1/student-drafts", { payload: { fullName: 3 } })).statusCode).toBe(400);
  });

  it("roles without student.draft.manage (teacher) cannot create drafts", async () => {
    const t = await w.as("teacherA");
    expect((await t.post("/api/v1/student-drafts", { payload: {} })).statusCode).toBe(404);
  });

  it("delete removes the draft", async () => {
    const m = await w.as("managerA");
    const c = await m.post("/api/v1/student-drafts", { payload: { fullName: "Xóa (GIẢ LẬP)" } });
    expect((await m.delete(`/api/v1/student-drafts/${c.json().id}`)).statusCode).toBe(204);
    expect(
      await admin.selectFrom("student_profile_drafts").select("id").where("id", "=", c.json().id).execute(),
    ).toEqual([]);
  });

  it("purge job deletes drafts unchanged for 7 days (test clock on expires_at), keeps fresh ones", async () => {
    const m = await w.as("managerA");
    const old = (await m.post("/api/v1/student-drafts", { payload: { fullName: "Cũ (GIẢ LẬP)" } })).json().id;
    const fresh = (await m.post("/api/v1/student-drafts", { payload: { fullName: "Mới (GIẢ LẬP)" } })).json()
      .id;
    // Simulates 7 days without change (the touch trigger would reset expires_at, so it is bypassed here only).
    await admin.transaction().execute(async (trx) => {
      await sql`set local session_replication_role = replica`.execute(trx);
      await trx
        .updateTable("student_profile_drafts")
        .set({ expires_at: new Date(Date.now() - 60_000) })
        .where("id", "=", old)
        .execute();
    });
    await enqueueDraftPurge(w.env.queue, TEST_JOB_RING, w.org.orgId, "2026-12-09");
    const outcomes = await w.env.drain();
    expect(outcomes).toContainEqual({ status: "done" });
    const left = await admin
      .selectFrom("student_profile_drafts")
      .select("id")
      .where("id", "in", [old, fresh])
      .execute();
    expect(left.map((r) => r.id)).toEqual([fresh]);
  });

  it("daily platform job (T050) purges expired drafts of EVERY organization through the definer function", async () => {
    const other = await createOrg(admin, "NhapKhac");
    const draft = (orgId: string, userId: string, expired: boolean) => ({
      id: uuidv7(),
      organization_id: orgId,
      created_by: userId,
      payload: JSON.stringify({ fullName: "Nháp (GIẢ LẬP)" }),
      expires_at: new Date(Date.now() + (expired ? -60_000 : 86400_000)),
    });
    const rows = [
      draft(w.org.orgId, w.org.managerAUserId, true),
      draft(w.org.orgId, w.org.managerAUserId, false),
      draft(other.orgId, other.ownerUserId, true),
      draft(other.orgId, other.ownerUserId, false),
    ];
    await admin.insertInto("student_profile_drafts").values(rows).execute();
    const r = await enqueuePlatformJob(
      w.env.queue,
      TEST_JOB_RING,
      "scheduler",
      PURGE_DRAFTS_DAILY_JOB,
      {},
      {
        idempotencyKey: `${PURGE_DRAFTS_DAILY_JOB}:2026-12-10`,
      },
    );
    expect(r.deduplicated).toBe(false);
    // Same day again → deduplicated (one run per day across workers).
    const again = await enqueuePlatformJob(
      w.env.queue,
      TEST_JOB_RING,
      "scheduler",
      PURGE_DRAFTS_DAILY_JOB,
      {},
      {
        idempotencyKey: `${PURGE_DRAFTS_DAILY_JOB}:2026-12-10`,
      },
    );
    expect(again.deduplicated).toBe(true);
    expect(await w.env.drain()).toEqual([{ status: "done" }]);
    const left = await admin
      .selectFrom("student_profile_drafts")
      .select("id")
      .where(
        "id",
        "in",
        rows.map((x) => x.id),
      )
      .execute();
    expect(left.map((x) => x.id).sort()).toEqual([rows[1]!.id, rows[3]!.id].sort());
  });
});
