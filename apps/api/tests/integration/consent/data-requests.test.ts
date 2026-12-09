import { DataRequestListResponse, DataRequestView } from "@sea/contracts";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../../src/db/context.ts";
import {
  DSR_DUE_REMINDERS_JOB,
  enqueueDsrDueReminders,
  enqueueDueDsrRemindersForAllOrgs,
  registerConsentJobs,
} from "../../../src/modules/consent/index.ts";
import { dbAs } from "../../support/db.ts";
import { TEST_JOB_RING } from "../../support/http.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";
import { childWithVerified } from "../../support/us3.ts";

// T071 (TC-22, SC-015, FR-018a): data request register — 4 types (+ the system follow-up), unverified requester,
// assignment, worklist (≤ 7 days / overdue), only owner / branch manager close, everything audited; daily reminder job.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let child: { sid: string; rels: string[] };
let childB: { sid: string; rels: string[] };

beforeAll(async () => {
  w = await us1World(admin, appDb, "SoYeuCau");
  child = await childWithVerified(admin, w, "Sổ Yêu Cầu");
  childB = await childWithVerified(admin, w, "Sổ Yêu Cầu B", 1, { branchId: w.org.branchB });
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const body = (over: Record<string, unknown> = {}) => ({
  studentId: child.sid,
  type: "access",
  requesterRelationshipId: child.rels[0],
  channel: "paper",
  receivedOn: "2026-12-01",
  requesterVerified: true,
  ...over,
});

describe("recording requests", () => {
  it("each of the 4 types can be recorded by owner, branch manager and admin staff; due = received + 30", async () => {
    const types = ["access", "rectification", "export", "erasure"] as const;
    const roles = ["owner", "managerA", "adminStaff", "managerA"] as const;
    for (let i = 0; i < types.length; i++) {
      const res = await (await w.as(roles[i]!)).post("/api/v1/data-requests", body({ type: types[i] }));
      expect(res.statusCode, `${types[i]} ${res.body}`).toBe(201);
      const v = DataRequestView.parse(res.json());
      expect(v).toMatchObject({
        requestType: types[i],
        status: "new",
        dueOn: "2026-12-31",
        requesterVerified: true,
      });
      expect(await auditRows(admin, w.org.orgId, "dsr.created", v.id)).toHaveLength(1);
    }
  });

  it("unverified requester → `verifying_requester`; cannot move to in_progress or be completed until verified", async () => {
    const created = (
      await (await w.as("adminStaff")).post("/api/v1/data-requests", body({ requesterVerified: false }))
    ).json() as { id: string; status: string; version: number };
    expect(created.status).toBe("verifying_requester");
    const m = await w.as("managerA");
    const prog = await m.patch(`/api/v1/data-requests/${created.id}`, { status: "in_progress", version: 1 });
    expect(prog.statusCode).toBe(409);
    const done = await m.post(`/api/v1/data-requests/${created.id}/close`, {
      outcome: "completed",
      resolutionNote: "Đã cung cấp bản sao (GIẢ LẬP)",
    });
    expect(done.statusCode).toBe(409);
    const verified = await m.patch(`/api/v1/data-requests/${created.id}`, {
      requesterVerified: true,
      status: "in_progress",
      runbookStep: "R1.2",
      version: 1,
    });
    expect(verified.statusCode, verified.body).toBe(200);
    expect(verified.json()).toMatchObject({
      status: "in_progress",
      requesterVerified: true,
      runbookStep: "R1.2",
    });
  });

  it("requester must be a guardian of THIS child; teacher / specialist / other branch cannot record (404)", async () => {
    const wrong = await (
      await w.as("managerA")
    ).post("/api/v1/data-requests", body({ requesterRelationshipId: childB.rels[0] }));
    expect(wrong.statusCode).toBe(400);
    for (const role of ["teacherA", "leadSpecialist", "managerB"] as const) {
      const res = await (await w.as(role)).post("/api/v1/data-requests", body());
      expect(res.statusCode, role).toBe(404);
    }
  });
});

describe("processing and closing", () => {
  it("assign to the branch manager; only owner / branch manager may change or close; rejected needs a reason", async () => {
    const created = (
      await (await w.as("adminStaff")).post("/api/v1/data-requests", body({ type: "erasure" }))
    ).json() as {
      id: string;
    };
    const hc = await w.as("adminStaff");
    expect(
      (await hc.patch(`/api/v1/data-requests/${created.id}`, { status: "in_progress", version: 1 }))
        .statusCode,
    ).toBe(404);
    expect(
      (
        await hc.post(`/api/v1/data-requests/${created.id}/close`, {
          outcome: "rejected",
          resolutionNote: "Không",
        })
      ).statusCode,
    ).toBe(404);
    const owner = await w.as("owner");
    // Assignee must be owner / branch manager of the child's branch.
    const bad = await owner.patch(`/api/v1/data-requests/${created.id}`, {
      assigneeUserId: w.org.teacherAUserId,
      version: 1,
    });
    expect(bad.statusCode).toBe(400);
    const ok = await owner.patch(`/api/v1/data-requests/${created.id}`, {
      assigneeUserId: w.org.managerAUserId,
      version: 1,
    });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json().assigneeUserId).toBe(w.org.managerAUserId);
    const stale = await owner.patch(`/api/v1/data-requests/${created.id}`, {
      status: "in_progress",
      version: 1,
    });
    expect(stale.statusCode).toBe(409);
    const noReason = await owner.post(`/api/v1/data-requests/${created.id}/close`, {
      outcome: "rejected",
      resolutionNote: "",
    });
    expect(noReason.statusCode).toBe(400);
    const closed = await owner.post(`/api/v1/data-requests/${created.id}/close`, {
      outcome: "rejected",
      resolutionNote: "Hồ sơ cần giữ theo nghĩa vụ — chờ NB-03 (GIẢ LẬP)",
    });
    expect(closed.statusCode, closed.body).toBe(200);
    expect(closed.json()).toMatchObject({ status: "rejected", dueState: "closed" });
    const again = await owner.post(`/api/v1/data-requests/${created.id}/close`, {
      outcome: "completed",
      resolutionNote: "Lần hai",
    });
    expect(again.statusCode).toBe(409);
    for (const a of ["dsr.updated", "dsr.closed"])
      expect((await auditRows(admin, w.org.orgId, a, created.id)).length, a).toBeGreaterThan(0);
    const auditText = JSON.stringify(await auditRows(admin, w.org.orgId, "dsr.closed", created.id));
    expect(auditText).not.toContain("nghĩa vụ"); // the resolution note is never copied into the audit
  });

  it("assignee list = owner + managers of the child's branch", async () => {
    const created = (await (await w.as("managerA")).post("/api/v1/data-requests", body())).json() as {
      id: string;
    };
    const res = await (await w.as("managerA")).get(`/api/v1/data-requests/${created.id}/assignees`);
    expect(res.statusCode).toBe(200);
    const ids = (res.json().items as { userId: string }[]).map((i) => i.userId);
    expect(ids).toContain(w.org.ownerUserId);
    expect(ids).toContain(w.org.managerAUserId);
    expect(ids).not.toContain(w.staff.managerBUserId);
  });
});

describe("worklist (≤ 7 days / overdue)", () => {
  it("shows overdue and due-soon items; filters by assignee=me; branch B manager does not see branch A items", async () => {
    const m = await w.as("managerA");
    const overdue = (await m.post("/api/v1/data-requests", body({ receivedOn: "2026-10-01" }))).json() as {
      id: string;
      dueState: string;
    };
    expect(overdue.dueState).toBe("overdue");
    const soon = (await m.post("/api/v1/data-requests", body({ receivedOn: "2026-11-05" }))).json() as {
      id: string;
      dueState: string;
    };
    expect(soon.dueState).toBe("due_soon"); // due 2026-12-05, clock 2026-12-02
    const later = (await m.post("/api/v1/data-requests", body({ receivedOn: "2026-12-02" }))).json() as {
      id: string;
      dueState: string;
    };
    expect(later.dueState).toBe("ok");
    const list = DataRequestListResponse.parse(
      (await m.get("/api/v1/data-requests?status=open&dueWithinDays=7")).json(),
    );
    const ids = list.items.map((i) => i.id);
    expect(ids).toContain(overdue.id);
    expect(ids).toContain(soon.id);
    expect(ids).not.toContain(later.id);
    expect(list.warningDays).toBe(7);
    expect(list.canProcess).toBe(true);
    await (
      await w.as("owner")
    ).patch(`/api/v1/data-requests/${soon.id}`, {
      assigneeUserId: w.org.managerAUserId,
      version: 1,
    });
    const mine = (await m.get("/api/v1/data-requests?assignee=me")).json().items as { id: string }[];
    expect(mine.map((i) => i.id)).toContain(soon.id);
    const other = (await (await w.as("managerB")).get("/api/v1/data-requests")).json().items as {
      studentId: string;
    }[];
    expect(other.some((i) => i.studentId === child.sid)).toBe(false);
    const hcList = DataRequestListResponse.parse(
      (await (await w.as("adminStaff")).get("/api/v1/data-requests")).json(),
    );
    expect(hcList.canProcess).toBe(false);
  });

  it("teacher cannot open the register (404)", async () => {
    expect((await (await w.as("teacherA")).get("/api/v1/data-requests")).statusCode).toBe(404);
  });

  it("daily reminder job notifies assignees of due / overdue items with a fixed template (no child data)", async () => {
    registerConsentJobs();
    const m = await w.as("managerA");
    const due = (await m.post("/api/v1/data-requests", body({ receivedOn: "2026-10-02" }))).json() as {
      id: string;
    };
    await (
      await w.as("owner")
    ).patch(`/api/v1/data-requests/${due.id}`, {
      assigneeUserId: w.org.managerAUserId,
      version: 1,
    });
    const r = await enqueueDsrDueReminders(w.env.queue, TEST_JOB_RING, w.org.orgId, "2026-12-02");
    expect(r.deduplicated).toBe(false);
    expect(
      (await enqueueDsrDueReminders(w.env.queue, TEST_JOB_RING, w.org.orgId, "2026-12-02")).deduplicated,
    ).toBe(true);
    expect(w.env.queue.sent.some((s) => s.name === DSR_DUE_REMINDERS_JOB)).toBe(true);
    const outcomes = await w.env.drain();
    expect(outcomes.length).toBeGreaterThan(0);
    const notes = await admin
      .selectFrom("in_app_notifications")
      .select(["kind", "ref_type", "ref_id"])
      .where("user_id", "=", w.org.managerAUserId)
      .where("ref_id", "=", due.id)
      .execute();
    expect(notes).toEqual([{ kind: "dsr.due_soon", ref_type: "data_request", ref_id: due.id }]);
  });
});

describe("daily fan-out (worker, platform context)", () => {
  it("enqueues the reminder job for organizations with due requests, once per day", async () => {
    registerConsentJobs();
    const appJob = dbAs("app_job");
    try {
      const day = "2026-12-03";
      const n = await enqueueDueDsrRemindersForAllOrgs(appJob, w.env.queue, TEST_JOB_RING, day);
      expect(n).toBeGreaterThan(0);
      expect((await enqueueDsrDueReminders(w.env.queue, TEST_JOB_RING, w.org.orgId, day)).deduplicated).toBe(
        true,
      );
    } finally {
      await appJob.destroy();
    }
  });
});

describe("database layer", () => {
  it("teacher context sees no data_subject_requests rows even by direct query (RLS)", async () => {
    const rows = await withDbContext(
      appDb,
      { organizationId: w.org.orgId, userId: w.org.teacherAUserId, activeRole: "teacher" },
      (trx) => sql<{ n: number }>`select count(*)::int as n from data_subject_requests`.execute(trx),
    );
    expect(rows.rows[0]!.n).toBe(0);
  });
});
