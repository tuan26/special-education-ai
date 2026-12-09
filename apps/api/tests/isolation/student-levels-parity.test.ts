import { sql } from "kysely";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../src/db/context.ts";
import type { TenantContext } from "../../src/modules/authz/index.ts";
import {
  assertStudentLevel,
  getStudentLevels,
  studentSubjectAccessProvider,
} from "../../src/modules/students/access/assert.ts";
import { type AccessLevel, computeStudentLevels } from "../../src/modules/students/access/levels.ts";
import { dbAs } from "../support/db.ts";
import { addMember, createOrg, createUser, type OrgFixture } from "../support/fixtures.ts";
import { assign, insertStudent } from "../support/students-fixtures.ts";
import {
  ALL_RELATIONS,
  CHILD_CONDITIONS,
  RELATION_ROLE,
  SESSION_CAPABLE,
  factsOf,
  type ChildCondition,
  type RelationKey,
  type Scenario,
} from "../support/student-levels-scenarios.ts";

// T010 (R2-02, TC-05/TC-21/TC-27): the T009 scenario set run through the REAL SQL `app_student_levels` /
// `app_student_base_levels` and through `computeStudentLevels`, compared cell by cell. A third column checks the
// production path (facts loaded by `app_student_access_facts` → computeStudentLevels). All data synthetic.
const admin = dbAs("admin");
const appUser = dbAs("app_user");
let org: OrgFixture;
const users = {} as Record<RelationKey, { userId: string; membershipId: string }>;
const children = new Map<string, string>(); // condition key → student id

async function membershipOf(userId: string): Promise<string> {
  return (
    await admin
      .selectFrom("memberships")
      .select("id")
      .where("organization_id", "=", org.orgId)
      .where("user_id", "=", userId)
      .executeTakeFirstOrThrow()
  ).id;
}

type OrgRoleName = "owner" | "branch_manager" | "specialist" | "teacher" | "parent" | "admin_staff";
async function staff(key: RelationKey, role: OrgRoleName, branchId?: string) {
  const userId = await createUser(admin, `par-${key}`);
  const membershipId = await addMember(admin, org.orgId, userId, [{ role, branchId }]);
  users[key] = { userId, membershipId };
}

