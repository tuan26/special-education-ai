import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerBundleJobs } from "../../../src/modules/platform/index.ts";
import { registerStudentExporters } from "../../../src/modules/students/index.ts";
import { signIn, switchTo } from "../../support/auth.ts";
import { insertConsent } from "../../support/consent-fixtures.ts";
import { dbAs } from "../../support/db.ts";
import { addMember, createUser } from "../../support/fixtures.ts";
import { Browser } from "../../support/http.ts";
import { createStudentWorld, insertStudent, type StudentWorld } from "../../support/students-fixtures.ts";
import { us1World, type Us1World } from "../../support/us1.ts";

// 002 T193 (FR-065a, founder D-39): permission re-checked at the 4 stages of EVERY export type — request, job, link
// issue, actual download — against a scope stamp taken at request time. When the requester's current permission no
// longer covers the stamp (role lost, branch changed, branch assignment ended, child out of scope, consent withdrawn
// affecting the content) the export is refused with 409 export_scope_changed, audited `export.scope_changed`, and the
// file is never trimmed: a change that does not affect the content leaves the same file downloadable.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let n = 0;

type Kind = { exportKey: string; branchId?: string } | { bundle: string };

async function manager(branches: string[], extra: { role: "teacher"; branchId: string }[] = []) {
  const userId = await createUser(admin, `Lj${++n}`);
  const membershipId = await addMember(admin, w.org.orgId, userId, [
    ...branches.map((b) => ({ role: "branch_manager" as const, branchId: b })),
    ...extra,
  ]);
  const b = await signIn(admin, new Browser(w.env.app), w.env.clock, userId);
  if (extra.length || branches.length > 1)
    expect((await switchTo(b, w.org.orgId, "branch_manager")).statusCode).toBe(200);
  return { userId, membershipId, b };
}
async function owner() {
  const userId = await createUser(admin, `LjO${++n}`);
  const membershipId = await addMember(admin, w.org.orgId, userId, [{ role: "owner" }]);
  const b = await signIn(admin, new Browser(w.env.app), w.env.clock, userId);
  return { userId, membershipId, b };
}

