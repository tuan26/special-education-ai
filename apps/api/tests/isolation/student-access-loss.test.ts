import type { OrgRole } from "@sea/contracts";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withDbContext } from "../../src/db/context.ts";
import { signIn } from "../support/auth.ts";
import { insertConsent, insertFormVersion, insertGuardianRelationship } from "../support/consent-fixtures.ts";
import { dbAs } from "../support/db.ts";
import { addMember, createUser } from "../support/fixtures.ts";
import { Browser } from "../support/http.ts";
import { assign, insertStudent } from "../support/students-fixtures.ts";
import { us1World, type Us1World } from "../support/us1.ts";

// T059 (TC-02, SC-004): access is lost at the NEXT request, in the API and in direct database queries, when the
// assignment ends, the role is revoked, the membership is deactivated or the child becomes "Đã nghỉ" (withdrawn).
// Levels are never cached; nothing here waits or refreshes a session. All data is synthetic (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;

beforeAll(async () => {
  w = await us1World(admin, appDb, "MatQuyen");
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

interface Case {
  teacher: Browser;
  userId: string;
  membershipId: string;
  child: string;
  assignmentId: string;
}

/** A fresh teacher in branch A assigned (lead_teacher) to a fresh active child with consent M1, signed in. */
async function setup(label: string): Promise<Case> {
  const userId = await createUser(admin, `MatQuyen-${label}`);
  const membershipId = await addMember(admin, w.org.orgId, userId, [
    { role: "teacher", branchId: w.org.branchA },
  ]);
  const child = await insertStudent(admin, w.org, { label: `Mất quyền ${label}`, status: "active" });
  const rid = await insertGuardianRelationship(admin, w.org.orgId, child, w.org.ownerUserId);
  const fv = await insertFormVersion(admin, w.org.orgId, w.org.ownerUserId);
  await insertConsent(admin, w.org.orgId, child, rid, fv, w.org.ownerUserId, {
    M1_EDUCATION_RECORD: "granted",
  });
  await admin
    .insertInto("student_profile_items")
    .values({
      id: crypto.randomUUID(),
      organization_id: w.org.orgId,
      student_id: child,
      kind: "strength",
      content: "Xếp hình giỏi (GIẢ LẬP)",
      source_code: "N3_TEACHER_OBSERVATION",
      created_by: w.org.ownerUserId,
    })
    .execute();
  const assignmentId = await assign(admin, w.org, child, membershipId, "lead_teacher");
  const teacher = await signIn(admin, new Browser(w.env.app), w.env.clock, userId);
  return { teacher, userId, membershipId, child, assignmentId };
}

/** Rows the teacher can read directly in the database (RLS), as the API would query them. */
async function dbRows(c: Case) {
  return withDbContext(
    appDb,
    { organizationId: w.org.orgId, userId: c.userId, activeRole: "teacher" as OrgRole },
    async (trx) => {
      const students = await trx.selectFrom("students").select("id").where("id", "=", c.child).execute();
      const items = await trx
        .selectFrom("student_profile_items")
        .select("id")
        .where("student_id", "=", c.child)
        .execute();
      const levels = (
        await sql<{ l: string[] }>`select app_student_levels(${c.child}::uuid) as l`.execute(trx)
      ).rows[0]!.l;
      return { students: students.length, items: items.length, levels };
    },
  );
}

async function expectAccess(c: Case) {
  expect((await c.teacher.get(`/api/v1/students/${c.child}`)).statusCode).toBe(200);
  const card = await c.teacher.get(`/api/v1/students/${c.child}/teacher-card`);
  expect(card.statusCode, card.body).toBe(200);
  expect(card.json().strengths).toHaveLength(1);
  expect(
    (await c.teacher.get("/api/v1/me/students")).json().items.map((i: { id: string }) => i.id),
  ).toContain(c.child);
  expect(await dbRows(c)).toEqual({ students: 1, items: 1, levels: ["S0", "S2"] });
}

/** After the change: no route answers with the child's data and the database shows nothing. */
async function expectNoAccess(c: Case) {
  for (const url of [`/api/v1/students/${c.child}`, `/api/v1/students/${c.child}/teacher-card`]) {
    const res = await c.teacher.get(url);
    // 404 when the session still has a tenant context; 401/403 when the role/membership itself is gone (001).
    expect([401, 403, 404], `${url} → ${res.statusCode}`).toContain(res.statusCode);
    expect(res.body).not.toContain("Xếp hình giỏi");
  }
  const mine = await c.teacher.get("/api/v1/me/students");
  if (mine.statusCode === 200)
    expect(mine.json().items.map((i: { id: string }) => i.id)).not.toContain(c.child);
  expect(await dbRows(c)).toEqual({ students: 0, items: 0, levels: [] });
}

describe("student access loss at the next request (T059)", () => {
  it("assignment ended through the API", async () => {
    const c = await setup("ket-thuc");
    await expectAccess(c);
    const manager = await w.as("managerA");
    const end = await manager.post(`/api/v1/student-assignments/${c.assignmentId}/end`, {
      endsOn: "2026-12-01",
      reasonCode: "manual",
    });
    expect(end.statusCode, end.body).toBe(200);
    await expectNoAccess(c);
  });

  it("teacher role revoked (the assignment row still exists)", async () => {
    const c = await setup("thu-hoi");
    await expectAccess(c);
    await admin
      .updateTable("role_assignments")
      .set({ revoked_at: new Date() })
      .where("membership_id", "=", c.membershipId)
      .execute();
    await expectNoAccess(c);
  });

  it("membership deactivated", async () => {
    const c = await setup("vo-hieu");
    await expectAccess(c);
    await admin
      .updateTable("memberships")
      .set({ status: "deactivated", deactivated_at: new Date(), deactivated_by: w.org.ownerUserId })
      .where("id", "=", c.membershipId)
      .execute();
    await expectNoAccess(c);
  });

  it("child becomes withdrawn through the API (assignments end by trigger; teacher has no level on withdrawn)", async () => {
    const c = await setup("da-nghi");
    await expectAccess(c);
    const manager = await w.as("managerA");
    const res = await manager.post(`/api/v1/students/${c.child}/status`, {
      status: "withdrawn",
      effectiveOn: "2026-12-05",
      reasonCode: "family_request",
    });
    expect(res.statusCode, res.body).toBe(200);
    await expectNoAccess(c);
    const open = await admin
      .selectFrom("student_assignments")
      .select("id")
      .where("id", "=", c.assignmentId)
      .where("ends_on", "is", null)
      .execute();
    expect(open).toEqual([]);
  });
});
