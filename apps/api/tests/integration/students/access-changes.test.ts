import type { OrgRole } from "@sea/contracts";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../../src/db/context.ts";
import type { TenantContext } from "../../../src/modules/authz/index.ts";
import {
  checkProcessing,
  ConsentWithdrawnDuringJobError,
  registerConsentSubjectDirectory,
  resetConsentSubjectDirectory,
} from "../../../src/modules/consent/index.ts";
import {
  getStudentLevels,
  openStudentProcessingCheckpoint,
  StudentAccessLostError,
  studentsConsentDirectory,
  type ProcessingStage,
} from "../../../src/modules/students/index.ts";
import { insertConsent } from "../../support/consent-fixtures.ts";
import { dbAs } from "../../support/db.ts";
import { addMember, createOrg, type OrgFixture } from "../../support/fixtures.ts";
import {
  createStaff,
  createStudentWorld,
  type StaffFixture,
  type StudentWorld,
} from "../../support/students-fixtures.ts";

// Founder 2026-12-04: access changes take effect on the next check, identically in the application rules (TS,
// getStudentLevels) and in the database (app_student_levels + RLS) — parity is asserted in every scenario; the
// consent gate follows. Then the processing checkpoint re-checks permission + basis at every step of a chain.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
afterAll(async () => Promise.all([admin.destroy(), appDb.destroy()]));
beforeAll(() => {
  resetConsentSubjectDirectory();
  registerConsentSubjectDirectory(studentsConsentDirectory);
});

interface Scene {
  org: OrgFixture;
  staff: StaffFixture;
  w: StudentWorld;
}
async function scene(label: string): Promise<Scene> {
  const org = await createOrg(admin, label);
  const staff = await createStaff(admin, org, label);
  return { org, staff, w: await createStudentWorld(admin, org, staff) };
}
const ctxOf = (orgId: string, userId: string, activeRole: OrgRole): TenantContext => ({
  userId,
  organizationId: orgId,
  activeRole,
  scopes: [{ kind: "org" }],
  requestId: "access-changes",
  mfaVerified: true,
  lastAuthAt: new Date(),
});
const dbCtx = (c: TenantContext) => ({
  organizationId: c.organizationId,
  userId: c.userId,
  activeRole: c.activeRole,
});

/** Levels from both layers (must agree) + what RLS actually returns for an S0 table and an S2 table. */
async function observe(c: TenantContext, sid: string) {
  const ts = [...(await getStudentLevels(appDb, c, sid))].sort();
  return withDbContext(appDb, dbCtx(c), async (trx) => {
    const sqlLevels = ((
      await trx
        .selectNoFrom((eb) => eb.fn<string[]>("app_student_levels", [eb.val(sid)]).as("l"))
        .executeTakeFirst()
    )?.l ?? []) as string[];
    const s0 = (await trx.selectFrom("students").select("id").where("id", "=", sid).execute()).length;
    const s2 = (
      await trx.selectFrom("development_profile_domains").select("id").where("student_id", "=", sid).execute()
    ).length;
    expect(ts, "TS ↔ SQL parity").toEqual([...sqlLevels].sort());
    return { levels: ts, s0, s2 };
  });
}
const membershipOf = async (orgId: string, userId: string) =>
  (
    await admin
      .selectFrom("memberships")
      .select("id")
      .where("organization_id", "=", orgId)
      .where("user_id", "=", userId)
      .executeTakeFirstOrThrow()
  ).id;

