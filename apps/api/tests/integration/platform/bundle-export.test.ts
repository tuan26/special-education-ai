import { sql } from "kysely";
import { Readable } from "node:stream";
import yauzl from "yauzl";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TenantContext } from "../../../src/modules/authz/index.ts";
import {
  registerBundleExporter,
  registerBundleJobs,
  requestBundleExport,
  TEST_ONLY_resetBundleExporters,
} from "../../../src/modules/platform/index.ts";
import { signIn } from "../../support/auth.ts";
import { dbAs } from "../../support/db.ts";
import { createOrg, type OrgFixture } from "../../support/fixtures.ts";
import { Browser, createTestApp, TEST_JOB_RING } from "../../support/http.ts";

// T032 — R2-14, FR-066, Constitution XIII: ZIP bundle built in a job, kept 24 h, downloadable only by the requester.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let org: OrgFixture;
let env: Awaited<ReturnType<typeof createTestApp>>;

const ctxOf = (userId: string, activeRole: TenantContext["activeRole"] = "owner"): TenantContext => ({
  userId,
  organizationId: org.orgId,
  activeRole,
  scopes: [{ kind: "org" }],
  requestId: "t-bundle",
  mfaVerified: true,
  lastAuthAt: env.clock.now(),
});
const deps = () => ({ db: appDb, clock: env.clock, jobs: { queue: env.queue, ring: TEST_JOB_RING } });
const meta = { ip: "127.0.0.1", requestId: "r-bundle" };

function unzip(buf: Buffer): Promise<Record<string, string>> {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(buf, { lazyEntries: true }, (err, zip) => {
      if (err || !zip) return reject(err);
      const out: Record<string, string> = {};
      zip.on("entry", (e: yauzl.Entry) => {
        zip.openReadStream(e, (e2, s) => {
          if (e2 || !s) return reject(e2);
          const parts: Buffer[] = [];
          s.on("data", (d: Buffer) => parts.push(d));
          s.on("end", () => {
            out[e.fileName] = Buffer.concat(parts).toString("utf8");
            zip.readEntry();
          });
        });
      });
      zip.on("end", () => resolve(out));
      zip.readEntry();
    });
  });
}

beforeAll(async () => {
  org = await createOrg(admin, "Bundle");
  env = await createTestApp(appDb);
  TEST_ONLY_resetBundleExporters();
  registerBundleJobs({ storage: env.storage, now: () => env.clock.now() });
  registerBundleExporter({
    key: "test.bundle",
    action: "export.audit_events",
    async *build(_trx, ctx, params) {
      yield {
        path: "student.json",
        content: Buffer.from(JSON.stringify({ params, by: ctx.userId, note: "GIẢ LẬP" })),
      };
      yield { path: "bang/ds.csv", content: Readable.from([Buffer.from("cot\n1\n")]) };
    },
  });
  registerBundleExporter({
    key: "test.evil",
    action: "export.audit_events",
    async *build() {
      yield { path: "../thoat.txt", content: Buffer.from("x") };
    },
  });
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("registerBundleExporter / requestBundleExport", () => {
  it("builds a ZIP in a job; only the requester downloads it; link 5 min; expires after 24 h", async () => {
    const owner = await signIn(admin, new Browser(env.app), env.clock, org.ownerUserId);
    const { id, status } = await requestBundleExport(
      deps(),
      ctxOf(org.ownerUserId),
      { exportKey: "test.bundle", params: { studentId: org.branchA } },
      meta,
    );
    expect(status).toBe("queued");
    expect(env.queue.sent.some((j) => j.name === "export.bundle")).toBe(true);
    await env.drain();
    const exp = await admin
      .selectFrom("data_exports")
      .selectAll()
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    expect(exp.status).toBe("ready");
    expect(exp.format).toBe("zip");
    const file = await admin
      .selectFrom("file_objects")
      .selectAll()
      .where("id", "=", exp.file_object_id!)
      .executeTakeFirstOrThrow();
    expect(file.purpose).toBe("student_bundle_export");
    expect(file.storage_key).toBe(`org/${org.orgId}/student_bundle_export/${file.id}`);
    expect(exp.expires_at!.getTime() - exp.completed_at!.getTime()).toBe(24 * 3600_000);

    const link = await owner.get(`/api/v1/exports/${id}/download`);
    expect(link.statusCode, link.body).toBe(302);
    const blob = await owner.get(link.headers.location as string);
    expect(blob.statusCode).toBe(200);
    expect(blob.headers["content-disposition"]).toMatch(/\.zip"$/);
    const entries = await unzip(blob.rawPayload);
    expect(Object.keys(entries).sort()).toEqual(["bang/ds.csv", "student.json"]);
    expect(JSON.parse(entries["student.json"]!).params.studentId).toBe(org.branchA);
    expect(
      (await admin.selectFrom("audit_events").select("action").where("target_id", "=", id).execute()).map(
        (r) => r.action,
      ),
    ).toEqual(expect.arrayContaining(["export.requested", "export.downloaded"]));

    const manager = await signIn(admin, new Browser(env.app), env.clock, org.managerAUserId);
    expect((await manager.get(`/api/v1/exports/${id}/download`)).statusCode).toBe(404);
    expect((await manager.get(`/api/v1/files/${file.id}/download`)).statusCode).toBe(404);
    expect((await manager.get(link.headers.location as string)).statusCode).toBe(404);

    env.clock.advance(24 * 3600_000 + 1000);
    // FR-086a (002 T200): export expiry is written and checked with the DATABASE clock, so 24 h pass in database time.
    await admin
      .updateTable("data_exports")
      .set({ expires_at: sql<Date>`now() - interval '1 second'` })
      .where("id", "=", id)
      .execute();
    const again = await signIn(admin, new Browser(env.app), env.clock, org.ownerUserId);
    expect((await again.get(`/api/v1/exports/${id}/download`)).statusCode).toBe(404);
    expect((await again.get(`/api/v1/files/${file.id}/download`)).statusCode).toBe(404);
  });

  it("refuses callers without the exporter's action, unknown keys, and unsafe paths inside the archive", async () => {
    await expect(
      requestBundleExport(
        deps(),
        ctxOf(org.teacherAUserId, "teacher"),
        { exportKey: "test.bundle", params: {} },
        meta,
      ),
    ).rejects.toThrow();
    await expect(
      requestBundleExport(deps(), ctxOf(org.ownerUserId), { exportKey: "nope.bundle", params: {} }, meta),
    ).rejects.toThrow();
    const { id } = await requestBundleExport(
      deps(),
      ctxOf(org.ownerUserId),
      { exportKey: "test.evil", params: {} },
      meta,
    );
    await env.drain().catch(() => undefined);
    const exp = await admin
      .selectFrom("data_exports")
      .selectAll()
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    expect(exp.status).toBe("failed");
    expect(exp.file_object_id).toBeNull();
  });

  it("a revoked role stops the job (fail closed)", async () => {
    const { id } = await requestBundleExport(
      deps(),
      ctxOf(org.managerAUserId, "branch_manager"),
      { exportKey: "test.bundle", params: {} },
      meta,
    );
    await admin
      .updateTable("role_assignments")
      .set({ revoked_at: new Date() })
      .where("organization_id", "=", org.orgId)
      .where("role", "=", "branch_manager")
      .execute();
    await env.drain();
    const exp = await admin
      .selectFrom("data_exports")
      .select(["status", "file_object_id"])
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    expect(exp.status).not.toBe("ready");
    expect(exp.file_object_id).toBeNull();
  });
});