async function guardianRel(
  studentId: string,
  opts: { authority: boolean; status?: "active" | "restricted" | "ended"; verified?: boolean },
): Promise<string> {
  const gid = uuidv7();
  await admin
    .insertInto("guardians")
    .values({
      id: gid,
      organization_id: org.orgId,
      full_name: "Người giám hộ (GIẢ LẬP)",
      name_search: "nguoi giam ho (gia lap)",
      phone_e164: `+849${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
      created_by: org.ownerUserId,
    })
    .execute();
  const rid = uuidv7();
  const verified = opts.verified ?? true;
  await admin
    .insertInto("guardian_relationships")
    .values({
      id: rid,
      organization_id: org.orgId,
      student_id: studentId,
      guardian_id: gid,
      relation_type: "other_caregiver",
      has_consent_authority: opts.authority,
      status: opts.status ?? "active",
      restriction_reason_code: opts.status === "restricted" ? "court_order" : null,
      ends_on: opts.status === "ended" ? "2026-01-01" : null,
      starts_on: "2025-01-01",
      verification_status: verified ? "verified" : "unverified",
      verified_by: verified ? org.ownerUserId : null,
      verified_at: verified ? new Date() : null,
      verification_method: verified ? "V1_IN_PERSON_ORIGINALS" : null,
      recorded_by: org.ownerUserId,
    })
    .execute();
  return rid;
}

async function consentRecord(
  studentId: string,
  rel: string,
  kind: "decision" | "withdrawal",
  items: Record<string, "granted" | "refused" | "withdrawn">,
  minutesAgo: number,
  formVersionId: string,
) {
  if (Object.keys(items).length === 0) return;
  const id = uuidv7();
  await admin
    .insertInto("consent_records")
    .values({
      id,
      organization_id: org.orgId,
      student_id: studentId,
      guardian_relationship_id: rel,
      kind,
      form_version_id: formVersionId,
      method: "paper_signed",
      signed_on: "2025-09-01",
      recorded_by: org.ownerUserId,
      created_at: new Date(Date.now() - minutesAgo * 60_000),
    })
    .execute();
  await admin
    .insertInto("consent_record_items")
    .values(
      Object.entries(items).map(([code, decision]) => ({
        record_id: id,
        organization_id: org.orgId,
        purpose_code: code,
        purpose_version: 1,
        decision,
      })),
    )
    .execute();
}

const PURPOSE = { M1: "M1_EDUCATION_RECORD", M2: "M2_HEALTH_RECORD" } as const;

async function buildChild(c: ChildCondition, formVersionId: string, mergeTarget: string): Promise<string> {
  const sid = await insertStudent(admin, org, {
    label: `Parity ${c.key}`,
    status: c.status === "merged" ? "active" : c.status,
  });
  if (c.status === "merged")
    await admin
      .updateTable("students")
      .set({ enrollment_status: "merged", merged_into_id: mergeTarget })
      .where("id", "=", sid)
      .execute();
  // Assignments (effective, ended, future).
  await assign(admin, org, sid, users.sp_lead.membershipId, "lead_specialist");
  await assign(admin, org, sid, users.t_lead.membershipId, "lead_teacher");
  await assign(admin, org, sid, users.t_assigned.membershipId, "teacher");
  for (const k of [
    "sp_consult",
    "sp_consult_deactivated",
    "sp_consult_role_revoked",
    "sp_consult_other_branch",
  ] as const)
    await assign(admin, org, sid, users[k].membershipId, "consulting_specialist");
  const ended = await assign(
    admin,
    org,
    sid,
    users.sp_assignment_ended.membershipId,
    "consulting_specialist",
  );
  await admin
    .updateTable("student_assignments")
    .set({ ends_on: sql`current_date - 1`, end_reason_code: "manual" })
    .where("id", "=", ended)
    .execute();
  const future = await assign(
    admin,
    org,
    sid,
    users.sp_assignment_future.membershipId,
    "consulting_specialist",
  );
  await admin
    .updateTable("student_assignments")
    .set({ starts_on: sql`current_date + 3` })
    .where("id", "=", future)
    .execute();

  // Consent: guardian A decides; A withdraws; guardian B refuses (conflict).
  const gA = await guardianRel(sid, { authority: true });
  const gB = await guardianRel(sid, { authority: true });
  const first: Record<string, "granted" | "refused"> = {};
  const withdraw: Record<string, "withdrawn"> = {};
  const second: Record<string, "refused"> = {};
  for (const p of ["M1", "M2"] as const) {
    const st = c.consent[p];
    if (st === "granted" || st === "withdrawn" || st === "conflict") first[PURPOSE[p]] = "granted";
    if (st === "refused") first[PURPOSE[p]] = "refused";
    if (st === "withdrawn") withdraw[PURPOSE[p]] = "withdrawn";
    if (st === "conflict") second[PURPOSE[p]] = "refused";
  }
  await consentRecord(sid, gA, "decision", first, 3, formVersionId);
  await consentRecord(sid, gA, "withdrawal", withdraw, 2, formVersionId);
  await consentRecord(sid, gB, "decision", second, 1, formVersionId);
  if (c.handler)
    for (const p of ["M1", "M2"] as const)
      if (c.consent[p] === "withdrawn" || c.consent[p] === "conflict")
        await admin
          .insertInto("data_subject_requests")
          .values({
            id: uuidv7(),
            organization_id: org.orgId,
            student_id: sid,
            request_type: "withdrawal_followup",
            requester_relationship_id: null,
            related_purpose_code: PURPOSE[p],
            channel: "system",
            received_on: "2026-11-01",
            due_on: "2026-12-01",
            assignee_user_id: users[c.handler].userId,
            created_by: org.ownerUserId,
          })
          .execute();

  // Parent relationships/links, including states the triggers would normally prevent (defence in depth).
  await admin.transaction().execute(async (trx) => {
    await sql`set local session_replication_role = replica`.execute(trx);
    const parents: [
      RelationKey,
      { status?: "active" | "restricted" | "ended"; verified?: boolean },
      string,
    ][] = [
      ["parent_ok", {}, "verified"],
      ["parent_pending", {}, "pending"],
      ["parent_rejected", {}, "rejected"],
      ["parent_revoked", {}, "revoked"],
      ["parent_rel_restricted", { status: "restricted" }, "verified"],
      ["parent_rel_ended", { status: "ended" }, "verified"],
      ["parent_rel_unverified", { verified: false }, "verified"],
    ];
    for (const [k, rel, linkStatus] of parents) {
      const gid = uuidv7();
      await trx
        .insertInto("guardians")
        .values({
          id: gid,
          organization_id: org.orgId,
          full_name: "Phụ huynh (GIẢ LẬP)",
          name_search: "phu huynh (gia lap)",
          phone_e164: `+849${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
          created_by: org.ownerUserId,
        })
        .execute();
      const rid = uuidv7();
      const verified = rel.verified ?? true;
      await trx
        .insertInto("guardian_relationships")
        .values({
          id: rid,
          organization_id: org.orgId,
          student_id: sid,
          guardian_id: gid,
          relation_type: "father",
          has_consent_authority: false,
          status: rel.status ?? "active",
          restriction_reason_code: rel.status === "restricted" ? "court_order" : null,
          starts_on: "2025-01-01",
          ends_on: rel.status === "ended" ? "2026-01-01" : null,
          verification_status: verified ? "verified" : "unverified",
          verified_by: verified ? org.ownerUserId : null,
          verified_at: verified ? new Date() : null,
          verification_method: verified ? "V1_IN_PERSON_ORIGINALS" : null,
          recorded_by: org.ownerUserId,
        })
        .execute();
      await trx
        .insertInto("guardian_account_links")
        .values({
          id: uuidv7(),
          organization_id: org.orgId,
          relationship_id: rid,
          membership_id: users[k].membershipId,
          status: linkStatus as "verified",
          created_by: org.ownerUserId,
          verified_by: linkStatus === "verified" ? org.ownerUserId : null,
          verified_at: linkStatus === "verified" ? new Date() : null,
          revoked_at: linkStatus === "revoked" ? new Date() : null,
          revoked_by: linkStatus === "revoked" ? org.ownerUserId : null,
          revoke_reason_code: linkStatus === "revoked" ? "manual" : null,
        })
        .execute();
    }
  });
  return sid;
}

