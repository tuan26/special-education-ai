import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../../src/db/context.ts";
import { canAccessSubject, type TenantContext } from "../../../src/modules/authz/index.ts";
import { checkProcessing } from "../../../src/modules/consent/index.ts";
import {
  BUNDLE_JOB,
  getFilePurpose,
  memoryFileStorage,
  memoryJobQueue,
  NORMALIZE_JOB,
  registeredJobNames,
  SCAN_JOB,
} from "../../../src/modules/platform/index.ts";
import { registerStudentsModule, studentsConsentDirectory } from "../../../src/modules/students/index.ts";
import { auditRefusedAccess } from "../../../src/modules/tenancy/index.ts";
import { NotFoundError } from "../../../src/shared/errors.ts";
import { registerFeature002, type StartupConfig } from "../../../src/startup.ts";
import { insertGuardianRelationship } from "../../support/consent-fixtures.ts";
import { dbAs } from "../../support/db.ts";
import { createOrg, type OrgFixture } from "../../support/fixtures.ts";
import { TEST_JOB_RING } from "../../support/http.ts";
import {
  createStaff,
  createStudentWorld,
  insertStudent,
  type StaffFixture,
  type StudentWorld,
} from "../../support/students-fixtures.ts";

// Wiring left open after Phase 2 waves A/B (implementation-status "Việc nối còn treo"): the API and worker entry
// points call registerFeature002, which registers the "student" SubjectAccessProvider, the REAL
// ConsentSubjectDirectory, the student_photo purpose (M3 checkpoint) and the files/bundle jobs. Synthetic data only.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let org: OrgFixture;
let staff: StaffFixture;
let w: StudentWorld;

const config: StartupConfig = {
  APP_ENV: "test",
  MALWARE_SCANNER: "fake",
  CLAMD_HOST: "127.0.0.1",
  CLAMD_PORT: 3310,
  CLAMD_MAX_CONCURRENCY: 1,
  CLAMD_TIMEOUT_MS: 5000,
};
const tctx = (userId: string, activeRole: TenantContext["activeRole"]): TenantContext => ({
  userId,
  organizationId: org.orgId,
  activeRole,
  scopes: [{ kind: "org" }],
  requestId: "startup-wiring",
  mfaVerified: true,
  lastAuthAt: new Date(),
});
const asCtx = <T>(ctx: TenantContext, fn: Parameters<typeof withDbContext<T>>[2]) =>
  withDbContext(
    appDb,
    { organizationId: ctx.organizationId, userId: ctx.userId, activeRole: ctx.activeRole },
    fn,
  );

beforeAll(async () => {
  org = await createOrg(admin, "Wiring");
  staff = await createStaff(admin, org, "Wiring");
  w = await createStudentWorld(admin, org, staff);
  registerFeature002({
    db: appDb,
    storage: memoryFileStorage(),
    queue: memoryJobQueue(),
    ring: TEST_JOB_RING,
    config,
    now: () => new Date(),
  });
});
afterAll(async () => Promise.all([admin.destroy(), appDb.destroy()]));

describe("registerFeature002 (API + worker startup)", () => {
  it("registers files.scan, files.normalize_image and export.bundle", () => {
    expect(registeredJobNames()).toEqual(expect.arrayContaining([SCAN_JOB, NORMALIZE_JOB, BUNDLE_JOB]));
  });

  it("registers the student SubjectAccessProvider (levels from the real rules)", async () => {
    const owner = tctx(org.ownerUserId, "owner");
    expect(await canAccessSubject(owner, "student", w.studentId, "student:S2")).toBe(true);
    expect(await canAccessSubject(owner, "student", w.studentId, "student:S3")).toBe(false); // no reason session
    const freeTeacher = tctx(staff.unassignedTeacherUserId, "teacher");
    expect(await canAccessSubject(freeTeacher, "student", w.studentId, "student:S0")).toBe(false);
  });

  it("registers the real ConsentSubjectDirectory: the gate answers instead of failing closed", async () => {
    const owner = tctx(org.ownerUserId, "owner");
    expect(await checkProcessing(appDb, owner, w.studentId, "M1_EDUCATION_RECORD")).toEqual({
      allowed: true,
      formVersionId: w.formVersionId,
    });
    // A child outside the caller's scope is "unknown" (no hint that it exists).
    const freeTeacher = tctx(staff.unassignedTeacherUserId, "teacher");
    expect(await checkProcessing(appDb, freeTeacher, w.studentId, "M1_EDUCATION_RECORD")).toEqual({
      allowed: false,
      reason: "unknown",
    });
  });

  it("registers student_photo: scanned, normalized, M3 checkpoint wired", () => {
    const rule = getFilePurpose("student_photo");
    expect(rule?.scan).toBe(true);
    expect(rule?.normalizeImages).toBe(true);
    expect(typeof rule?.openImageConsentCheckpoint).toBe("function");
    expect(rule?.contentTypes).not.toContain("application/pdf");
  });

  it("a second registration is a no-op; the fake scanner is refused outside development/test", () => {
    expect(() => registerStudentsModule({ db: appDb })).not.toThrow();
    for (const APP_ENV of ["staging", "production"] as const)
      expect(() =>
        registerFeature002({
          db: appDb,
          storage: null,
          queue: memoryJobQueue(),
          ring: TEST_JOB_RING,
          config: { ...config, APP_ENV },
          now: () => new Date(),
        }),
      ).toThrow(/fake/);
  });
});