async function request(b: Browser, kind: Kind): Promise<string> {
  const res =
    "bundle" in kind
      ? await b.post(`/api/v1/students/${kind.bundle}/full-export`, { reasonCode: "guardian_access_request" })
      : await b.post("/api/v1/exports", { format: "csv", ...kind });
  expect(res.statusCode, res.body).toBe(201);
  return res.json().id as string;
}
const statusOf = async (id: string) =>
  admin
    .selectFrom("data_exports")
    .select(["status", "error_code", "scope_stamp"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
/** Ready export + a blob link issued BEFORE the change (to prove the actual download is re-checked too). */
async function ready(b: Browser, kind: Kind) {
  const id = await request(b, kind);
  await w.env.drain();
  expect((await statusOf(id)).status).toBe("ready");
  const link = await b.get(`/api/v1/exports/${id}/download`);
  expect(link.statusCode, link.body).toBe(302);
  return { id, blob: link.headers.location as string };
}
const scopeAudits = async (id: string) =>
  admin
    .selectFrom("audit_events")
    .select(["reason", "outcome", "actor_user_id"])
    .where("organization_id", "=", w.org.orgId)
    .where("action", "=", "export.scope_changed")
    .where("target_id", "=", id)
    .orderBy("seq")
    .execute();

async function expectRefused(b: Browser, e: { id: string; blob: string }, why: string) {
  const link = await b.get(`/api/v1/exports/${e.id}/download`);
  expect(link.statusCode, link.body).toBe(409);
  expect(link.json()).toMatchObject({ code: "export_scope_changed" });
  const blob = await b.get(e.blob);
  expect(blob.statusCode).toBe(409);
  expect(blob.body).not.toContain("Mã học sinh");
  expect(blob.body).not.toContain("PK");
  const audits = await scopeAudits(e.id);
  expect(audits.map((a) => a.reason)).toEqual([`link:${why}`, `download:${why}`]);
  for (const a of audits) expect(a.outcome).toBe("denied");
}
async function expectSameFile(b: Browser, e: { id: string; blob: string }) {
  const first = await b.get(e.blob);
  expect(first.statusCode).toBe(200);
  const again = await b.get(`/api/v1/exports/${e.id}/download`);
  expect(again.statusCode, again.body).toBe(302);
  const second = await b.get(again.headers.location as string);
  expect(second.statusCode).toBe(200);
  expect(second.rawPayload.equals(first.rawPayload)).toBe(true); // never trimmed
  expect(await scopeAudits(e.id)).toEqual([]);
}

const revokeRole = (membershipId: string, role: string, branchId?: string) => {
  let q = admin
    .updateTable("role_assignments")
    .set({ revoked_at: new Date() })
    .where("membership_id", "=", membershipId)
    .where("role", "=", role as never);
  if (branchId) q = q.where("branch_id", "=", branchId);
  return q.execute();
};
const moveChild = (studentId: string, branchId: string) =>
  admin.updateTable("students").set({ current_branch_id: branchId }).where("id", "=", studentId).execute();
const withdraw = (sw: StudentWorld, purpose: "M1_EDUCATION_RECORD" | "M2_HEALTH_RECORD") =>
  insertConsent(admin, w.org.orgId, sw.studentId, sw.relationshipId, sw.formVersionId, w.org.ownerUserId, {
    [purpose]: "withdrawn",
  });

beforeAll(async () => {
  w = await us1World(admin, appDb, "PhamViXuat");
  registerBundleJobs({ storage: w.env.storage, now: () => w.env.clock.now() });
  registerStudentExporters({ storage: w.env.storage, now: () => w.env.clock.now() });
  await insertStudent(admin, w.org, { branchId: w.org.branchB, label: "Ở CN B" });
}, 120_000);
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("scope stamp at request (stage 1)", () => {
  it("records requester, role, scope, branch filter; the job adds children with the levels used", async () => {
    const m = await manager([w.org.branchA, w.org.branchB]);
    const sid = await insertStudent(admin, w.org);
    const id = await request(m.b, { exportKey: "students.list", branchId: w.org.branchA });
    expect((await statusOf(id)).scope_stamp).toEqual({
      v: 1,
      requestedBy: m.userId,
      role: "branch_manager",
      scope: [w.org.branchA],
      branchId: w.org.branchA,
      exportKey: "students.list",
    });
    await w.env.drain();
    const stamp = (await statusOf(id)).scope_stamp as { subjects: { id: string; levels: string[] }[] };
    expect(stamp.subjects).toContainEqual({ id: sid, levels: ["S0", "S1"] });
    const whole = await request(m.b, { exportKey: "audit_events" });
    expect((await statusOf(whole)).scope_stamp).toMatchObject({
      scope: [w.org.branchA, w.org.branchB].sort(),
    });
    // Data layer: the stamp is write-once (cannot be widened to pass the check).
    await expect(
      admin
        .updateTable("data_exports")
        .set({ scope_stamp: JSON.stringify({ ...stamp, scope: "org" }) })
        .where("id", "=", id)
        .execute(),
    ).rejects.toThrow(/write-once/);
    await expect(
      admin
        .updateTable("data_exports")
        .set({ scope_stamp: JSON.stringify({ ...stamp, subjects: [] }) })
        .where("id", "=", id)
        .execute(),
    ).rejects.toThrow(/write-once/);
  });
});

describe("role lost (every type)", () => {
  const kinds = (sid: string): [string, Kind][] => [
    ["audit_events (001)", { exportKey: "audit_events" }],
    ["students.list", { exportKey: "students.list" }],
    ["students.list per branch", { exportKey: "students.list", branchId: w.org.branchA }],
    ["students.pseudonymized", { exportKey: "students.pseudonymized" }],
    ["students.full_bundle", { bundle: sid }],
  ];
  it("branch manager loses the role and acts as teacher → 409 at link and download, audited", async () => {
    const sid = await insertStudent(admin, w.org);
    for (const [label, kind] of kinds(sid)) {
      const m = await manager([w.org.branchA], [{ role: "teacher", branchId: w.org.branchA }]);
      const e = await ready(m.b, kind);
      await revokeRole(m.membershipId, "branch_manager");
      // Still acting with the revoked role: the whole tenant context is refused (001 rule).
      expect((await m.b.get(`/api/v1/exports/${e.id}/download`)).statusCode, label).toBe(403);
      expect((await switchTo(m.b, w.org.orgId, "teacher")).statusCode, label).toBe(200);
      await expectRefused(m.b, e, "role_switched");
    }
  });

  it("owner role lost (org_admin, 001) → refused; job stage: role lost before the job → failed, audited", async () => {
    const o = await owner();
    const e = await ready(o.b, { exportKey: "org_admin" });
    const queued = await request(o.b, { exportKey: "org_admin" });
    await admin
      .insertInto("role_assignments")
      .values({
        id: uuidv7(),
        organization_id: w.org.orgId,
        membership_id: o.membershipId,
        role: "teacher",
        branch_id: w.org.branchA,
        granted_by: null,
        revoked_at: null,
        revoked_by: null,
      })
      .execute();
    await revokeRole(o.membershipId, "owner");
    await w.env.drain();
    expect(await statusOf(queued)).toMatchObject({ status: "failed", error_code: "export_scope_changed" });
    expect((await scopeAudits(queued)).map((a) => a.reason)).toEqual(["job:role_lost"]);
    expect((await switchTo(o.b, w.org.orgId, "teacher")).statusCode).toBe(200);
    await expectRefused(o.b, e, "role_switched");
  });
});

describe("branch changed / branch assignment ended", () => {
  it("manager moved from branch A to B: audit_events and whole-scope student list refused", async () => {
    for (const exportKey of ["audit_events", "students.list"]) {
      const m = await manager([w.org.branchA]);
      const e = await ready(m.b, { exportKey });
      await revokeRole(m.membershipId, "branch_manager", w.org.branchA);
      await admin
        .insertInto("role_assignments")
        .values({
          id: uuidv7(),
          organization_id: w.org.orgId,
          membership_id: m.membershipId,
          role: "branch_manager",
          branch_id: w.org.branchB,
          granted_by: null,
          revoked_at: null,
          revoked_by: null,
        })
        .execute();
      await expectRefused(m.b, e, "scope_narrowed");
    }
  });

  it("manager of A+B loses B: whole-scope exports refused; a per-branch export of A stays the same file", async () => {
    const m = await manager([w.org.branchA, w.org.branchB]);
    const whole = await ready(m.b, { exportKey: "students.list" });
    const audit = await ready(m.b, { exportKey: "audit_events" });
    const pseudo = await ready(m.b, { exportKey: "students.pseudonymized" });
    const onlyA = await ready(m.b, { exportKey: "students.list", branchId: w.org.branchA });
    const onlyB = await ready(m.b, { exportKey: "students.list", branchId: w.org.branchB });
    await revokeRole(m.membershipId, "branch_manager", w.org.branchB);
    await expectRefused(m.b, whole, "scope_narrowed");
    await expectRefused(m.b, audit, "scope_narrowed");
    await expectRefused(m.b, pseudo, "scope_narrowed");
    await expectRefused(m.b, onlyB, "branch_out_of_scope");
    await expectSameFile(m.b, onlyA);
  });

  it("a child of the file moved out of the manager's scope: list, per-branch, pseudonymized, bundle refused", async () => {
    const m = await manager([w.org.branchA]);
    const sid = await insertStudent(admin, w.org);
    const kinds: Kind[] = [
      { exportKey: "students.list" },
      { exportKey: "students.list", branchId: w.org.branchA },
      { exportKey: "students.pseudonymized" },
      { exportKey: "students.enrollments" },
      { bundle: sid },
    ];
    const exports = [];
    for (const k of kinds) exports.push(await ready(m.b, k));
    const auditExport = await ready(m.b, { exportKey: "audit_events" });
    await moveChild(sid, w.org.branchB);
    for (const e of exports) await expectRefused(m.b, e, "subjects");
    // 001 audit export does not depend on children: unchanged.
    await expectSameFile(m.b, auditExport);
  });

  it("job stage: the child left the scope before the job → bundle fails closed; list builds from current data", async () => {
    const m = await manager([w.org.branchA]);
    const sid = await insertStudent(admin, w.org);
    const bundle = await request(m.b, { bundle: sid });
    await moveChild(sid, w.org.branchB);
    await w.env.drain();
    expect(await statusOf(bundle)).toMatchObject({ status: "failed", error_code: "export_scope_changed" });
    expect((await scopeAudits(bundle)).map((a) => a.reason)).toEqual(["job:subjects"]);
  });
});

describe("consent withdrawn (only when it affects the content)", () => {
  it("M1 withdrawn: profile, pseudonymized and bundle refused for the manager; S0–S1 lists unchanged", async () => {
    const sw = await createStudentWorld(admin, w.org, w.staff);
    const m = await manager([w.org.branchA]);
    const profile = await ready(m.b, { exportKey: "students.profile" });
    const pseudo = await ready(m.b, { exportKey: "students.pseudonymized" });
    const bundle = await ready(m.b, { bundle: sw.studentId });
    const list = await ready(m.b, { exportKey: "students.list" });
    const consents = await ready(m.b, { exportKey: "students.consents" });
    await withdraw(sw, "M1_EDUCATION_RECORD");
    await expectRefused(m.b, profile, "subjects");
    await expectRefused(m.b, pseudo, "subjects");
    await expectRefused(m.b, bundle, "subjects");
    await expectSameFile(m.b, list);
    await expectSameFile(m.b, consents);
  });

  it("owner keeps the data after a withdrawal (FR-018c), so the owner's export stays the same file", async () => {
    const sw = await createStudentWorld(admin, w.org, w.staff);
    const o = await owner();
    const profile = await ready(o.b, { exportKey: "students.profile" });
    await withdraw(sw, "M1_EDUCATION_RECORD");
    await expectSameFile(o.b, profile);
  });
});
