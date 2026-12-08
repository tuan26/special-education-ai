import type { OrgRole } from "@sea/contracts";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../../src/db/context.ts";
import { registerBundleJobs } from "../../../src/modules/platform/index.ts";
import { registerStudentExporters } from "../../../src/modules/students/index.ts";
import { signIn } from "../../support/auth.ts";
import {
  insertConsent,
  insertFormVersion,
  insertGuardianRelationship,
} from "../../support/consent-fixtures.ts";
import { dbAs } from "../../support/db.ts";
import { addMember, createUser } from "../../support/fixtures.ts";
import { Browser } from "../../support/http.ts";
import { assign, insertStudent } from "../../support/students-fixtures.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";

// T194 (FR-007a, founder D-39): the historical record of a withdrawn child ("Đã nghỉ") is readable/exportable only by
// the people with authority NOW — the owner and the branch manager of the last enrollment segment — with a processing
// basis per purpose (FR-018c). Teachers/specialists whose assignment ended (even former leads), administrative staff,
// the manager of an earlier segment's branch and parents are refused, at the API AND in the database
// (app_student_levels / RLS, migration 0034). Every view of the record is audited (no 15-minute aggregation).
// All data is synthetic (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let adminStaffB: { userId: string; browser: Browser };

const withdraw = async (b: Browser, id: string) => {
  const res = await b.post(`/api/v1/students/${id}/status`, {
    status: "withdrawn",
    effectiveOn: "2026-12-02",
    reasonCode: "moved",
  });
  expect(res.statusCode, res.body).toBe(200);
};

/** Levels and visible student rows straight from the database under RLS, as that user in that role. */
const dbView = (userId: string, role: OrgRole, child: string) =>
  withDbContext(appDb, { organizationId: w.org.orgId, userId, activeRole: role }, async (trx) => {
    const rows = await trx.selectFrom("students").select("id").where("id", "=", child).execute();
    const levels = (await sql<{ l: string[] }>`select app_student_levels(${child}::uuid) as l`.execute(trx))
      .rows[0]!.l;
    return { rows: rows.length, levels: [...levels].sort() };
  });

const NONE = { rows: 0, levels: [] };
const MANAGER_ALL = ["S0", "S1", "S2", "S2F", "S3M"];