describe("studentsConsentDirectory (real adapter)", () => {
  it("studentExistsInScope follows RLS (S0/P0) and the caller's organization", async () => {
    const owner = tctx(org.ownerUserId, "owner");
    const seen = await asCtx(owner, (trx) =>
      studentsConsentDirectory.studentExistsInScope(trx, owner, w.studentId),
    );
    expect(seen).toEqual({ branchId: org.branchA, isSynthetic: true });
    const freeTeacher = tctx(staff.unassignedTeacherUserId, "teacher");
    expect(
      await asCtx(freeTeacher, (trx) =>
        studentsConsentDirectory.studentExistsInScope(trx, freeTeacher, w.studentId),
      ),
    ).toBeNull();
    const other = await createOrg(admin, "WiringOther");
    const foreign = { ...owner, organizationId: other.orgId };
    expect(
      await asCtx(owner, (trx) => studentsConsentDirectory.studentExistsInScope(trx, foreign, w.studentId)),
    ).toBeNull();
  });

  it("relationshipCanConsent: active + authority + verified relationship OF THAT child only", async () => {
    const owner = tctx(org.ownerUserId, "owner");
    const can = (rel: string, sid: string) =>
      asCtx(owner, (trx) => studentsConsentDirectory.relationshipCanConsent(trx, owner, rel, sid));
    expect(await can(w.relationshipId, w.studentId)).toBe(true);
    const sibling = await insertStudent(admin, org, { label: "Wiring sibling" });
    expect(await can(w.relationshipId, sibling)).toBe(false);
    expect(
      await can(
        await insertGuardianRelationship(admin, org.orgId, sibling, org.ownerUserId, { verified: false }),
        sibling,
      ),
    ).toBe(false);
    expect(
      await can(
        await insertGuardianRelationship(admin, org.orgId, sibling, org.ownerUserId, { authority: false }),
        sibling,
      ),
    ).toBe(false);
    expect(
      await can(await insertGuardianRelationship(admin, org.orgId, sibling, org.ownerUserId), sibling),
    ).toBe(true);
    const freeTeacher = tctx(staff.unassignedTeacherUserId, "teacher");
    expect(
      await asCtx(freeTeacher, (trx) =>
        studentsConsentDirectory.relationshipCanConsent(trx, freeTeacher, w.relationshipId, w.studentId),
      ),
    ).toBe(false);
  });

  it("onPurposeWithdrawn (T075, D-35): applied through the definer function only with an open follow-up; deferred otherwise", async () => {
    const owner = tctx(org.ownerUserId, "owner");
    // No open withdrawal follow-up for the purpose: the definer function refuses, the result is "deferred" (never silent).
    await expect(
      asCtx(owner, (trx) =>
        studentsConsentDirectory.onPurposeWithdrawn(trx, owner, w.studentId, "M2_HEALTH_RECORD"),
      ),
    ).resolves.toBe("deferred");
    await admin
      .insertInto("data_subject_requests")
      .values({
        id: crypto.randomUUID(),
        organization_id: org.orgId,
        student_id: w.studentId,
        request_type: "withdrawal_followup",
        related_purpose_code: "M2_HEALTH_RECORD",
        requester_verified: true,
        channel: "system",
        received_on: "2026-12-02",
        due_on: "2026-12-30",
        created_by: org.ownerUserId,
      })
      .execute();
    await expect(
      asCtx(owner, (trx) =>
        studentsConsentDirectory.onPurposeWithdrawn(trx, owner, w.studentId, "M2_HEALTH_RECORD"),
      ),
    ).resolves.toBe("applied");
    const teacher = tctx(staff.unassignedTeacherUserId, "teacher");
    await expect(
      asCtx(teacher, (trx) =>
        studentsConsentDirectory.onPurposeWithdrawn(trx, teacher, w.studentId, "M2_HEALTH_RECORD"),
      ),
    ).resolves.toBe("deferred");
  });
});

describe("tenant routes onError: one access.denied per refusal", () => {
  const denials = () =>
    admin
      .selectFrom("audit_events")
      .select("id")
      .where("organization_id", "=", org.orgId)
      .where("action", "=", "access.denied")
      .where("request_id", "=", "wiring-onerror")
      .execute();
  const req = () =>
    ({
      tenant: tctx(org.ownerUserId, "owner"),
      method: "GET",
      routeOptions: { url: "/api/v1/students/:id" },
      ip: "10.0.0.1",
      id: "wiring-onerror",
    }) as never;

  it("skips errors flagged audited; still audits other 404/403", async () => {
    const hook = auditRefusedAccess({ db: appDb });
    const audited = Object.assign(NotFoundError(), { audited: true });
    await hook(req(), null, audited);
    expect(await denials()).toHaveLength(0);
    await hook(req(), null, NotFoundError());
    expect(await denials()).toHaveLength(1);
  });
});
