import { CurrentSensitiveAccess, SensitiveAccessSession } from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signIn } from "../../support/auth.ts";
import { dbAs } from "../../support/db.ts";
import { Browser } from "../../support/http.ts";
import {
  createStudentWorld,
  openSensitiveSession,
  type StudentWorld,
} from "../../support/students-fixtures.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";

// T088 (TC-21, TC-27, FR-033, FR-033a): owner / branch manager / consulting specialist see metadata only without a
// reason; with a reason (+ note) they see content and the reason is audited; 30 minutes; opening another child ends
// the previous session; reason 2 needs a data request; the lead specialist sees content without a reason; a teacher
// does not even see the metadata. Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;
let second: StudentWorld;

const open = (
  role: "owner" | "managerA" | "leadSpecialist" | "teacherA",
  sid: string,
  over: Record<string, unknown> = {},
) =>
  w.as(role).then((b) =>
    b.post(`/api/v1/students/${sid}/sensitive-access`, {
      reasonCode: "verify_record",
      note: "Đối chiếu hồ sơ với bản gốc",
      ...over,
    }),
  );
const detail = (role: "owner" | "managerA" | "leadSpecialist" | "teacherA", id: string) =>
  w.as(role).then((b) => b.get(`/api/v1/external-assessments/${id}`));

beforeAll(async () => {
  w = await us1World(admin, appDb, "MoCoLyDo");
  world = await createStudentWorld(admin, w.org, w.staff);
  second = await createStudentWorld(admin, w.org, w.staff);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("access with reason (T088)", () => {
  it("lead specialist sees content without a reason; teacher sees nothing (not even metadata)", async () => {
    const res = await detail("leadSpecialist", world.assessmentId);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().content.verbatimResult).toBe("Kết quả nguyên văn (GIẢ LẬP)");
    expect(await auditRows(admin, w.org.orgId, "student.s3.content_viewed", world.studentId)).toHaveLength(1);
    expect((await detail("teacherA", world.assessmentId)).statusCode).toBe(404);
  });

  it("owner: metadata only, then content after opening with a reason; the reason is audited", async () => {
    const before = await detail("owner", world.assessmentId);
    expect(before.json().contentLocked).toBe("reason_required");
    expect(before.json()).not.toHaveProperty("content");
    const res = await open("owner", world.studentId);
    expect(res.statusCode, res.body).toBe(201);
    const s = SensitiveAccessSession.parse(res.json());
    expect(new Date(s.expiresAt).getTime() - new Date(s.startedAt).getTime()).toBe(30 * 60_000);
    const after = await detail("owner", world.assessmentId);
    expect(after.json().content.verbatimResult).toBe("Kết quả nguyên văn (GIẢ LẬP)");
    const audits = await auditRows(admin, w.org.orgId, "student.s3.access_opened", world.studentId);
    expect(audits).toHaveLength(1);
    expect(audits[0]!.after).toMatchObject({ reason: "verify_record", sessionId: s.sessionId });
    expect(JSON.stringify(audits[0]!.after)).not.toMatch(/Đối chiếu/); // the note stays in the session row only
    const current = CurrentSensitiveAccess.parse(
      (await (await w.as("owner")).get("/api/v1/sensitive-access/current")).json(),
    );
    expect(current.session?.sessionId).toBe(s.sessionId);
  });

  it("opening another child ends the previous session (one open session per user)", async () => {
    const res = await open("owner", second.studentId);
    expect(res.statusCode, res.body).toBe(201);
    expect((await detail("owner", world.assessmentId)).json().contentLocked).toBe("reason_required");
    expect((await detail("owner", second.assessmentId)).json().content).toBeDefined();
    const rows = await admin
      .selectFrom("sensitive_access_sessions")
      .select(["student_id", "end_reason"])
      .where("user_id", "=", w.org.ownerUserId)
      .orderBy("started_at")
      .execute();
    expect(rows.map((r) => r.end_reason)).toEqual(["switched_student", null]);
  });

  it("leaving the record (DELETE current) ends the session; an expired session gives no content", async () => {
    const owner = await w.as("owner");
    expect((await owner.delete("/api/v1/sensitive-access/current")).statusCode).toBe(204);
    expect((await detail("owner", second.assessmentId)).json().contentLocked).toBe("reason_required");
    expect(await auditRows(admin, w.org.orgId, "student.s3.access_closed", second.studentId)).toHaveLength(1);
    await openSensitiveSession(admin, w.org, w.org.managerAUserId, world.studentId, "branch_manager", {
      expired: true,
    });
    expect((await detail("managerA", world.assessmentId)).json().contentLocked).toBe("reason_required");
    // A new session replaces the expired one.
    expect((await open("managerA", world.studentId)).statusCode).toBe(201);
    expect((await detail("managerA", world.assessmentId)).json().content).toBeDefined();
  });

  it("reason 2 (data request) needs the data request of THIS child; note 10–200 characters", async () => {
    expect((await open("owner", world.studentId, { reasonCode: "data_request" })).statusCode).toBe(400);
    expect(
      (await open("owner", world.studentId, { reasonCode: "data_request", dataRequestId: second.dsrId }))
        .statusCode,
    ).toBe(400);
    const ok = await open("owner", world.studentId, {
      reasonCode: "data_request",
      dataRequestId: world.dsrId,
    });
    expect(ok.statusCode, ok.body).toBe(201);
    expect((await open("owner", world.studentId, { note: "ngắn" })).statusCode).toBe(400);
  });

  it("consulting specialist: metadata, then content after opening with a reason", async () => {
    const b = await signIn(admin, new Browser(w.env.app), w.env.clock, w.staff.consultSpecialistUserId);
    expect((await b.get(`/api/v1/external-assessments/${world.assessmentId}`)).json().contentLocked).toBe(
      "reason_required",
    );
    const res = await b.post(`/api/v1/students/${world.studentId}/sensitive-access`, {
      reasonCode: "coordination_no_specialist",
      note: "Phối hợp chuyên môn giả lập",
    });
    expect(res.statusCode, res.body).toBe(201);
    expect((await b.get(`/api/v1/external-assessments/${world.assessmentId}`)).json().content).toBeDefined();
  });

  it("owner lists every opening of the organization; others cannot", async () => {
    const list = await (await w.as("owner")).get("/api/v1/sensitive-access");
    expect(list.statusCode).toBe(200);
    expect(list.json().items.length).toBeGreaterThanOrEqual(4);
    expect((await (await w.as("managerA")).get("/api/v1/sensitive-access")).statusCode).toBe(404);
  });
});
