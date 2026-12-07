import { sql } from "kysely";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../src/db/context.ts";
import type { TenantContext } from "../../src/modules/authz/index.ts";
import { getMyChildren, listVerifiedChildrenOfCurrentParent } from "../../src/modules/students/index.ts";
import { fixedClock } from "../../src/shared/clock.ts";
import { dbAs } from "../support/db.ts";
import { addMember, createOrg, createUser, type OrgFixture } from "../support/fixtures.ts";
import {
  createStaff,
  createStudentWorld,
  insertStudent,
  type StaffFixture,
  type StudentWorld,
} from "../support/students-fixtures.ts";

// T114 (US6, TC-03, data layer): a parent sees ONLY P0 of children reached by a verified link of a verified, active
// relationship whose role covers the child's branch; pending/rejected/revoked links, restricted relationships and a
// parent role scoped to another branch give nothing; a person holding several roles, acting as parent, reads no
// S1/S2/S3 row directly from the database.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
const clock = fixedClock(new Date("2026-12-07T02:00:00Z"));
let org: OrgFixture;
let staff: StaffFixture;
let world: StudentWorld;

const parentCtx = (userId: string): TenantContext => ({
  userId,
  organizationId: org.orgId,
  activeRole: "parent",
  scopes: [{ kind: "branch", branchId: org.branchA }],
  requestId: "parent-iso",
  mfaVerified: false,
  lastAuthAt: new Date(),
});
const asParent = <T>(userId: string, fn: Parameters<typeof withDbContext<T>>[2]) =>
  withDbContext(appDb, { organizationId: org.orgId, userId, activeRole: "parent" }, fn);

async function linkedChild(
  membershipId: string,
  opts: { branchId?: string; link?: string; rel?: string } = {},
) {
  const sid = await insertStudent(admin, org, { ...(opts.branchId ? { branchId: opts.branchId } : {}) });
  const gid = uuidv7();
  await admin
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
  await admin
    .insertInto("guardian_relationships")
    .values({
      id: rid,
      organization_id: org.orgId,
      student_id: sid,
      guardian_id: gid,
      relation_type: "mother",
      has_consent_authority: true,
      verification_status: "verified",
      verified_by: org.ownerUserId,
      verified_at: new Date(),
      verification_method: "V1_IN_PERSON_ORIGINALS",
      recorded_by: org.ownerUserId,
    })
    .execute();
  const status = opts.link ?? "verified";
  await admin
    .insertInto("guardian_account_links")
    .values({
      id: uuidv7(),
      organization_id: org.orgId,
      relationship_id: rid,
      membership_id: membershipId,
      status: status === "verified" ? "verified" : "pending",
      verified_by: status === "verified" ? org.ownerUserId : null,
      verified_at: status === "verified" ? new Date() : null,
      created_by: org.ownerUserId,
    })
    .execute();
  if (status === "rejected" || status === "revoked")
    await admin
      .updateTable("guardian_account_links")
      .set(
        status === "revoked"
          ? { status: "revoked", revoked_at: new Date(), revoke_reason_code: "manual" }
          : { status: "rejected" },
      )
      .where("relationship_id", "=", rid)
      .execute();
  if (opts.rel === "restricted")
    await admin
      .updateTable("guardian_relationships")
      .set({ status: "restricted", restriction_reason_code: "court_order" })
      .where("id", "=", rid)
      .execute();
  return sid;
}

beforeAll(async () => {
  org = await createOrg(admin, "PhuHuynhIso");
  staff = await createStaff(admin, org, "PhuHuynhIso");
  world = await createStudentWorld(admin, org, staff); // verified link for staff.parentMembershipId
});
afterAll(async () => Promise.all([admin.destroy(), appDb.destroy()]));

describe("parent access (data layer)", () => {
  it("verified link → exactly P0 for that child; nothing for pending/rejected/revoked/restricted", async () => {
    const pending = await linkedChild(staff.parentMembershipId, { link: "pending" });
    const rejected = await linkedChild(staff.parentMembershipId, { link: "rejected" });
    const revoked = await linkedChild(staff.parentMembershipId, { link: "revoked" });
    const restricted = await linkedChild(staff.parentMembershipId, { rel: "restricted" });
    const levels = async (sid: string) =>
      (
        await asParent(staff.parentUserId, (trx) =>
          sql<{ l: string[] }>`select app_student_levels(${sid}::uuid) as l`.execute(trx),
        )
      ).rows[0]!.l;
    expect(await levels(world.studentId)).toEqual(["P0"]);
    for (const sid of [pending, rejected, revoked, restricted]) expect(await levels(sid)).toEqual([]);
    const seen = await asParent(staff.parentUserId, (trx) =>
      trx.selectFrom("students").select("id").execute(),
    );
    expect(seen.map((s) => s.id)).toEqual([world.studentId]);
    const page = await getMyChildren({ db: appDb, clock }, parentCtx(staff.parentUserId));
    expect(page.items.map((c) => c.studentId)).toEqual([world.studentId]);
    expect(page.pendingLinks).toBe(1);
    expect(
      (await listVerifiedChildrenOfCurrentParent({ db: appDb, clock }, parentCtx(staff.parentUserId))).map(
        (c) => c.studentId,
      ),
    ).toEqual([world.studentId]);
  });

  it("a parent role that does not cover the child's branch gives nothing", async () => {
    const user = await createUser(admin, "PhuHuynhIso-ph-b");
    const membership = await addMember(admin, org.orgId, user, [{ role: "parent", branchId: org.branchB }]);
    const sid = await linkedChild(membership, { branchId: org.branchA });
    const rows = await asParent(user, (trx) => trx.selectFrom("students").select("id").execute());
    expect(rows).toEqual([]);
    const page = await getMyChildren({ db: appDb, clock }, parentCtx(user));
    expect(page.items.map((c) => c.studentId)).not.toContain(sid);
  });

  it("a person with several roles, acting as parent, reads no S1/S2/S3 row directly", async () => {
    const user = await createUser(admin, "PhuHuynhIso-nhieu-vai");
    const membership = await addMember(admin, org.orgId, user, [
      { role: "specialist", branchId: org.branchA },
      { role: "parent", branchId: org.branchA },
    ]);
    const sid = await linkedChild(membership);
    await admin
      .insertInto("student_assignments")
      .values({
        id: uuidv7(),
        organization_id: org.orgId,
        student_id: sid,
        membership_id: membership,
        care_role: "lead_specialist",
        starts_on: "2025-09-01",
        assigned_by: org.ownerUserId,
      })
      .execute();
    await asParent(user, async (trx) => {
      expect((await trx.selectFrom("students").select("id").where("id", "=", sid).execute()).length).toBe(1);
      for (const table of [
        "student_details",
        "guardians",
        "enrollments",
        "development_profile_domains",
        "student_profile_items",
        "external_assessments",
        "external_assessment_contents",
        "student_documents",
        "consent_records",
      ] as const) {
        const n = await sql<{ n: number }>`select count(*)::int as n from ${sql.table(table)}`.execute(trx);
        expect(n.rows[0]!.n, table).toBe(0);
      }
    });
    // The same person acting as specialist (assigned) reads S1: the role switch grants it, never the parent role.
    const asSpecialist = await withDbContext(
      appDb,
      { organizationId: org.orgId, userId: user, activeRole: "specialist" },
      (trx) => trx.selectFrom("student_details").select("student_id").where("student_id", "=", sid).execute(),
    );
    expect(asSpecialist).toHaveLength(1);
  });
});
