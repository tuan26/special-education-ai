import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import type { TenantContext } from "../../src/modules/authz/index.ts";
import {
  createPgBoss,
  ensureQueue,
  enqueuePlatformJob,
  enqueueTenantJob,
  type Envelope,
  type JobKeyRing,
  type JobQueue,
  pgBossQueue,
  registerJob,
  resetJobRegistry,
  runJob,
  signEnvelope,
} from "../../src/modules/platform/index.ts";
import { TEST_PASSWORDS } from "../support/db-info.ts";
import { dbAs, poolConfig } from "../support/db.ts";
import { addMember, createOrg, createUser, type OrgFixture } from "../support/fixtures.ts";

// T015: TC-42 → TC-44 (job part), TC-58, R-12.
const admin = dbAs("admin");
const appJob = dbAs("app_job");
const ring: JobKeyRing = { current: "v1", keys: { v1: "test-job-signing-key-0123456789abcdef" } };
let a: OrgFixture;
let b: OrgFixture;
let seen: { org: string | null; branches: string[] }[];

class MemoryQueue implements JobQueue {
  sent: Envelope[] = [];
  async send(_name: string, data: Envelope) {
    this.sent.push(data);
    return String(this.sent.length);
  }
}

const ctxFor = (org: OrgFixture, userId: string): TenantContext => ({
  userId,
  organizationId: org.orgId,
  activeRole: "owner",
  scopes: [{ kind: "org" }],
  requestId: "r",
  mfaVerified: true,
  lastAuthAt: new Date(),
});

beforeAll(async () => {
  a = await createOrg(admin, "JobA");
  b = await createOrg(admin, "JobB");
});
beforeEach(() => {
  seen = [];
  resetJobRegistry();
  registerJob({
    name: "test.list_branches",
    tenantScoped: true,
    payload: z.object({ note: z.string() }),
    async handler(ctx) {
      const rows = await ctx.trx.selectFrom("branches").select("organization_id").execute();
      seen.push({ org: ctx.organizationId, branches: rows.map((r) => r.organization_id) });
    },
  });
  registerJob({
    name: "test.platform",
    tenantScoped: false,
    payload: z.object({}),
    systemActors: ["system:test"],
    async handler() {},
  });
});
afterAll(async () => Promise.all([admin.destroy(), appJob.destroy()]));

