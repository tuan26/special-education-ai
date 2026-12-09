import { sql } from "kysely";
import { Readable } from "node:stream";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../src/db/context.ts";
import type { TenantContext } from "../../src/modules/authz/index.ts";
import {
  checkFileAccess,
  fileDownloadLink,
  readFileContent,
  readFileContentTx,
  readSignedFile,
  registerBundleExporter,
  requestBundleExport,
  storeUpload,
} from "../../src/modules/platform/index.ts";
import { AppError } from "../../src/shared/errors.ts";
import { registerFeature002, type StartupConfig } from "../../src/startup.ts";
import { insertConsent } from "../support/consent-fixtures.ts";
import { dbAs } from "../support/db.ts";
import { createOrg, type OrgFixture } from "../support/fixtures.ts";
import { createTestApp, TEST_JOB_RING } from "../support/http.ts";
import {
  createStaff,
  createStudentWorld,
  type StaffFixture,
  type StudentWorld,
} from "../support/students-fixtures.ts";

// Founder 2026-12-04 (file security + ZIP export), with the REAL startup wiring (registerFeature002: student_photo
// purpose with its RLS + M3 rule, files.scan/normalize_image, export.bundle). Gaps not already covered by
// student-files.test (type sniffing, size, EICAR, scanner error/timeout/refused) and email-file-access.test
// (tampered/expired links). All data synthetic (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
const SIGNING = "test-file-signing-key-0123456789abcdef";
const SECRET_NAME = "Nguyen Thi Bi Mat GIA LAP";
const config: StartupConfig = {
  APP_ENV: "test",
  MALWARE_SCANNER: "fake",
  CLAMD_HOST: "127.0.0.1",
  CLAMD_PORT: 3310,
  CLAMD_MAX_CONCURRENCY: 1,
  CLAMD_TIMEOUT_MS: 2000,
};
let env: Awaited<ReturnType<typeof createTestApp>>;
let org: OrgFixture;
let other: OrgFixture;
let staff: StaffFixture;
let w: StudentWorld;

const ctxOf = (o: OrgFixture, userId: string, activeRole: TenantContext["activeRole"]): TenantContext => ({
  userId,
  organizationId: o.orgId,
  activeRole,
  scopes: [{ kind: "org" }],
  requestId: "file-lifecycle",
  mfaVerified: true,
  lastAuthAt: env.clock.now(),
});
const deps = () => ({
  db: appDb,
  clock: env.clock,
  jobs: { queue: env.queue, ring: TEST_JOB_RING },
  files: { storage: env.storage, signingKey: SIGNING },
});
const meta = { ip: "127.0.0.1", requestId: "r-file-lifecycle" };
const status = async (p: Promise<unknown>) => {
  try {
    await p;
    return "ok";
  } catch (e) {
    return e instanceof AppError ? `${e.status}:${e.code}` : String(e);
  }
};
const fileRow = (id: string) =>
  admin.selectFrom("file_objects").selectAll().where("id", "=", id).executeTakeFirstOrThrow();

/** Uploads a synthetic PNG as the child's photo and links it, like the profile flow will. */
async function uploadPhoto(): Promise<string> {
  const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#3366ff" } })
    .png()
    .toBuffer();
  const ref = await storeUpload(deps(), ctxOf(org, org.ownerUserId, "owner"), {
    purpose: "student_photo",
    bytes: png,
  });
  await admin.updateTable("students").set({ photo_file_id: ref.id }).where("id", "=", w.studentId).execute();
  return ref.id;
}

beforeAll(async () => {
  org = await createOrg(admin, "FileLife");
  other = await createOrg(admin, "FileLifeOther");
  staff = await createStaff(admin, org, "FileLife");
  w = await createStudentWorld(admin, org, staff);
  env = await createTestApp(appDb);
  registerFeature002({
    db: appDb,
    storage: env.storage,
    queue: env.queue,
    ring: TEST_JOB_RING,
    config,
    now: () => env.clock.now(),
  });
  registerBundleExporter({
    key: "test.child_bundle",
    action: "export.audit_events",
    async *build(_trx, _ctx, params) {
      yield { path: "hoso.json", content: Buffer.from(JSON.stringify({ name: SECRET_NAME, ...params })) };
      yield { path: "ghichu.txt", content: Readable.from([Buffer.from("GIA LAP\n")]) };
    },
  });
});
afterAll(async () => Promise.all([admin.destroy(), appDb.destroy()]));

