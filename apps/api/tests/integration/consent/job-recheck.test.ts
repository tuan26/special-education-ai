import type { OrgRole } from "@sea/contracts";
import sharp from "sharp";
import { uuidv7 } from "uuidv7";
import { z } from "zod";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TenantContext } from "../../../src/modules/authz/index.ts";
import {
  ConsentWithdrawnDuringJobError,
  openConsentCheckpoint,
  type PurposeCode,
} from "../../../src/modules/consent/index.ts";
import {
  enqueueTenantJob,
  fakeScanner,
  memoryFileStorage,
  memoryJobQueue,
  NORMALIZE_JOB,
  registerFileJobs,
  registerJob,
  type JobRunContext,
} from "../../../src/modules/platform/index.ts";
import { appendTimelineEvent, registerStudentsModule } from "../../../src/modules/students/index.ts";
import {
  insertConsent,
  insertFormVersion,
  insertGuardianRelationship,
} from "../../support/consent-fixtures.ts";
import { dbAs } from "../../support/db.ts";
import { createOrg, type OrgFixture } from "../../support/fixtures.ts";
import { sharedDbs, TEST_JOB_RING } from "../../support/http.ts";
import { assign, createStaff, insertStudent, type StaffFixture } from "../../support/students-fixtures.ts";

// T175 (TC-30, FR-017b, SC-016): background jobs re-check the consent gate. A queued job whose purpose was withdrawn
// never runs; a running job stops at its next checkpoint and writes nothing more for that purpose; nothing is cached
// (each check reads the database); tenant context, active role and the actor's per-child scope are re-checked when
// the job runs. Covered jobs: a sample job (below) and files.normalize_image for a child photo (M3). imports.apply is
// built by lane D (US7) and must use the same checkpoint (contracts/internal-interfaces.md §5). Synthetic data only.
const admin = dbAs("admin");
const { jobDb } = sharedDbs();
const queue = memoryJobQueue();
const storage = memoryFileStorage();
const drain = () => queue.drain({ db: jobDb, ring: TEST_JOB_RING });
let org: OrgFixture;
let staff: StaffFixture;
let form: string;

const SAMPLE_JOB = "test.consent_sample";
const outcomes: string[] = [];
let afterBlock: ((i: number) => Promise<void>) | null = null;
let onDecodeHeic: (() => Promise<void>) | null = null;

const tctx = (userId: string, activeRole: OrgRole): TenantContext => ({
  userId,
  organizationId: org.orgId,
  activeRole,
  scopes: [{ kind: "org" }],
  requestId: "job-recheck",
  mfaVerified: true,
  lastAuthAt: new Date(),
});
/** Context of a running job: only what the signed envelope carries (runJob re-checked it). */
const jobCtx = (job: JobRunContext): TenantContext => tctx(job.actor!.id, job.activeRole as OrgRole);

/** A child with one verified guardian (consent authority) and the given purposes granted. */
async function child(label: string, granted: PurposeCode[]) {
  const sid = await insertStudent(admin, org, { label });
  const rel = await insertGuardianRelationship(admin, org.orgId, sid, org.ownerUserId);
  const decide = (items: Record<string, "granted" | "withdrawn">, secondsAgo = 0) =>
    insertConsent(admin, org.orgId, sid, rel, form, org.ownerUserId, items, secondsAgo);
  await decide(Object.fromEntries(granted.map((p) => [p, "granted"])), 60);
  return { sid, decide, withdraw: (p: PurposeCode) => decide({ [p]: "withdrawn" }) };
}
const written = async (sid: string) =>
  (
    await admin
      .selectFrom("timeline_events")
      .select("id")
      .where("student_id", "=", sid)
      .where("event_type", "=", "student.milestone.recorded")
      .execute()
  ).length;
const gateDenials = (sid: string) =>
  admin
    .selectFrom("audit_events")
    .select(["action", "target_type", "target_id", "reason", "before", "after"])
    .where("organization_id", "=", org.orgId)
    .where("action", "=", "consent.gate.denied")
    .where("target_id", "=", sid)
    .execute();