describe("tenant jobs", () => {
  it("runs with the creator's tenant context and only sees that tenant", async () => {
    const q = new MemoryQueue();
    await enqueueTenantJob(
      q,
      ring,
      ctxFor(a, a.ownerUserId),
      "test.list_branches",
      { note: "x" },
      { idempotencyKey: "k1" },
    );
    expect(await runJob({ db: appJob, ring }, q.sent[0])).toEqual({ status: "done" });
    expect(seen[0]!.org).toBe(a.orgId);
    expect(seen[0]!.branches.every((o) => o === a.orgId)).toBe(true);
  });

  it("rejects a payload whose organization was changed — even to an org the actor also belongs to (TC-58)", async () => {
    await addMember(admin, b.orgId, a.ownerUserId, [{ role: "teacher", branchId: b.branchA }]);
    const q = new MemoryQueue();
    await enqueueTenantJob(
      q,
      ring,
      ctxFor(a, a.ownerUserId),
      "test.list_branches",
      { note: "x" },
      { idempotencyKey: "k2" },
    );
    const forged = { ...q.sent[0]!, organizationId: b.orgId };
    expect(await runJob({ db: appJob, ring }, forged)).toEqual({
      status: "rejected",
      reason: "bad_signature",
    });
    expect(seen).toHaveLength(0);
  });

  it("rejects tampered payload, removed actor, unknown key id (TC-44, TC-58)", async () => {
    const q = new MemoryQueue();
    await enqueueTenantJob(
      q,
      ring,
      ctxFor(a, a.ownerUserId),
      "test.list_branches",
      { note: "x" },
      { idempotencyKey: "k3" },
    );
    const env = q.sent[0]!;
    expect((await runJob({ db: appJob, ring }, { ...env, payload: { note: "changed" } })).status).toBe(
      "rejected",
    );
    expect(await runJob({ db: appJob, ring }, { ...env, actor: null })).toEqual({
      status: "rejected",
      reason: "bad_signature",
    });
    expect(await runJob({ db: appJob, ring }, { ...env, kid: "v9" })).toEqual({
      status: "rejected",
      reason: "bad_signature",
    });
    expect(seen).toHaveLength(0);
  });

  it("rejects a correctly signed tenant job that lacks organization or actor (TC-42)", async () => {
    const noOrg = {
      name: "test.list_branches",
      organizationId: null,
      actor: { kind: "user" as const, id: a.ownerUserId },
      idempotencyKey: "k4",
      payload: { note: "x" },
    };
    expect(await runJob({ db: appJob, ring }, { v: 1, ...noOrg, ...signEnvelope(ring, noOrg) })).toEqual({
      status: "rejected",
      reason: "missing_context",
    });
    const noActor = { ...noOrg, organizationId: a.orgId, actor: null };
    expect(await runJob({ db: appJob, ring }, { v: 1, ...noActor, ...signEnvelope(ring, noActor) })).toEqual({
      status: "rejected",
      reason: "missing_actor",
    });
  });

  it("skips jobs for a suspended organization and for an actor who lost membership (TC-43)", async () => {
    const userC = await createUser(admin, "jobc");
    await addMember(admin, a.orgId, userC, [{ role: "owner" }]);
    const q = new MemoryQueue();
    await enqueueTenantJob(
      q,
      ring,
      ctxFor(a, userC),
      "test.list_branches",
      { note: "x" },
      { idempotencyKey: "k5" },
    );
    await admin
      .updateTable("memberships")
      .set({ status: "deactivated" })
      .where("user_id", "=", userC)
      .execute();
    expect(await runJob({ db: appJob, ring }, q.sent[0])).toEqual({
      status: "rejected",
      reason: "actor_inactive",
    });

    const q2 = new MemoryQueue();
    await enqueueTenantJob(
      q2,
      ring,
      ctxFor(b, b.ownerUserId),
      "test.list_branches",
      { note: "x" },
      { idempotencyKey: "k6" },
    );
    await admin.updateTable("organizations").set({ status: "suspended" }).where("id", "=", b.orgId).execute();
    expect(await runJob({ db: appJob, ring }, q2.sent[0])).toEqual({
      status: "rejected",
      reason: "org_inactive",
    });
    expect(seen).toHaveLength(0);
  });

  it("platform jobs require an allow-listed system actor and no organization", async () => {
    const q = new MemoryQueue();
    await expect(
      enqueuePlatformJob(q, ring, "system:other", "test.platform", {}, { idempotencyKey: "p1" }),
    ).rejects.toThrow(/not allowed/);
    await enqueuePlatformJob(q, ring, "system:test", "test.platform", {}, { idempotencyKey: "p2" });
    expect(await runJob({ db: appJob, ring }, q.sent[0])).toEqual({ status: "done" });
  });
});

describe("pg-boss adapter with the unprivileged app_job role", () => {
  it("creates a queue, deduplicates by idempotency key and returns the signed envelope", async () => {
    const cfg = poolConfig("app_job");
    const boss = createPgBoss({
      host: cfg.host!,
      port: cfg.port!,
      database: cfg.database!,
      user: "app_job",
      password: TEST_PASSWORDS.appJob,
    });
    boss.on("error", () => undefined);
    await boss.start();
    try {
      await ensureQueue(boss, "test.list_branches");
      const q = pgBossQueue(boss);
      const first = await enqueueTenantJob(
        q,
        ring,
        ctxFor(a, a.ownerUserId),
        "test.list_branches",
        { note: "x" },
        { idempotencyKey: "dup" },
      );
      const second = await enqueueTenantJob(
        q,
        ring,
        ctxFor(a, a.ownerUserId),
        "test.list_branches",
        { note: "x" },
        { idempotencyKey: "dup" },
      );
      expect(first.deduplicated).toBe(false);
      expect(second.deduplicated).toBe(true);
      const [job] = await boss.fetch("test.list_branches");
      expect(await runJob({ db: appJob, ring }, job!.data)).toEqual({ status: "done" });
    } finally {
      await boss.stop({ graceful: false });
    }
  });
});