describe("student_photo with the real wiring", () => {
  it("not yet scanned → never enters the business flow (no link, no content, no job read)", async () => {
    const id = await uploadPhoto();
    const owner = ctxOf(org, org.ownerUserId, "owner");
    expect((await fileRow(id)).scan_status).toBe("pending");
    expect(await status(fileDownloadLink(deps(), owner, id, meta))).toBe("409:file_not_ready");
    expect(await status(readFileContent(deps(), owner, id))).toBe("409:file_not_ready");
    expect(
      await status(
        withDbContext(
          appDb,
          { organizationId: org.orgId, userId: org.ownerUserId, activeRole: "owner" },
          (trx) => readFileContentTx(trx, env.storage, id),
        ),
      ),
    ).toBe("409:file_not_ready");
    // Direct storage access is not an API path: the quarantine key is never exposed, and a forged token fails.
    const r = await fileRow(id);
    expect(r.storage_key).toMatch(/quarantine/);
    expect(
      await status(readSignedFile(deps(), owner, `${Buffer.from(r.storage_key).toString("base64url")}.x`)),
    ).toBe("404:not_found");
    await env.drain();
    expect((await fileRow(id)).scan_status).toBe("clean");
  });

  it("assignment ended after upload → the teacher loses the link AND an already issued signed link", async () => {
    const id = await uploadPhoto();
    await env.drain();
    const teacher = ctxOf(org, org.teacherAUserId, "teacher");
    const token = await fileDownloadLink(deps(), teacher, id, meta);
    expect((await readSignedFile(deps(), teacher, token)).data.length).toBeGreaterThan(0);
    await admin
      .updateTable("student_assignments")
      .set({ ends_on: "2026-01-01", end_reason_code: "manual" })
      .where("student_id", "=", w.studentId)
      .where("membership_id", "=", staff.teacherAMembershipId)
      .execute();
    expect(await status(fileDownloadLink(deps(), teacher, id, meta))).toBe("404:not_found");
    expect(await status(readSignedFile(deps(), teacher, token))).toBe("404:not_found");
    // Another organization: same answer as an unknown id, even with a valid token of the first organization.
    const outsider = ctxOf(other, other.ownerUserId, "owner");
    expect(await status(fileDownloadLink(deps(), outsider, id, meta))).toBe("404:not_found");
    expect(await status(readSignedFile(deps(), outsider, token))).toBe("404:not_found");
  });

  it("M3 consent withdrawn after upload → nobody (owner included) gets the photo; re-grant restores it", async () => {
    const id = await uploadPhoto();
    await env.drain();
    const owner = ctxOf(org, org.ownerUserId, "owner");
    const token = await fileDownloadLink(deps(), owner, id, meta);
    await insertConsent(admin, org.orgId, w.studentId, w.relationshipId, w.formVersionId, org.ownerUserId, {
      M3_CHILD_PHOTO: "withdrawn",
    });
    expect(await checkFileAccess(deps(), owner, id)).toBeNull();
    expect(await status(readSignedFile(deps(), owner, token))).toBe("404:not_found");
    expect(await status(readFileContent(deps(), owner, id))).toBe("404:not_found");
    await new Promise((r) => setTimeout(r, 5));
    await insertConsent(admin, org.orgId, w.studentId, w.relationshipId, w.formVersionId, org.ownerUserId, {
      M3_CHILD_PHOTO: "granted",
    });
    expect(await checkFileAccess(deps(), owner, id)).not.toBeNull();
  });

  it("M3 withdrawn while the file is still in the pipeline → normalization stops, nothing readable", async () => {
    const id = await uploadPhoto();
    await new Promise((r) => setTimeout(r, 5));
    await insertConsent(admin, org.orgId, w.studentId, w.relationshipId, w.formVersionId, org.ownerUserId, {
      M3_CHILD_PHOTO: "withdrawn",
    });
    await env.drain().catch(() => undefined);
    const r = await fileRow(id);
    expect(r.scan_status === "clean" && !r.quarantined).toBe(false);
    expect(await status(readFileContent(deps(), ctxOf(org, org.ownerUserId, "owner"), id))).not.toBe("ok");
  });
});

describe("ZIP export: permission at creation AND at download", () => {
  it("creation refused without the action; download re-checked: role switch / expiry stop delivery; audit holds no content", async () => {
    await expect(
      requestBundleExport(
        deps(),
        ctxOf(org, org.teacherAUserId, "teacher"),
        { exportKey: "test.child_bundle", params: {} },
        meta,
      ),
    ).rejects.toThrow();
    const owner = ctxOf(org, org.ownerUserId, "owner");
    const { id } = await requestBundleExport(
      deps(),
      owner,
      { exportKey: "test.child_bundle", params: { studentId: w.studentId } },
      meta,
    );
    await env.drain();
    const exp = await admin
      .selectFrom("data_exports")
      .selectAll()
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    expect(exp.status).toBe("ready");
    const fileId = exp.file_object_id!;
    const token = await fileDownloadLink(deps(), owner, fileId, meta);
    expect((await readSignedFile(deps(), owner, token)).contentType).toBe("application/zip");

    // Same person, active role without the export action → neither a new link nor the issued one. Since T193
    // (FR-065a) the requester is told why: 409 export_scope_changed, audited export.scope_changed.
    const demoted = { ...owner, activeRole: "teacher" as const };
    await expect(checkFileAccess(deps(), demoted, fileId)).rejects.toMatchObject({
      code: "export_scope_changed",
    });
    expect(await status(readSignedFile(deps(), demoted, token))).toBe("409:export_scope_changed");
    // A colleague / another organization never.
    expect(
      await checkFileAccess(deps(), ctxOf(org, org.managerAUserId, "branch_manager"), fileId),
    ).toBeNull();
    expect(await status(readSignedFile(deps(), ctxOf(other, org.ownerUserId, "owner"), token))).toBe(
      "404:not_found",
    );

    // No content, names or parameters of the export in the audit trail or the notification.
    const audit = await admin
      .selectFrom("audit_events")
      .select(["action", "reason", "before", "after"])
      .where("organization_id", "=", org.orgId)
      .execute();
    const dump = JSON.stringify(audit);
    expect(dump).not.toContain(SECRET_NAME);
    expect(dump).not.toContain(w.studentId);
    expect(audit.find((a) => a.action === "export.requested")?.reason).toBe("test.child_bundle:zip");

    env.clock.advance(24 * 3600_000 + 1000);
    // FR-086a (002 T200): export expiry is written and checked with the DATABASE clock, so 24 h pass in database time.
    await admin
      .updateTable("data_exports")
      .set({ expires_at: sql<Date>`now() - interval '1 second'` })
      .where("file_object_id", "=", fileId)
      .execute();
    expect(await checkFileAccess(deps(), owner, fileId)).toBeNull();
    expect(await status(fileDownloadLink(deps(), owner, fileId, meta))).toBe("404:not_found");
  });
});