describe("access changes take effect immediately, API ↔ RLS parity", () => {
  it("teacher whose assignment is ended loses the child", async () => {
    const { org, staff, w } = await scene("AcTeacher");
    const t = ctxOf(org.orgId, org.teacherAUserId, "teacher");
    expect(await observe(t, w.studentId)).toEqual({ levels: ["S0", "S2"], s0: 1, s2: 1 });
    await admin
      .updateTable("student_assignments")
      .set({ ends_on: "2026-01-01", end_reason_code: "manual" })
      .where("student_id", "=", w.studentId)
      .where("membership_id", "=", staff.teacherAMembershipId)
      .execute();
    expect(await observe(t, w.studentId)).toEqual({ levels: [], s0: 0, s2: 0 });
    expect((await checkProcessing(appDb, t, w.studentId, "M1_EDUCATION_RECORD")).allowed).toBe(false);
  });

  it("specialist moved to another branch loses the child even though the assignment row remains", async () => {
    const { org, staff, w } = await scene("AcBranch");
    const sp = ctxOf(org.orgId, staff.leadSpecialistUserId, "specialist");
    expect((await observe(sp, w.studentId)).levels).toContain("S3");
    await admin
      .updateTable("role_assignments")
      .set({ revoked_at: new Date() })
      .where("membership_id", "=", staff.leadSpecialistMembershipId)
      .execute();
    await admin
      .insertInto("role_assignments")
      .values({
        id: uuidv7(),
        organization_id: org.orgId,
        membership_id: staff.leadSpecialistMembershipId,
        role: "specialist",
        branch_id: org.branchB,
        granted_by: null,
        revoked_at: null,
        revoked_by: null,
      })
      .execute();
    expect(await observe(sp, w.studentId)).toEqual({ levels: [], s0: 0, s2: 0 });
  });

  it("guardian account link revoked → the parent loses P0", async () => {
    const { org, staff, w } = await scene("AcLink");
    const p = ctxOf(org.orgId, staff.parentUserId, "parent");
    expect((await observe(p, w.studentId)).levels).toEqual(["P0"]);
    await admin
      .updateTable("guardian_account_links")
      .set({ status: "revoked", revoked_at: new Date(), revoke_reason_code: "guardian_request" })
      .where("id", "=", w.linkId)
      .execute();
    expect(await observe(p, w.studentId)).toEqual({ levels: [], s0: 0, s2: 0 });
  });

  it("relationship ended → parent loses P0 and its consent no longer counts", async () => {
    const { org, staff, w } = await scene("AcRelEnd");
    const owner = ctxOf(org.orgId, org.ownerUserId, "owner");
    expect((await checkProcessing(appDb, owner, w.studentId, "M1_EDUCATION_RECORD")).allowed).toBe(true);
    await admin
      .updateTable("guardian_relationships")
      .set({ status: "ended", ends_on: new Date().toISOString().slice(0, 10) })
      .where("id", "=", w.relationshipId)
      .execute();
    expect(await observe(ctxOf(org.orgId, staff.parentUserId, "parent"), w.studentId)).toEqual({
      levels: [],
      s0: 0,
      s2: 0,
    });
    expect(await checkProcessing(appDb, owner, w.studentId, "M1_EDUCATION_RECORD")).toEqual({
      allowed: false,
      reason: "consent_missing",
    });
  });

  it("parent withdraws M1 → teacher keeps S0 but loses S2 in both layers; owner keeps S2; gate denies", async () => {
    const { org, w } = await scene("AcWithdraw");
    await insertConsent(admin, org.orgId, w.studentId, w.relationshipId, w.formVersionId, org.ownerUserId, {
      M1_EDUCATION_RECORD: "withdrawn",
    });
    const t = ctxOf(org.orgId, org.teacherAUserId, "teacher");
    expect(await observe(t, w.studentId)).toEqual({ levels: ["S0"], s0: 1, s2: 0 });
    expect((await observe(ctxOf(org.orgId, org.ownerUserId, "owner"), w.studentId)).s2).toBe(1);
    expect(await checkProcessing(appDb, t, w.studentId, "M1_EDUCATION_RECORD")).toEqual({
      allowed: false,
      reason: "consent_withdrawn",
    });
  });

  it("switching the active role changes the levels (same user, same child)", async () => {
    const { org, w } = await scene("AcRole");
    const m = await membershipOf(org.orgId, org.managerAUserId);
    await admin
      .insertInto("role_assignments")
      .values({
        id: uuidv7(),
        organization_id: org.orgId,
        membership_id: m,
        role: "teacher",
        branch_id: org.branchA,
        granted_by: null,
        revoked_at: null,
        revoked_by: null,
      })
      .execute();
    expect(
      (await observe(ctxOf(org.orgId, org.managerAUserId, "branch_manager"), w.studentId)).levels,
    ).toEqual(["S0", "S1", "S2", "S2F", "S3M"]);
    expect(await observe(ctxOf(org.orgId, org.managerAUserId, "teacher"), w.studentId)).toEqual({
      levels: [],
      s0: 0,
      s2: 0,
    });
    // A role the user does not hold gives nothing.
    expect(await observe(ctxOf(org.orgId, org.managerAUserId, "owner"), w.studentId)).toEqual({
      levels: [],
      s0: 0,
      s2: 0,
    });
  });

  it("switching to another organization (where the user is also owner) shows nothing of the first", async () => {
    const { org, w } = await scene("AcOrg");
    const other = await createOrg(admin, "AcOrgOther");
    await addMember(admin, other.orgId, org.ownerUserId, [{ role: "owner" }]);
    expect(await observe(ctxOf(other.orgId, org.ownerUserId, "owner"), w.studentId)).toEqual({
      levels: [],
      s0: 0,
      s2: 0,
    });
    expect(
      await checkProcessing(
        appDb,
        ctxOf(other.orgId, org.ownerUserId, "owner"),
        w.studentId,
        "M1_EDUCATION_RECORD",
      ),
    ).toEqual({
      allowed: false,
      reason: "unknown",
    });
  });
});