beforeAll(async () => {
  org = await createOrg(admin, "Parity");
  users.owner = { userId: org.ownerUserId, membershipId: await membershipOf(org.ownerUserId) };
  users.owner_no_role = users.owner;
  users.bm_in = { userId: org.managerAUserId, membershipId: await membershipOf(org.managerAUserId) };
  users.t_lead = { userId: org.teacherAUserId, membershipId: await membershipOf(org.teacherAUserId) };
  await staff("bm_out", "branch_manager", org.branchB);
  for (const k of [
    "sp_lead",
    "sp_consult",
    "sp_none",
    "sp_assignment_ended",
    "sp_assignment_future",
  ] as const)
    await staff(k, "specialist", org.branchA);
  await staff("sp_consult_deactivated", "specialist", org.branchA);
  await admin
    .updateTable("memberships")
    .set({ status: "deactivated", deactivated_at: new Date() })
    .where("id", "=", users.sp_consult_deactivated.membershipId)
    .execute();
  await staff("sp_consult_role_revoked", "specialist", org.branchA);
  await admin
    .updateTable("role_assignments")
    .set({ revoked_at: new Date() })
    .where("membership_id", "=", users.sp_consult_role_revoked.membershipId)
    .execute();
  await staff("sp_consult_other_branch", "specialist", org.branchB);
  await staff("t_assigned", "teacher", org.branchA);
  await staff("t_none", "teacher", org.branchA);
  users.forged_owner = users.t_none;
  await staff("hc_in", "admin_staff", org.branchA);
  await staff("hc_out", "admin_staff", org.branchB);
  for (const k of [
    "parent_ok",
    "parent_pending",
    "parent_rejected",
    "parent_revoked",
    "parent_rel_restricted",
    "parent_rel_ended",
    "parent_rel_unverified",
  ] as const)
    await staff(k, "parent", org.branchA);

  await admin
    .insertInto("org_data_controls")
    .values({ organization_id: org.orgId, reason: "Mặc định giả lập (GIẢ LẬP)" })
    .onConflict((oc) => oc.column("organization_id").doNothing())
    .execute();
  const formVersionId = uuidv7();
  await admin
    .insertInto("consent_form_versions")
    .values({
      id: formVersionId,
      organization_id: org.orgId,
      version_label: `MAU-PAR-${formVersionId.slice(-6)}`,
      body_text: "MẪU — CHƯA DUYỆT PHÁP LÝ (GIẢ LẬP)",
      purpose_versions: JSON.stringify([{ code: "M1_EDUCATION_RECORD", version: 1 }]),
      effective_from: "2025-01-01",
      created_by: org.ownerUserId,
    })
    .execute();
  const mergeTarget = await insertStudent(admin, org, { label: "Parity merge target" });
  for (const c of CHILD_CONDITIONS) children.set(c.key, await buildChild(c, formVersionId, mergeTarget));
}, 120_000);
afterAll(async () => Promise.all([admin.destroy(), appUser.destroy()]));