beforeAll(async () => {
  w = await us1World(admin, appDb, "DaNghi");
  registerBundleJobs({ storage: w.env.storage, now: () => w.env.clock.now() });
  registerStudentExporters({ storage: w.env.storage, now: () => w.env.clock.now() });
  const userId = await createUser(admin, "DaNghi-hc-b");
  await addMember(admin, w.org.orgId, userId, [{ role: "admin_staff", branchId: w.org.branchB }]);
  adminStaffB = { userId, browser: await signIn(admin, new Browser(w.env.app), w.env.clock, userId) };
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("withdrawn child: historical record (FR-007a)", () => {
  let x: string; // studied in branch A, then branch B (last segment), withdrawn there
  let fv: string;
  let rel: string;

  beforeAll(async () => {
    x = await insertStudent(admin, w.org, { label: "Hai Đoạn", status: "active" });
    rel = await insertGuardianRelationship(admin, w.org.orgId, x, w.org.ownerUserId);
    fv = await insertFormVersion(admin, w.org.orgId, w.org.ownerUserId);
    await insertConsent(admin, w.org.orgId, x, rel, fv, w.org.ownerUserId, {
      M1_EDUCATION_RECORD: "granted",
      M2_HEALTH_RECORD: "granted",
    });
    // Earlier segment in branch A, last segment in branch B (as an applied transfer leaves it).
    await admin
      .updateTable("enrollments")
      .set({ ends_on: "2026-10-31", end_reason_code: "transfer" })
      .where("student_id", "=", x)
      .execute();
    await admin
      .insertInto("enrollments")
      .values({
        id: crypto.randomUUID(),
        organization_id: w.org.orgId,
        student_id: x,
        branch_id: w.org.branchB,
        status: "active",
        starts_on: "2026-11-01",
        created_by: w.org.ownerUserId,
      })
      .execute();
    await admin
      .updateTable("students")
      .set({ current_branch_id: w.org.branchB })
      .where("id", "=", x)
      .execute();
  });

  it("before withdrawal administrative staff of the branch reads S0/S1; afterwards only owner + last-segment manager", async () => {
    expect(await dbView(adminStaffB.userId, "admin_staff", x)).toEqual({ rows: 1, levels: ["S0", "S1"] });
    expect((await adminStaffB.browser.get(`/api/v1/students/${x}`)).statusCode).toBe(200);

    await withdraw(await w.as("managerB"), x);

    // API
    expect((await (await w.as("owner")).get(`/api/v1/students/${x}`)).statusCode).toBe(200);
    expect((await (await w.as("managerB")).get(`/api/v1/students/${x}`)).statusCode).toBe(200);
    expect((await (await w.as("managerA")).get(`/api/v1/students/${x}`)).statusCode).toBe(404);
    expect((await adminStaffB.browser.get(`/api/v1/students/${x}`)).statusCode).toBe(404);
    const listed = (await adminStaffB.browser.get("/api/v1/students?status=withdrawn")).json().items ?? [];
    expect(listed.map((i: { id: string }) => i.id)).not.toContain(x);
    // Data layer
    expect(await dbView(w.org.ownerUserId, "owner", x)).toEqual({ rows: 1, levels: MANAGER_ALL });
    expect(await dbView(w.staff.managerBUserId, "branch_manager", x)).toEqual({
      rows: 1,
      levels: MANAGER_ALL,
    });
    expect(await dbView(w.org.managerAUserId, "branch_manager", x)).toEqual(NONE);
    expect(await dbView(adminStaffB.userId, "admin_staff", x)).toEqual(NONE);
  });

  it("consent withdrawal is handled per purpose: M1 hides S2/S2F for the manager, M2 untouched; owner keeps (FR-018c)", async () => {
    await insertConsent(admin, w.org.orgId, x, rel, fv, w.org.ownerUserId, {
      M1_EDUCATION_RECORD: "withdrawn",
    });
    expect(await dbView(w.staff.managerBUserId, "branch_manager", x)).toEqual({
      rows: 1,
      levels: ["S0", "S1", "S3M"],
    });
    expect(await dbView(w.org.ownerUserId, "owner", x)).toEqual({ rows: 1, levels: MANAGER_ALL });
    // The manager still opens the record (administrative data).
    expect((await (await w.as("managerB")).get(`/api/v1/students/${x}`)).statusCode).toBe(200);
  });

  it("every view of the record is audited (no aggregation) and exports stay with the people in authority", async () => {
    const o = await w.as("owner");
    const before = (await auditRows(admin, w.org.orgId, "student.viewed", x)).length;
    expect((await o.get(`/api/v1/students/${x}`)).statusCode).toBe(200);
    expect((await o.get(`/api/v1/students/${x}`)).statusCode).toBe(200);
    const views = await auditRows(admin, w.org.orgId, "student.viewed", x);
    expect(views.length).toBe(before + 2);
    const last = views.sort((p, q) => Number(q.seq) - Number(p.seq))[0];
    expect(last).toMatchObject({
      actor_user_id: w.org.ownerUserId,
      after: { section: "profile", enrollmentStatus: "withdrawn" },
    });

    const res = await o.post(`/api/v1/students/${x}/full-export`, { reasonCode: "guardian_access_request" });
    expect(res.statusCode, res.body).toBe(201);
    await w.env.drain();
    const exp = await admin
      .selectFrom("data_exports")
      .select("status")
      .where("id", "=", res.json().id)
      .executeTakeFirstOrThrow();
    expect(exp.status).toBe("ready");
    expect(await auditRows(admin, w.org.orgId, "export.student_bundle_requested", x)).toHaveLength(1);
    // The manager of the earlier branch cannot export it.
    const a = await (
      await w.as("managerA")
    ).post(`/api/v1/students/${x}/full-export`, {
      reasonCode: "guardian_access_request",
    });
    expect(a.statusCode).toBe(404);
  });
});

describe("withdrawn child: former teacher, specialist, parent (FR-007a)", () => {
  it("assigned teacher and lead specialist lose access; the parent stays out even with a verified link", async () => {
    const y = await insertStudent(admin, w.org, { label: "Từng Phụ Trách", status: "active" });
    await assign(admin, w.org, y, w.staff.teacherAMembershipId, "lead_teacher");
    await assign(admin, w.org, y, w.staff.leadSpecialistMembershipId, "lead_specialist");
    const rid = await insertGuardianRelationship(admin, w.org.orgId, y, w.org.ownerUserId);
    const linkId = crypto.randomUUID();
    await admin
      .insertInto("guardian_account_links")
      .values({
        id: linkId,
        organization_id: w.org.orgId,
        relationship_id: rid,
        membership_id: w.staff.parentMembershipId,
        status: "verified",
        verified_by: w.org.ownerUserId,
        verified_at: new Date(),
        verification_method: "V1_IN_PERSON_ORIGINALS",
        evidence_types: ["birth_certificate"],
      })
      .execute();
    const teacher = await w.as("teacherA");
    const specialist = await w.as("leadSpecialist");
    const parent = await w.as("parent");
    const hc = await w.as("adminStaff");
    expect((await teacher.get(`/api/v1/students/${y}`)).statusCode).toBe(200);
    expect((await specialist.get(`/api/v1/students/${y}`)).statusCode).toBe(200);
    expect((await hc.get(`/api/v1/students/${y}`)).statusCode).toBe(200);
    expect(await dbView(w.staff.parentUserId, "parent", y)).toEqual({ rows: 1, levels: ["P0"] });

    await withdraw(await w.as("managerA"), y);

    for (const b of [teacher, specialist, hc])
      expect((await b.get(`/api/v1/students/${y}`)).statusCode).toBe(404);
    const children = (await parent.get("/api/v1/me/children")).json();
    expect(JSON.stringify(children)).not.toContain(y);
    expect(await dbView(w.org.teacherAUserId, "teacher", y)).toEqual(NONE);
    expect(await dbView(w.staff.leadSpecialistUserId, "specialist", y)).toEqual(NONE);
    expect(await dbView(w.staff.adminStaffUserId, "admin_staff", y)).toEqual(NONE);
    expect(await dbView(w.staff.parentUserId, "parent", y)).toEqual(NONE);
    // Withdrawal revoked the link (FR-026); even a link verified again gives no access to the historical record.
    await admin
      .updateTable("guardian_account_links")
      .set({ status: "verified", revoked_at: null, revoke_reason_code: null })
      .where("id", "=", linkId)
      .execute();
    expect(await dbView(w.staff.parentUserId, "parent", y)).toEqual(NONE);
    // The manager of the last segment keeps the record (read-only, FR-007).
    expect((await (await w.as("managerA")).get(`/api/v1/students/${y}`)).statusCode).toBe(200);
    expect(await dbView(w.org.managerAUserId, "branch_manager", y)).toEqual({ rows: 1, levels: MANAGER_ALL });
  });
});
