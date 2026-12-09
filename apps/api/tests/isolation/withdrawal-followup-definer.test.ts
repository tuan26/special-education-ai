import { type Kysely, sql } from "kysely";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../src/db/context.ts";
import type { DB } from "../../src/db/types.ts";
import { dbAs } from "../support/db.ts";
import { createOrg, type OrgFixture } from "../support/fixtures.ts";
import {
  createStaff,
  createStudentWorld,
  type StaffFixture,
  type StudentWorld,
} from "../support/students-fixtures.ts";

// Founder D-35 (2026-12-06): `students_withdrawal_followup` is a narrow SECURITY DEFINER function — one child, one
// organization, only the FR-018c changes, only for a manager role covering the child with an open withdrawal
// follow-up. Every other caller gets allowed = false and NOTHING changes. Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
const jobDb = dbAs("app_job");
const platformDb = dbAs("app_platform");
let org: OrgFixture;
let staff: StaffFixture;
let other: OrgFixture;
let w: StudentWorld;
let sibling: StudentWorld;

type Role = "owner" | "branch_manager" | "admin_staff" | "teacher" | "specialist";
const call = (
  db: Kysely<DB>,
  orgId: string,
  userId: string,
  role: Role | null,
  sid: string,
  purpose: string,
) =>
  withDbContext(db, { organizationId: orgId, userId, activeRole: role }, async (trx) => {
    const r = await sql<{
      allowed: boolean;
      revoked: number;
      flagged: number;
    }>`select * from students_withdrawal_followup(${sid}::uuid, ${purpose})`.execute(trx);
    return r.rows[0]!;
  });

async function openFollowup(sid: string, purpose: string, assignee: string | null = null): Promise<string> {
  const id = uuidv7();
  await admin
    .insertInto("data_subject_requests")
    .values({
      id,
      organization_id: org.orgId,
      student_id: sid,
      request_type: "withdrawal_followup",
      related_purpose_code: purpose,
      requester_verified: true,
      channel: "system",
      received_on: "2026-12-02",
      due_on: "2026-12-30",
      assignee_user_id: assignee,
      created_by: org.ownerUserId,
    })
    .execute();
  return id;
}

const state = async (sid: string) => ({
  recs: await admin
    .selectFrom("shared_recommendations")
    .select(["revoked_reason"])
    .where("student_id", "=", sid)
    .execute(),
  notes: await admin
    .selectFrom("student_profile_items")
    .select(["consent_review_status", "consent_review_owner_id"])
    .where("student_id", "=", sid)
    .where("essential_safety", "=", true)
    .execute(),
});

beforeAll(async () => {
  org = await createOrg(admin, "DinhNghiaRut");
  staff = await createStaff(admin, org, "DinhNghiaRut");
  other = await createOrg(admin, "DinhNghiaRutKhac");
  w = await createStudentWorld(admin, org, staff);
  sibling = await createStudentWorld(admin, org, staff);
});
afterAll(async () => {
  await Promise.all([admin.destroy(), appDb.destroy(), jobDb.destroy(), platformDb.destroy()]);
});

describe("students_withdrawal_followup (D-35)", () => {
  it("refuses without an open withdrawal follow-up of that purpose, and for an unknown purpose", async () => {
    const before = await state(w.studentId);
    expect(
      (await call(appDb, org.orgId, staff.adminStaffUserId, "admin_staff", w.studentId, "M2_HEALTH_RECORD"))
        .allowed,
    ).toBe(false);
    await openFollowup(w.studentId, "M1_EDUCATION_RECORD");
    // A follow-up for M1 does not open M2; M3 is never accepted.
    expect(
      (await call(appDb, org.orgId, org.ownerUserId, "owner", w.studentId, "M2_HEALTH_RECORD")).allowed,
    ).toBe(false);
    expect(
      (await call(appDb, org.orgId, org.ownerUserId, "owner", w.studentId, "M3_CHILD_PHOTO")).allowed,
    ).toBe(false);
    expect(await state(w.studentId)).toEqual(before);
  });

  it("refuses callers outside the rule: teacher, specialist, other branch manager, other organization, no role", async () => {
    await openFollowup(w.studentId, "M2_HEALTH_RECORD");
    const before = await state(w.studentId);
    const refused: [Kysely<DB>, string, string, Role | null][] = [
      [appDb, org.orgId, org.teacherAUserId, "teacher"],
      [appDb, org.orgId, staff.leadSpecialistUserId, "specialist"],
      [appDb, org.orgId, staff.managerBUserId, "branch_manager"],
      [appDb, other.orgId, other.ownerUserId, "owner"],
      [appDb, org.orgId, org.ownerUserId, null],
      // Forged role: the user does not hold admin_staff.
      [appDb, org.orgId, org.teacherAUserId, "admin_staff"],
    ];
    for (const [db, orgId, userId, role] of refused)
      expect((await call(db, orgId, userId, role, w.studentId, "M2_HEALTH_RECORD")).allowed, `${role}`).toBe(
        false,
      );
    expect(await state(w.studentId)).toEqual(before);
  });

  it("app_job and the platform role cannot execute it at all", async () => {
    for (const db of [jobDb, platformDb])
      await expect(
        call(db, org.orgId, org.ownerUserId, "owner", w.studentId, "M2_HEALTH_RECORD"),
      ).rejects.toThrow(/permission denied/);
  });

  it("admin staff with an open follow-up: only THIS child changes (revoked, needs_review, owner = assignee)", async () => {
    const siblingBefore = await state(sibling.studentId);
    const r = await call(
      appDb,
      org.orgId,
      staff.adminStaffUserId,
      "admin_staff",
      w.studentId,
      "M1_EDUCATION_RECORD",
    );
    expect(r).toEqual({ allowed: true, revoked: 0, flagged: 1 });
    const m2 = await call(
      appDb,
      org.orgId,
      staff.adminStaffUserId,
      "admin_staff",
      w.studentId,
      "M2_HEALTH_RECORD",
    );
    expect(m2.allowed).toBe(true);
    expect(m2.revoked).toBeGreaterThan(0);
    const after = await state(w.studentId);
    expect(after.recs.every((x) => x.revoked_reason === "consent_withdrawn")).toBe(true);
    expect(after.notes).toEqual([
      { consent_review_status: "needs_review", consent_review_owner_id: staff.adminStaffUserId },
    ]);
    expect(await state(sibling.studentId)).toEqual(siblingBefore);
    // Idempotent: nothing left to change.
    expect(
      await call(appDb, org.orgId, staff.adminStaffUserId, "admin_staff", w.studentId, "M2_HEALTH_RECORD"),
    ).toEqual({ allowed: true, revoked: 0, flagged: 0 });
  });

  it("review owner is the follow-up assignee when there is one", async () => {
    await openFollowup(sibling.studentId, "M1_EDUCATION_RECORD", org.managerAUserId);
    const r = await call(
      appDb,
      org.orgId,
      org.managerAUserId,
      "branch_manager",
      sibling.studentId,
      "M1_EDUCATION_RECORD",
    );
    expect(r.flagged).toBe(1);
    expect((await state(sibling.studentId)).notes[0]!.consent_review_owner_id).toBe(org.managerAUserId);
  });
});
