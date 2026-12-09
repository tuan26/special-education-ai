import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { enqueuePlatformJob } from "../../../src/modules/platform/index.ts";
import { TRANSFERS_DAILY_JOB } from "../../../src/modules/students/index.ts";
import { insertGuardianRelationship } from "../../support/consent-fixtures.ts";
import { dbAs } from "../../support/db.ts";
import { TEST_JOB_RING } from "../../support/http.ts";
import { assign, insertStudent } from "../../support/students-fixtures.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";

// T146 (TC-15, SC-011; FR-078 → FR-080; founder D-36): request / accept, direct transfer, 14-day expiry, inactive
// destination, 100 % history kept, old-branch staff lose access except kept assignments, verified guardian
// relationships unchanged, parent-role reminder; GET /branches?purpose=transfer_target. Synthetic data (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let branchC: string; // inactive branch

beforeAll(async () => {
  w = await us1World(admin, appDb, "ChuyenCN");
  branchC = uuidv7();
  await admin
    .insertInto("branches")
    .values({ id: branchC, organization_id: w.org.orgId, name: "ChuyenCN chi nhánh C", status: "inactive" })
    .execute();
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const TODAY = "2026-12-02"; // test clock (createTestApp)
const body = (over: Record<string, unknown> = {}) => ({
  toBranchId: w.org.branchB,
  effectiveOn: TODAY,
  reasonCode: "family_moved",
  ...over,
});
const runDaily = async (key: string) => {
  await enqueuePlatformJob(
    w.env.queue,
    TEST_JOB_RING,
    "scheduler",
    TRANSFERS_DAILY_JOB,
    {},
    {
      idempotencyKey: `${TRANSFERS_DAILY_JOB}:${key}`,
    },
  );
  const out = await w.env.drain();
  expect(
    out.every((o) => o.status === "done"),
    JSON.stringify(out),
  ).toBe(true);
};
const transferRow = (id: string) =>
  admin.selectFrom("branch_transfers").selectAll().where("id", "=", id).executeTakeFirstOrThrow();

describe("GET /branches?purpose=transfer_target (D-36)", () => {
  it("source manager gets id + code + name of ACTIVE branches, also outside scope; other roles refused", async () => {
    const m = await w.as("managerA");
    const r = await m.get("/api/v1/branches?purpose=transfer_target");
    expect(r.statusCode, r.body).toBe(200);
    const items = r.json() as { id: string; code: string; name: string }[];
    expect(items.map((b) => b.id).sort()).toEqual([w.org.branchA, w.org.branchB].sort());
    // T191 (FR-078a): the branch code is added next to the name.
    for (const b of items) expect(Object.keys(b).sort()).toEqual(["code", "id", "name"]);
    // Without purpose: the 001 behaviour (own scope only).
    const own = (await m.get("/api/v1/branches")).json();
    expect(JSON.stringify(own)).not.toContain(w.org.branchB);
    for (const role of ["teacherA", "adminStaff", "leadSpecialist"] as const) {
      const x = await (await w.as(role)).get("/api/v1/branches?purpose=transfer_target");
      expect(x.statusCode, role).toBeGreaterThanOrEqual(403);
    }
  });
});

describe("request → accept (FR-078, FR-079, FR-080)", () => {
  it("applies on acceptance: segments, assignments (kept one stays), access, history, guardians, reminder", async () => {
    const sid = await insertStudent(admin, w.org, { label: "Chuyển Đi" });
    const leadTeacher = await assign(admin, w.org, sid, w.staff.teacherAMembershipId, "lead_teacher");
    const consult = await assign(
      admin,
      w.org,
      sid,
      w.staff.consultSpecialistMembershipId,
      "consulting_specialist",
    );
    const rel = await insertGuardianRelationship(admin, w.org.orgId, sid, w.org.ownerUserId);
    await admin
      .insertInto("guardian_account_links")
      .values({
        id: uuidv7(),
        organization_id: w.org.orgId,
        relationship_id: rel,
        membership_id: w.staff.parentMembershipId,
        status: "verified",
        verified_by: w.org.ownerUserId,
        verified_at: new Date(),
        verification_method: "V1_IN_PERSON_ORIGINALS",
      })
      .execute();
    await admin
      .insertInto("timeline_events")
      .values({
        id: uuidv7(),
        organization_id: w.org.orgId,
        student_id: sid,
        event_type: "student.profile.created",
        owner_feature: "002",
        occurred_on: "2025-09-01",
        sensitivity: "S0",
        source_code: "SYSTEM",
        actor_user_id: w.org.ownerUserId,
        summary_key: "timeline.student.profile.created",
        summary_params: "{}",
      })
      .execute();

    const mA = await w.as("managerA");
    // Inactive destination / same branch / teacher kept without a role at the destination → refused.
    expect(
      (await mA.post(`/api/v1/students/${sid}/transfers`, body({ toBranchId: branchC }))).statusCode,
    ).toBe(409);
    expect(
      (await mA.post(`/api/v1/students/${sid}/transfers`, body({ toBranchId: w.org.branchA }))).statusCode,
    ).toBe(400);
    expect(
      (await mA.post(`/api/v1/students/${sid}/transfers`, body({ keepAssignmentIds: [leadTeacher] })))
        .statusCode,
    ).toBe(400);
    expect(
      (await (await w.as("teacherA")).post(`/api/v1/students/${sid}/transfers`, body())).statusCode,
    ).toBe(404);

    const req = await mA.post(`/api/v1/students/${sid}/transfers`, body({ keepAssignmentIds: [consult] }));
    expect(req.statusCode, req.body).toBe(201);
    const t = req.json();
    expect(t.status).toBe("pending");
    expect(t.canDecide).toBe(false);
    expect((await mA.post(`/api/v1/students/${sid}/transfers`, body())).statusCode).toBe(409);
    expect((await mA.post(`/api/v1/branch-transfers/${t.id}/accept`, {})).statusCode).toBe(404);

    const mB = await w.as("managerB");
    const notif = await admin
      .selectFrom("in_app_notifications")
      .select("kind")
      .where("user_id", "=", w.staff.managerBUserId)
      .where("ref_id", "=", t.id)
      .execute();
    expect(notif.map((n) => n.kind)).toEqual(["transfer.pending"]);
    const list = (await mB.get("/api/v1/branch-transfers?status=pending")).json().items as {
      id: string;
      canDecide: boolean;
      studentName?: string;
    }[];
    const mine = list.find((x) => x.id === t.id)!;
    expect(mine.canDecide).toBe(true);
    expect(mine.studentName).toBeUndefined(); // the destination manager does not see the child before the transfer
    expect((await mB.get(`/api/v1/students/${sid}`)).statusCode).toBe(404);

    const acc = await mB.post(`/api/v1/branch-transfers/${t.id}/accept`, {});
    expect(acc.statusCode, acc.body).toBe(200);
    expect(acc.json().status).toBe("applied");
    expect(acc.json().parentRoleReminder).toBe(1);

    const s = await admin
      .selectFrom("students")
      .select("current_branch_id")
      .where("id", "=", sid)
      .executeTakeFirstOrThrow();
    expect(s.current_branch_id).toBe(w.org.branchB);
    const segs = await admin
      .selectFrom("enrollments")
      .select(["branch_id", "end_reason_code", "ends_on"])
      .where("student_id", "=", sid)
      .orderBy("created_at")
      .execute();
    expect(segs.map((x) => [x.branch_id, x.end_reason_code])).toEqual([
      [w.org.branchA, "transfer"],
      [w.org.branchB, null],
    ]);
    const asg = await admin
      .selectFrom("student_assignments")
      .select(["id", "ends_on", "end_reason_code"])
      .where("student_id", "=", sid)
      .execute();
    expect(asg.find((a) => a.id === leadTeacher)!.end_reason_code).toBe("transferred");
    expect(asg.find((a) => a.id === consult)!.ends_on).toBeNull();
    // Old branch staff lose access; the destination manager now sees the child.
    expect((await mA.get(`/api/v1/students/${sid}`)).statusCode).toBe(404);
    expect((await (await w.as("teacherA")).get(`/api/v1/students/${sid}`)).statusCode).toBe(404);
    expect((await mB.get(`/api/v1/students/${sid}`)).statusCode).toBe(200);
    // History kept + transfer event; verified relationship unchanged; link still verified.
    const tl = await admin
      .selectFrom("timeline_events")
      .select(["event_type", "summary_params"])
      .where("student_id", "=", sid)
      .execute();
    expect(tl.map((e) => e.event_type).sort()).toEqual([
      "student.branch.transferred",
      "student.profile.created",
    ]);
    const g = await admin
      .selectFrom("guardian_relationships")
      .select(["verification_status", "status"])
      .where("id", "=", rel)
      .executeTakeFirstOrThrow();
    expect(g).toEqual({ verification_status: "verified", status: "active" });
    // FR-080: history visible on the child's profile.
    const hist = await mB.get(`/api/v1/students/${sid}/transfers`);
    expect(hist.statusCode).toBe(200);
    expect(hist.json().items[0]).toMatchObject({
      id: t.id,
      status: "applied",
      fromBranchId: w.org.branchA,
      toBranchId: w.org.branchB,
      reasonCode: "family_moved",
    });
    expect(hist.json().items[0].requestedByName).toBeTruthy();
    expect(hist.json().items[0].decidedByName).toBeTruthy();
    // FR-079 reminder to the decider; audit trail without content.
    const reminder = await admin
      .selectFrom("in_app_notifications")
      .select("kind")
      .where("user_id", "=", w.staff.managerBUserId)
      .where("kind", "=", "transfer.parent_role_needed")
      .execute();
    expect(reminder).toHaveLength(1);
    for (const a of ["transfer.requested", "transfer.accepted", "transfer.applied"])
      expect(await auditRows(admin, w.org.orgId, a, sid), a).toHaveLength(1);
    expect(JSON.stringify(await auditRows(admin, w.org.orgId, "transfer.requested", sid))).not.toContain(
      "GIẢ LẬP",
    );
  });

  it("reject and cancel; destination deactivated before acceptance → 409", async () => {
    const mA = await w.as("managerA");
    const mB = await w.as("managerB");
    const s1 = await insertStudent(admin, w.org, { label: "Từ Chối" });
    const t1 = (await mA.post(`/api/v1/students/${s1}/transfers`, body())).json();
    const rej = await mB.post(`/api/v1/branch-transfers/${t1.id}/reject`, {});
    expect(rej.statusCode, rej.body).toBe(200);
    expect(rej.json().status).toBe("rejected");
    const s2 = await insertStudent(admin, w.org, { label: "Huỷ" });
    const t2 = (await mA.post(`/api/v1/students/${s2}/transfers`, body())).json();
    expect((await mB.post(`/api/v1/branch-transfers/${t2.id}/cancel`, {})).statusCode).toBe(404);
    const c = await mA.post(`/api/v1/branch-transfers/${t2.id}/cancel`, {});
    expect(c.statusCode, c.body).toBe(200);
    expect(c.json().status).toBe("cancelled");
    const s3 = await insertStudent(admin, w.org, { label: "CN Đóng" });
    const t3 = (await mA.post(`/api/v1/students/${s3}/transfers`, body())).json();
    await admin.updateTable("branches").set({ status: "inactive" }).where("id", "=", w.org.branchB).execute();
    try {
      const acc = await mB.post(`/api/v1/branch-transfers/${t3.id}/accept`, {});
      expect(acc.statusCode).toBe(409);
    } finally {
      await admin.updateTable("branches").set({ status: "active" }).where("id", "=", w.org.branchB).execute();
    }
    expect((await transferRow(t3.id)).status).toBe("pending");
    for (const s of [s1, s2, s3])
      expect(
        (
          await admin
            .selectFrom("students")
            .select("current_branch_id")
            .where("id", "=", s)
            .executeTakeFirstOrThrow()
        ).current_branch_id,
      ).toBe(w.org.branchA);
  });
});

describe("expiry (14 days) and direct transfer (FR-078)", () => {
  it("a pending request past 14 days cannot be accepted; the daily job expires the others", async () => {
    const mA = await w.as("managerA");
    const s1 = await insertStudent(admin, w.org, { label: "Hết Hạn 1" });
    const s2 = await insertStudent(admin, w.org, { label: "Hết Hạn 2" });
    const t1 = (await mA.post(`/api/v1/students/${s1}/transfers`, body())).json();
    const t2 = (await mA.post(`/api/v1/students/${s2}/transfers`, body())).json();
    const past = new Date("2026-11-01T00:00:00Z");
    await admin
      .updateTable("branch_transfers")
      .set({ expires_at: past })
      .where("id", "in", [t1.id, t2.id])
      .execute();
    const acc = await (await w.as("managerB")).post(`/api/v1/branch-transfers/${t1.id}/accept`, {});
    expect(acc.statusCode).toBe(409);
    expect((await transferRow(t1.id)).status).toBe("expired");
    await runDaily("expire");
    expect((await transferRow(t2.id)).status).toBe("expired");
    expect(await auditRows(admin, w.org.orgId, "transfer.expired", s2)).toHaveLength(1);
    const n = await admin
      .selectFrom("in_app_notifications")
      .select("kind")
      .where("ref_id", "=", t2.id)
      .where("kind", "=", "transfer.decided")
      .execute();
    expect(n).toHaveLength(1);
  });

  it("owner transfers directly; a future date is applied by the daily job on that date", async () => {
    const owner = await w.as("owner");
    const sid = await insertStudent(admin, w.org, { label: "Trực Tiếp" });
    const r = await owner.post(`/api/v1/students/${sid}/transfers`, body({ effectiveOn: "2027-03-01" }));
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json().status).toBe("accepted");
    expect(r.json().canCancel).toBe(true);
    await runDaily("not-yet");
    expect((await transferRow(r.json().id)).status).toBe("accepted");
    await admin
      .updateTable("branch_transfers")
      .set({ effective_on: "2026-11-30" })
      .where("id", "=", r.json().id)
      .execute();
    await runDaily("due");
    expect((await transferRow(r.json().id)).status).toBe("applied");
    const s = await admin
      .selectFrom("students")
      .select("current_branch_id")
      .where("id", "=", sid)
      .executeTakeFirstOrThrow();
    expect(s.current_branch_id).toBe(w.org.branchB);
    expect(await auditRows(admin, w.org.orgId, "transfer.applied", sid)).toHaveLength(1);
  });
});