const runSample = async (ctx: TenantContext, studentId: string, purposes: PurposeCode[], blocks = 3) => {
  outcomes.length = 0;
  await enqueueTenantJob(
    queue,
    TEST_JOB_RING,
    ctx,
    SAMPLE_JOB,
    { studentId, purposes, blocks },
    {
      idempotencyKey: uuidv7(),
    },
  );
  return drain();
};

beforeAll(async () => {
  org = await createOrg(admin, "JobRecheck");
  staff = await createStaff(admin, org, "JobRecheck");
  form = await insertFormVersion(admin, org.orgId, org.ownerUserId);
  // Worker wiring: real student access provider, ConsentSubjectDirectory and student_photo purpose on app_job.
  registerStudentsModule({ db: jobDb });
  registerFileJobs({
    storage,
    scanner: fakeScanner(),
    queue,
    ring: TEST_JOB_RING,
    appEnv: "test",
    decodeHeic: async () => {
      await onDecodeHeic?.();
      return { width: 2, height: 2, data: new Uint8ClampedArray(16).fill(120) };
    },
  });
  // Sample job: opens the checkpoint at start, re-checks before every block, writes one S2 event per block.
  registerJob({
    name: SAMPLE_JOB,
    tenantScoped: true,
    requireActiveRole: true,
    payload: z.object({
      studentId: z.uuid(),
      purposes: z.array(z.string()),
      blocks: z.number().int().min(1).max(10),
    }),
    async handler(job, p) {
      const ctx = jobCtx(job);
      try {
        const cp = await openConsentCheckpoint(jobDb, ctx, p.studentId, p.purposes as PurposeCode[]);
        for (let i = 0; i < p.blocks; i++) {
          if (i > 0) await cp.assertStillAllowed();
          await appendTimelineEvent(job.trx, ctx, {
            type: "student.milestone.recorded",
            studentId: p.studentId,
            occurredOn: "2026-12-01",
            source: "N3_TEACHER_OBSERVATION",
            refType: "milestone",
            refId: uuidv7(),
            domainCode: "COMMUNICATION",
          });
          await afterBlock?.(i);
        }
        outcomes.push("completed");
      } catch (e) {
        if (!(e instanceof ConsentWithdrawnDuringJobError)) throw e;
        outcomes.push(`stopped:${e.purpose}:${e.reason}`); // blocks already written are kept (other purposes' work)
      }
    },
  });
});
afterAll(() => admin.destroy());

