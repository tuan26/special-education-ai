import { WithdrawConsentResponse } from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../../src/db/context.ts";
import type { TenantContext } from "../../../src/modules/authz/index.ts";
import {
  ConsentWithdrawnDuringJobError,
  checkProcessing,
  openConsentCheckpoint,
} from "../../../src/modules/consent/index.ts";
import { getStudentLevels } from "../../../src/modules/students/index.ts";
import { dbAs } from "../../support/db.ts";
import { createStudentWorld, type StudentWorld } from "../../support/students-fixtures.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";
import { tctx } from "../../support/us3.ts";

// T070 (FR-018, FR-018a, FR-018c, FQ-4/6): withdrawal blocks at once; M1/M2 data hidden except owner + handler;
// one `withdrawal_followup` item per purpose with a due date; shared recommendations revoked; essential-safety notes
// → needs_review (+ review owner), hidden until `basis_confirmed`; non-essential safety notes hidden like their group;
// group 5 (audit, consent records, data requests) untouched; NOTHING is deleted.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;

beforeAll(async () => {
  w = await us1World(admin, appDb, "RutDongY");
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const world = () => createStudentWorld(admin, w.org, w.staff);
const as = (userId: string, role: TenantContext["activeRole"], branchId?: string) =>
  tctx(w.org.orgId, userId, role, branchId);
const levels = async (c: TenantContext, sid: string) => [...(await getStudentLevels(appDb, c, sid))].sort();
const withdraw = async (role: "managerA" | "owner" | "adminStaff", ww: StudentWorld, purposes: string[]) =>
  (await w.as(role)).post(`/api/v1/students/${ww.studentId}/consent-withdrawals`, {
    relationshipId: ww.relationshipId,
    purposes,
    method: "paper_signed",
    signedOn: "2026-12-02",
  });

/** Rows of the child in every data table (admin view) — must never shrink after a withdrawal. */
async function rowCounts(sid: string) {
  const tables = [
    "student_profile_items",
    "external_assessments",
    "external_assessment_contents",
    "shared_recommendations",
    "student_documents",
    "consent_records",
    "data_subject_requests",
    "timeline_events",
  ] as const;
  const out: Record<string, number> = {};
  for (const t of tables)
    out[t] = Number(
      (
        await admin
          .selectFrom(t)
          .select((eb) => eb.fn.countAll().as("n"))
          .where("student_id", "=", sid)
          .executeTakeFirstOrThrow()
      ).n,
    );
  return out;
}

const teacherSees = (sid: string, table: "student_profile_items" | "shared_recommendations") =>
  withDbContext(
    appDb,
    { organizationId: w.org.orgId, userId: w.org.teacherAUserId, activeRole: "teacher" },
    (trx) => trx.selectFrom(table).select("id").where("student_id", "=", sid).execute(),
  );

describe("withdrawing M2 (health record)", () => {
  it("blocks at once, revokes shared recommendations, hides S3M except owner + handler, creates a follow-up", async () => {
    const ww = await world();
    const before = await rowCounts(ww.studentId);
    expect(await teacherSees(ww.studentId, "shared_recommendations")).toHaveLength(1);
    const res = await withdraw("managerA", ww, ["M2_HEALTH_RECORD"]);
    expect(res.statusCode, res.body).toBe(201);
    const body = WithdrawConsentResponse.parse(res.json());
    expect(body.states.M2_HEALTH_RECORD.state).toBe("withdrawn");
    expect(body.states.M1_EDUCATION_RECORD.state).toBe("granted");
    expect(res.json().followup).toEqual({ M2_HEALTH_RECORD: "applied" });

    // Gate: blocked from the next call on.
    expect(
      await checkProcessing(appDb, as(w.org.ownerUserId, "owner"), ww.studentId, "M2_HEALTH_RECORD"),
    ).toEqual({ allowed: false, reason: "consent_withdrawn" });
    // Follow-up item: system channel, runbook R4, due received_on + 30 days, handler = branch A manager.
    const fu = await admin
      .selectFrom("data_subject_requests")
      .selectAll()
      .where("id", "=", body.followupRequestId)
      .executeTakeFirstOrThrow();
    expect(fu).toMatchObject({
      request_type: "withdrawal_followup",
      related_purpose_code: "M2_HEALTH_RECORD",
      channel: "system",
      runbook_step: "R4",
      status: "new",
      assignee_user_id: w.org.managerAUserId,
      requester_relationship_id: null,
    });
    const recv = new Date(fu.received_on as unknown as string);
    const due = new Date(fu.due_on as unknown as string);
    expect(Math.round((due.getTime() - recv.getTime()) / 86_400_000)).toBe(30);

    // Shared recommendation revoked (FR-033c) and invisible to the teacher.
    const rec = await admin
      .selectFrom("shared_recommendations")
      .select(["revoked_at", "revoked_reason"])
      .where("student_id", "=", ww.studentId)
      .executeTakeFirstOrThrow();
    expect(rec.revoked_reason).toBe("consent_withdrawn");
    expect(rec.revoked_at).not.toBeNull();
    expect(await teacherSees(ww.studentId, "shared_recommendations")).toHaveLength(0);

    // Hidden: lead specialist loses S3M/S3; owner and the handler keep S3M.
    expect(
      await levels(as(w.staff.leadSpecialistUserId, "specialist", w.org.branchA), ww.studentId),
    ).not.toContain("S3M");
    expect(await levels(as(w.org.ownerUserId, "owner"), ww.studentId)).toContain("S3M");
    expect(await levels(as(w.org.managerAUserId, "branch_manager", w.org.branchA), ww.studentId)).toContain(
      "S3M",
    );
    // The essential note WITHOUT health content is not affected by M2.
    const note = await admin
      .selectFrom("student_profile_items")
      .select("consent_review_status")
      .where("student_id", "=", ww.studentId)
      .where("essential_safety", "=", true)
      .executeTakeFirstOrThrow();
    expect(note.consent_review_status).toBe("none");

    // Group 5 kept; nothing deleted (only the new withdrawal record, follow-up and timeline events added).
    const after = await rowCounts(ww.studentId);
    for (const [t, n] of Object.entries(before)) expect(after[t], t).toBeGreaterThanOrEqual(n);
    expect(after.consent_records).toBe(before.consent_records! + 1);
    expect(after.data_subject_requests).toBe(before.data_subject_requests! + 1);
    expect(await auditRows(admin, w.org.orgId, "consent.withdrawn", ww.studentId)).toHaveLength(1);
    expect(await auditRows(admin, w.org.orgId, "dsr.created", body.followupRequestId)).toHaveLength(1);
    const tl = await admin
      .selectFrom("timeline_events")
      .select("sensitivity")
      .where("student_id", "=", ww.studentId)
      .where("event_type", "=", "student.consent.withdrawn")
      .execute();
    expect(tl).toEqual([{ sensitivity: "S1" }]);
  });

  it("reassigning the follow-up away from the branch manager removes their access to the hidden data", async () => {
    const ww = await world();
    const res = await withdraw("managerA", ww, ["M2_HEALTH_RECORD"]);
    const id = res.json().followupRequestId as string;
    const owner = await w.as("owner");
    const patch = await owner.patch(`/api/v1/data-requests/${id}`, {
      assigneeUserId: w.org.ownerUserId,
      version: 1,
    });
    expect(patch.statusCode, patch.body).toBe(200);
    expect(
      await levels(as(w.org.managerAUserId, "branch_manager", w.org.branchA), ww.studentId),
    ).not.toContain("S3M");
  });

  it("a job that started before the withdrawal stops at its next checkpoint (FR-017b)", async () => {
    const ww = await world();
    const cp = await openConsentCheckpoint(appDb, as(w.org.ownerUserId, "owner"), ww.studentId, [
      "M2_HEALTH_RECORD",
    ]);
    expect((await withdraw("owner", ww, ["M2_HEALTH_RECORD"])).statusCode).toBe(201);
    await expect(cp.assertStillAllowed()).rejects.toBeInstanceOf(ConsentWithdrawnDuringJobError);
  });
});

describe("withdrawing M1 (education record) — essential safety (FR-018c group 1)", () => {
  it("essential note → needs_review with the review owner; hidden from the teacher until basis_confirmed", async () => {
    const ww = await world();
    expect((await teacherSees(ww.studentId, "student_profile_items")).length).toBeGreaterThan(0);
    const res = await withdraw("managerA", ww, ["M1_EDUCATION_RECORD"]);
    expect(res.statusCode, res.body).toBe(201);
    const items = await admin
      .selectFrom("student_profile_items")
      .select(["id", "kind", "essential_safety", "consent_review_status", "consent_review_owner_id"])
      .where("student_id", "=", ww.studentId)
      .execute();
    const essential = items.find((i) => i.essential_safety)!;
    expect(essential).toMatchObject({
      consent_review_status: "needs_review",
      consent_review_owner_id: w.org.managerAUserId,
    });
    // Group 3 (other S2 items) untouched — only hidden.
    expect(items.filter((i) => !i.essential_safety).every((i) => i.consent_review_status === "none")).toBe(
      true,
    );
    expect(await teacherSees(ww.studentId, "student_profile_items")).toHaveLength(0);
    // The reviewer confirms the processing basis (Lane C endpoint later; same columns) → only that note reappears.
    await admin
      .updateTable("student_profile_items")
      .set({
        consent_review_status: "basis_confirmed",
        safety_basis_confirmed_by: w.org.managerAUserId,
        safety_basis_confirmed_at: new Date(),
        safety_basis_note: "Căn cứ đã xác nhận (GIẢ LẬP)",
      })
      .where("id", "=", essential.id)
      .execute();
    expect((await teacherSees(ww.studentId, "student_profile_items")).map((r) => r.id)).toEqual([
      essential.id,
    ]);
  });

  it("admin staff may record the withdrawal: follow-up applied at once through the definer function (D-35)", async () => {
    const ww = await world();
    const res = await withdraw("adminStaff", ww, ["M1_EDUCATION_RECORD", "M2_HEALTH_RECORD"]);
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json().followup).toEqual({ M1_EDUCATION_RECORD: "applied", M2_HEALTH_RECORD: "applied" });
    expect(
      (await checkProcessing(appDb, as(w.org.ownerUserId, "owner"), ww.studentId, "M1_EDUCATION_RECORD"))
        .allowed,
    ).toBe(false);
    const note = await admin
      .selectFrom("student_profile_items")
      .select(["consent_review_status", "consent_review_owner_id"])
      .where("student_id", "=", ww.studentId)
      .where("essential_safety", "=", true)
      .executeTakeFirstOrThrow();
    expect(note.consent_review_status).toBe("needs_review");
    // Review owner = the assignee of the open follow-up (default handler: a branch manager of the child's branch).
    expect(note.consent_review_owner_id).toBe(w.org.managerAUserId);
    const recs = await admin
      .selectFrom("shared_recommendations")
      .select(["revoked_reason", "revoked_by"])
      .where("student_id", "=", ww.studentId)
      .execute();
    expect(recs.length).toBeGreaterThan(0);
    expect(recs.every((r) => r.revoked_reason === "consent_withdrawn")).toBe(true);
    expect(recs.every((r) => r.revoked_by === w.staff.adminStaffUserId)).toBe(true);
    expect(await teacherSees(ww.studentId, "student_profile_items")).toHaveLength(0); // hidden until basis confirmed
    // Audit with IDs/codes and counts only.
    const opened = await auditRows(admin, w.org.orgId, "student.profile.consent_review_opened", ww.studentId);
    expect(opened).toHaveLength(1);
    expect(JSON.stringify(opened[0]!.after)).not.toMatch(/GIẢ LẬP/);
    expect(await auditRows(admin, w.org.orgId, "student.recommendation.revoked", ww.studentId)).toHaveLength(
      1,
    );
    // Processing the follow-up later is idempotent (nothing more to change, no second audit).
    const m = await w.as("managerA");
    const patch = await m.patch(`/api/v1/data-requests/${res.json().followupRequestIds[0]}`, {
      status: "in_progress",
      version: 1,
    });
    expect(patch.statusCode, patch.body).toBe(200);
    expect(
      await auditRows(admin, w.org.orgId, "student.profile.consent_review_opened", ww.studentId),
    ).toHaveLength(1);
  });
});

describe("refusals", () => {
  it("withdrawing a purpose this guardian never granted → 409; unknown relationship → 422", async () => {
    const ww = await world();
    const m4 = await withdraw("managerA", ww, ["M4_GUARDIAN_ONLINE_SHARING"]);
    expect(m4.statusCode, m4.body).toBe(409);
    const other = await (
      await w.as("managerA")
    ).post(`/api/v1/students/${ww.studentId}/consent-withdrawals`, {
      relationshipId: "00000000-0000-4000-8000-000000000000",
      purposes: ["M1_EDUCATION_RECORD"],
      method: "paper_signed",
      signedOn: "2026-12-02",
    });
    expect(other.statusCode).toBe(422);
    expect(
      await admin.selectFrom("consent_records").select("id").where("student_id", "=", ww.studentId).execute(),
    ).toHaveLength(1);
  });

  it("teacher and specialist cannot record a withdrawal (404)", async () => {
    const ww = await world();
    for (const role of ["teacherA", "leadSpecialist"] as const) {
      const res = await (
        await w.as(role)
      ).post(`/api/v1/students/${ww.studentId}/consent-withdrawals`, {
        relationshipId: ww.relationshipId,
        purposes: ["M1_EDUCATION_RECORD"],
        method: "paper_signed",
        signedOn: "2026-12-02",
      });
      expect(res.statusCode, role).toBe(404);
    }
  });
});