describe("processing checkpoint: permission + basis re-checked at every step", () => {
  const STAGES: ProcessingStage[] = [
    "before_execute",
    "before_external_send",
    "before_save_result",
    "before_publish",
  ];

  it("denied before the job is even created when the basis is missing", async () => {
    const { org, w } = await scene("CpEnqueue");
    const t = ctxOf(org.orgId, org.teacherAUserId, "teacher");
    await expect(
      openStudentProcessingCheckpoint(appDb, t, w.studentId, {
        level: "S2",
        purposes: ["M5_AI_PROCESSING"],
        stage: "before_enqueue",
      }),
    ).rejects.toBeInstanceOf(ConsentWithdrawnDuringJobError);
  });

  for (const [i, stage] of STAGES.entries()) {
    it(`assignment ended / consent withdrawn just before ${stage} → that step is blocked`, async () => {
      for (const change of ["assignment", "consent"] as const) {
        const { org, staff, w } = await scene(`Cp${i}${change}`);
        const t = ctxOf(org.orgId, org.teacherAUserId, "teacher");
        const cp = await openStudentProcessingCheckpoint(appDb, t, w.studentId, {
          level: "S2",
          purposes: ["M1_EDUCATION_RECORD"],
          stage: "before_enqueue",
        });
        const done: ProcessingStage[] = [];
        let error: unknown = null;
        for (const s of STAGES) {
          if (s === stage) {
            if (change === "assignment")
              await admin
                .updateTable("student_assignments")
                .set({ ends_on: "2026-01-01", end_reason_code: "manual" })
                .where("student_id", "=", w.studentId)
                .where("membership_id", "=", staff.teacherAMembershipId)
                .execute();
            else
              await insertConsent(
                admin,
                org.orgId,
                w.studentId,
                w.relationshipId,
                w.formVersionId,
                org.ownerUserId,
                {
                  M1_EDUCATION_RECORD: "withdrawn",
                },
              );
          }
          try {
            await cp.assertStillAllowed(s);
          } catch (e) {
            error = e;
            break;
          }
          done.push(s);
        }
        expect(done).toEqual(STAGES.slice(0, i));
        // A lost assignment is caught by the level check; a withdrawal by the level check for S2 (teacher) or the gate.
        expect(
          error instanceof StudentAccessLostError || error instanceof ConsentWithdrawnDuringJobError,
        ).toBe(true);
      }
    });
  }

  it("owner (keeps S2 after a withdrawal) is still stopped by the consent gate", async () => {
    const { org, w } = await scene("CpOwner");
    const owner = ctxOf(org.orgId, org.ownerUserId, "owner");
    const cp = await openStudentProcessingCheckpoint(appDb, owner, w.studentId, {
      level: "S2",
      purposes: ["M1_EDUCATION_RECORD"],
      stage: "before_enqueue",
    });
    await cp.assertStillAllowed("before_execute");
    await insertConsent(admin, org.orgId, w.studentId, w.relationshipId, w.formVersionId, org.ownerUserId, {
      M1_EDUCATION_RECORD: "withdrawn",
    });
    await expect(cp.assertStillAllowed("before_save_result")).rejects.toBeInstanceOf(
      ConsentWithdrawnDuringJobError,
    );
  });
});