async function setSession(userId: string, studentId: string | null, role: string | null) {
  await admin
    .updateTable("sensitive_access_sessions")
    .set({ ended_at: new Date(), end_reason: "left" })
    .where("user_id", "=", userId)
    .where("ended_at", "is", null)
    .execute();
  if (!studentId) return;
  await admin
    .insertInto("sensitive_access_sessions")
    .values({
      id: uuidv7(),
      organization_id: org.orgId,
      user_id: userId,
      student_id: studentId,
      active_role: (role ?? "owner") as "owner",
      reason_code: "verify_record",
      note: "Kiểm tra parity giả lập",
      started_at: new Date(Date.now() - 1000),
      expires_at: new Date(Date.now() + 25 * 60_000),
    })
    .execute();
}

const sorted = (s: Iterable<string>) => [...s].sort().join(",");

describe("app_student_levels ↔ computeStudentLevels parity (T010)", () => {
  for (const c of CHILD_CONDITIONS) {
    it(`every relation × session for child "${c.key}" matches cell by cell`, async () => {
      const sid = children.get(c.key)!;
      const mismatches: string[] = [];
      let compared = 0;
      for (const relation of ALL_RELATIONS) {
        for (const session of [false, true]) {
          if (session && !SESSION_CAPABLE(relation)) continue; // no session row can exist (CHECK active_role)
          const s: Scenario = { relation, child: c, session };
          const u = users[relation];
          const role = RELATION_ROLE[relation];
          await setSession(u.userId, session ? sid : null, role);
          const dbCtx = { organizationId: org.orgId, userId: u.userId, activeRole: role };
          const { levels, base } = await withDbContext(appUser, dbCtx, async (trx) => {
            const r = await sql<{ levels: string[]; base: string[] }>`
              select app_student_levels(${sid}::uuid) as levels, app_student_base_levels(${sid}::uuid) as base`.execute(
              trx,
            );
            return r.rows[0]!;
          });
          const ts = computeStudentLevels(factsOf(s));
          const tsBase = computeStudentLevels(factsOf(s), { applyConsent: false });
          const tenant = {
            userId: u.userId,
            organizationId: org.orgId,
            activeRole: role,
            scopes: [],
            requestId: "parity",
            mfaVerified: true,
            lastAuthAt: new Date(),
          } as unknown as TenantContext;
          const loaded = await getStudentLevels(appUser, tenant, sid);
          compared++;
          if (
            sorted(levels) !== sorted(ts) ||
            sorted(base) !== sorted(tsBase) ||
            sorted(loaded) !== sorted(ts)
          )
            mismatches.push(
              `${relation} session=${session}: sql=[${levels}] ts=[${[...ts]}] loaded=[${[...loaded] as AccessLevel[]}] sqlBase=[${base}] tsBase=[${[...tsBase]}]`,
            );
          if (session) await setSession(u.userId, null, null);
        }
      }
      expect(compared).toBeGreaterThan(30);
      expect(mismatches).toEqual([]);
    });
  }
});