describe("sample job (FR-017b)", () => {
  it("a queued job whose purpose was withdrawn before it ran does not run at all", async () => {
    const c = await child("Job queued", ["M1_EDUCATION_RECORD"]);
    const owner = tctx(org.ownerUserId, "owner");
    outcomes.length = 0;
    await enqueueTenantJob(
      queue,
      TEST_JOB_RING,
      owner,
      SAMPLE_JOB,
      { studentId: c.sid, purposes: ["M1_EDUCATION_RECORD"], blocks: 2 },
      {
        idempotencyKey: uuidv7(),
      },
    );
    await c.withdraw("M1_EDUCATION_RECORD"); // after enqueue, before the worker picks it up
    expect(await drain()).toEqual([{ status: "done" }]);
    expect(outcomes).toEqual(["stopped:M1_EDUCATION_RECORD:consent_withdrawn"]);
    expect(await written(c.sid)).toBe(0);
  });

  it("a running job stops at the next checkpoint after a withdrawal; nothing more is written (no cache)", async () => {
    const c = await child("Job running", ["M1_EDUCATION_RECORD"]);
    afterBlock = async (i) => {
      if (i === 0) await c.withdraw("M1_EDUCATION_RECORD"); // concurrent withdrawal, committed while the job runs
    };
    try {
      await runSample(tctx(org.ownerUserId, "owner"), c.sid, ["M1_EDUCATION_RECORD"], 3);
    } finally {
      afterBlock = null;
    }
    expect(outcomes).toEqual(["stopped:M1_EDUCATION_RECORD:consent_withdrawn"]);
    expect(await written(c.sid)).toBe(1);
    // Audit: consent.gate.denied for the child, codes only — no child data.
    const ev = await gateDenials(c.sid);
    expect(ev.length).toBeGreaterThanOrEqual(1);
    for (const e of ev) {
      expect(e).toMatchObject({
        target_type: "student",
        reason: "M1_EDUCATION_RECORD:consent_withdrawn:job",
      });
      expect(e.before ?? null).toBeNull();
      expect(e.after ?? null).toBeNull();
    }
  });

  it("each check reads the current state: a new grant after a withdrawal is honoured by the next job", async () => {
    const c = await child("Job regrant", ["M1_EDUCATION_RECORD"]);
    await c.withdraw("M1_EDUCATION_RECORD");
    await runSample(tctx(org.ownerUserId, "owner"), c.sid, ["M1_EDUCATION_RECORD"], 1);
    expect(outcomes).toEqual(["stopped:M1_EDUCATION_RECORD:consent_withdrawn"]);
    await c.decide({ M1_EDUCATION_RECORD: "granted" }); // the guardian grants again (newer record)
    await runSample(tctx(org.ownerUserId, "owner"), c.sid, ["M1_EDUCATION_RECORD"], 1);
    expect(outcomes).toEqual(["completed"]);
    expect(await written(c.sid)).toBe(1);
  });

  it("M5 (sample AI job) always stops in 002: no AI consent recorded", async () => {
    const c = await child("Job AI", ["M1_EDUCATION_RECORD", "M2_HEALTH_RECORD", "M3_CHILD_PHOTO"]);
    await runSample(tctx(org.ownerUserId, "owner"), c.sid, ["M5_AI_PROCESSING"], 1);
    expect(outcomes).toEqual(["stopped:M5_AI_PROCESSING:consent_missing"]);
    expect(await written(c.sid)).toBe(0);
  });
});

describe("context, active role and per-child scope are re-checked when the job runs", () => {
  it("actor's signed role revoked after enqueue → job rejected (role_revoked), nothing written", async () => {
    const c = await child("Job role", ["M1_EDUCATION_RECORD"]);
    const managerCtx = tctx(org.managerAUserId, "branch_manager");
    outcomes.length = 0;
    await enqueueTenantJob(
      queue,
      TEST_JOB_RING,
      managerCtx,
      SAMPLE_JOB,
      { studentId: c.sid, purposes: ["M1_EDUCATION_RECORD"], blocks: 1 },
      {
        idempotencyKey: uuidv7(),
      },
    );
    const m = await admin
      .selectFrom("memberships")
      .select("id")
      .where("organization_id", "=", org.orgId)
      .where("user_id", "=", org.managerAUserId)
      .executeTakeFirstOrThrow();
    await admin
      .updateTable("role_assignments")
      .set({ revoked_at: new Date() })
      .where("membership_id", "=", m.id)
      .where("role", "=", "branch_manager")
      .execute();
    expect(await drain()).toEqual([{ status: "rejected", reason: "role_revoked" }]);
    expect(outcomes).toEqual([]);
    expect(await written(c.sid)).toBe(0);
  });

  it("teacher whose assignment ended after enqueue → the checkpoint denies (scope read now, not at enqueue)", async () => {
    const c = await child("Job teacher", ["M1_EDUCATION_RECORD"]);
    const assignment = await assign(admin, org, c.sid, staff.teacherAMembershipId, "lead_teacher");
    const teacher = tctx(org.teacherAUserId, "teacher");
    await runSample(teacher, c.sid, ["M1_EDUCATION_RECORD"], 1);
    expect(outcomes).toEqual(["completed"]);
    outcomes.length = 0;
    await enqueueTenantJob(
      queue,
      TEST_JOB_RING,
      teacher,
      SAMPLE_JOB,
      { studentId: c.sid, purposes: ["M1_EDUCATION_RECORD"], blocks: 1 },
      {
        idempotencyKey: uuidv7(),
      },
    );
    await admin
      .updateTable("student_assignments")
      .set({ ends_on: "2026-01-01", end_reason_code: "manual" })
      .where("id", "=", assignment)
      .execute();
    expect(await drain()).toEqual([{ status: "done" }]);
    expect(outcomes).toEqual(["stopped:M1_EDUCATION_RECORD:unknown"]);
    expect(await written(c.sid)).toBe(1);
  });
});

describe("files.normalize_image for a child photo (M3, real student_photo purpose)", () => {
  async function pendingPhoto(sid: string, contentType: "image/jpeg" | "image/heic") {
    const id = uuidv7();
    const key = `org/${org.orgId}/quarantine/${id}`;
    const bytes =
      contentType === "image/jpeg"
        ? await sharp({ create: { width: 4, height: 4, channels: 3, background: "#336699" } })
            .withMetadata({ exif: { IFD0: { Copyright: "GIA LAP" } } })
            .jpeg()
            .toBuffer()
        : Buffer.from("....ftypheic GIA LAP");
    await storage.put(key, bytes);
    await admin
      .insertInto("file_objects")
      .values({
        id,
        organization_id: org.orgId,
        storage_key: key,
        purpose: "student_photo",
        content_type: contentType,
        size_bytes: bytes.length,
        sha256: Buffer.alloc(32, 7),
        created_by: org.ownerUserId,
        scan_status: "pending",
        scanned_at: new Date(), // clean verdict recorded by files.scan
        quarantined: true,
      })
      .execute();
    await admin.updateTable("students").set({ photo_file_id: id }).where("id", "=", sid).execute();
    await enqueueTenantJob(
      queue,
      TEST_JOB_RING,
      tctx(org.ownerUserId, "owner"),
      NORMALIZE_JOB,
      { fileId: id },
      {
        idempotencyKey: `${NORMALIZE_JOB}:${id}`,
      },
    );
    return { id, key };
  }
  const fileRow = (id: string) =>
    admin
      .selectFrom("file_objects")
      .select(["scan_status", "quarantined", "storage_key"])
      .where("id", "=", id)
      .executeTakeFirstOrThrow();

  it("M3 granted → re-encoded and released (clean, out of quarantine)", async () => {
    const c = await child("Photo ok", ["M3_CHILD_PHOTO"]);
    const f = await pendingPhoto(c.sid, "image/jpeg");
    expect(await drain()).toEqual([{ status: "done" }]);
    expect(await fileRow(f.id)).toMatchObject({ scan_status: "clean", quarantined: false });
  });

  it("M3 withdrawn while queued → stopped at start: failed, quarantined content removed", async () => {
    const c = await child("Photo queued", ["M3_CHILD_PHOTO"]);
    const f = await pendingPhoto(c.sid, "image/jpeg");
    await c.withdraw("M3_CHILD_PHOTO");
    expect(await drain()).toEqual([{ status: "done" }]);
    expect(await fileRow(f.id)).toMatchObject({ scan_status: "failed", quarantined: true });
    expect(await storage.get(f.key)).toBeNull();
    expect((await gateDenials(c.sid)).map((e) => e.reason)).toContain("M3_CHILD_PHOTO:consent_withdrawn:job");
  });

  it("M3 withdrawn during processing → re-check before the write stops it; nothing readable is written", async () => {
    const c = await child("Photo running", ["M3_CHILD_PHOTO"]);
    const f = await pendingPhoto(c.sid, "image/heic");
    onDecodeHeic = () => c.withdraw("M3_CHILD_PHOTO").then(() => undefined);
    try {
      expect(await drain()).toEqual([{ status: "done" }]);
    } finally {
      onDecodeHeic = null;
    }
    const row = await fileRow(f.id);
    expect(row).toMatchObject({ scan_status: "failed", quarantined: true, storage_key: f.key });
    expect(await storage.get(f.key)).toBeNull();
    expect(await storage.get(`org/${org.orgId}/student_photo/${f.id}`)).toBeNull();
  });
});