describe('assertStudentLevel / SubjectAccessProvider "student" (T028, FR-022, FR-025)', () => {
  const tenantOf = (k: RelationKey): TenantContext =>
    ({
      userId: users[k].userId,
      organizationId: org.orgId,
      activeRole: RELATION_ROLE[k],
      scopes: [],
      requestId: "assert-level",
      mfaVerified: true,
      lastAuthAt: new Date(),
    }) as unknown as TenantContext;

  it("passes when the level is held; otherwise 404 (like a missing child) + audit access.denied on the child", async () => {
    const sid = children.get("status-active")!;
    await expect(assertStudentLevel(appUser, tenantOf("t_lead"), sid, "S2")).resolves.toBeUndefined();
    const err = await assertStudentLevel(appUser, tenantOf("t_lead"), sid, "S1").catch((e: unknown) => e);
    expect(err).toMatchObject({ status: 404, code: "not_found", audited: true });
    const missing = await assertStudentLevel(appUser, tenantOf("t_lead"), uuidv7(), "S0").catch(
      (e: unknown) => e,
    );
    expect(missing).toMatchObject({ status: 404, code: "not_found" });
    const audit = await admin
      .selectFrom("audit_events")
      .select(["action", "outcome", "reason", "target_type", "actor_user_id"])
      .where("target_id", "=", sid)
      .execute();
    expect(audit).toEqual([
      {
        action: "access.denied",
        outcome: "denied",
        reason: "student_level:S1",
        target_type: "student",
        actor_user_id: users.t_lead.userId,
      },
    ]);
  });

  it("losing the assignment takes effect on the very next check (no cache, SC-004)", async () => {
    const sid = children.get("status-paused")!;
    await expect(assertStudentLevel(appUser, tenantOf("t_assigned"), sid, "S2")).resolves.toBeUndefined();
    await admin
      .updateTable("student_assignments")
      .set({ ends_on: sql`current_date`, end_reason_code: "manual" })
      .where("student_id", "=", sid)
      .where("membership_id", "=", users.t_assigned.membershipId)
      .execute();
    await expect(assertStudentLevel(appUser, tenantOf("t_assigned"), sid, "S2")).rejects.toMatchObject({
      status: 404,
    });
  });

  it('provider answers "student:<level>" actions and denies anything else', async () => {
    const sid = children.get("status-active")!;
    const p = studentSubjectAccessProvider(appUser);
    expect(p.subjectType).toBe("student");
    expect(await p.canAccess(tenantOf("sp_lead"), sid, "student:S3")).toBe(true);
    expect(await p.canAccess(tenantOf("sp_consult"), sid, "student:S3")).toBe(false);
    expect(await p.canAccess(tenantOf("parent_ok"), sid, "student:P0")).toBe(true);
    expect(await p.canAccess(tenantOf("parent_ok"), sid, "student:S0")).toBe(false);
    expect(await p.canAccess(tenantOf("owner"), sid, "profile.read")).toBe(false);
    expect(await p.canAccess(tenantOf("owner"), "not-a-uuid", "student:S0")).toBe(false);
  });
});
