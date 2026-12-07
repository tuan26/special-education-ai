import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { insertConsent, insertFormVersion } from "../../support/consent-fixtures.ts";
import { signIn } from "../../support/auth.ts";
import { Browser } from "../../support/http.ts";
import { createStudentWorld, insertStudent, type StudentWorld } from "../../support/students-fixtures.ts";
import { auditRows, newChild, us1World, type Us1World } from "../../support/us1.ts";

// T043 (merge / delete-mistaken part) + T051 (FR-006, FR-064, founder D-35): merge moves ALL child data to the kept
// profile and makes the merged one read-only ("Đã gộp vào [mã]"); a profile created by mistake ≤ 7 days without
// dependent data is deleted; both need owner / branch manager, MFA, re-authentication ≤ 15 min; audit has no
// personal content. Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;

beforeAll(async () => {
  w = await us1World(admin, appDb, "GopXoa");
  world = await createStudentWorld(admin, w.org, w.staff);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const MOVED_TABLES = [
  "guardian_relationships",
  "consent_records",
  "data_subject_requests",
  "student_documents",
  "external_assessments",
  "external_assessment_contents",
  "external_assessment_documents",
  "shared_recommendations",
  "student_profile_items",
  "timeline_events",
  "student_assignments",
  "sensitive_access_sessions",
] as const;

const countFor = async (table: (typeof MOVED_TABLES)[number], studentId: string) =>
  Number(
    (
      await admin
        .selectFrom(table)
        .select((eb) => eb.fn.countAll<string>().as("n"))
        .where("student_id", "=", studentId)
        .executeTakeFirst()
    )?.n ?? 0,
  );

async function createChild(name: string, withGuardian = true): Promise<string> {
  const m = await w.as("managerA");
  const res = await m.post(
    "/api/v1/students",
    newChild(w.org.branchA, {
      fullName: `${name} (GIẢ LẬP)`,
      dateOfBirth: `2019-0${1 + Math.floor(Math.random() * 9)}-1${Math.floor(Math.random() * 9)}`,
      duplicateAcknowledged: true,
      ...(withGuardian
        ? {
            guardian: {
              fullName: `Bố của ${name} (GIẢ LẬP)`,
              phone: `09${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
              relationType: "father",
            },
          }
        : {}),
    }),
  );
  expect(res.statusCode, res.body).toBe(201);
  return res.json().id as string;
}

const del = (b: Browser, id: string, reason = "created_by_mistake") =>
  b.request({ method: "DELETE", url: `/api/v1/students/${id}`, payload: { reason } });

describe("merge duplicate profiles (FR-006)", () => {
  it("teacher / admin staff / out-of-scope manager → 404; same child → 409", async () => {
    const target = await createChild("Đích Gộp Quyền");
    const body = { mergeIntoId: target, reason: "duplicate_profile" };
    for (const role of ["teacherA", "adminStaff", "managerB"] as const) {
      const r = await (await w.as(role)).post(`/api/v1/students/${world.studentId}/merge`, body);
      expect(r.statusCode, `${role} ${r.body}`).toBe(404);
    }
    const self = await (await w.as("owner")).post(`/api/v1/students/${target}/merge`, body);
    expect(self.statusCode, self.body).toBe(409);
    expect(self.json().code).toBe("invalid_transition");
    expect(await countFor("consent_records", world.studentId)).toBeGreaterThan(0);
  });

  it("moves ALL child data to the kept profile; merged profile read-only; links pending; audit without content", async () => {
    const target = await createChild("Hồ Sơ Giữ Lại");
    const before = Object.fromEntries(
      await Promise.all(MOVED_TABLES.map(async (t) => [t, await countFor(t, world.studentId)] as const)),
    );
    const targetBefore = Object.fromEntries(
      await Promise.all(MOVED_TABLES.map(async (t) => [t, await countFor(t, target)] as const)),
    );
    expect(before.consent_records).toBeGreaterThan(0);
    expect(before.external_assessments).toBeGreaterThan(0);
    const owner = await w.as("owner");
    const r = await owner.post(`/api/v1/students/${world.studentId}/merge`, {
      mergeIntoId: target,
      reason: "duplicate_profile",
    });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().moved.consentRecords).toBe(before.consent_records);
    for (const t of MOVED_TABLES) {
      expect(await countFor(t, world.studentId), t).toBe(0);
      // +1 timeline event on the kept profile: "student.profile.merged".
      expect(await countFor(t, target), t).toBe(
        targetBefore[t]! + before[t]! + (t === "timeline_events" ? 1 : 0),
      );
    }
    const src = await admin
      .selectFrom("students")
      .select(["enrollment_status", "merged_into_id"])
      .where("id", "=", world.studentId)
      .executeTakeFirstOrThrow();
    expect(src).toEqual({ enrollment_status: "merged", merged_into_id: target });
    const open = await admin
      .selectFrom("enrollments")
      .select(["ends_on", "end_reason_code"])
      .where("student_id", "=", world.studentId)
      .where("end_reason_code", "=", "merged")
      .execute();
    expect(open).toHaveLength(1);
    const link = await admin
      .selectFrom("guardian_account_links")
      .select("status")
      .where("id", "=", world.linkId)
      .executeTakeFirstOrThrow();
    expect(link.status).toBe("pending");

    const detail = await owner.get(`/api/v1/students/${world.studentId}`);
    expect(detail.statusCode).toBe(200);
    expect(detail.json().status).toBe("merged");
    expect(detail.json().mergedIntoCode).toMatch(/\S/);
    const edit = await owner.patch(`/api/v1/students/${world.studentId}`, {
      preferredName: "Bé",
      version: 99,
    });
    expect(edit.statusCode).toBe(409);
    const again = await owner.post(`/api/v1/students/${world.studentId}/merge`, {
      mergeIntoId: target,
      reason: "duplicate_profile",
    });
    expect(again.statusCode).toBe(409);
    expect(again.json().code).toBe("invalid_transition");

    const audits = [
      ...(await auditRows(admin, w.org.orgId, "student.merged", world.studentId)),
      ...(await auditRows(admin, w.org.orgId, "student.merged", target)),
    ];
    expect(audits).toHaveLength(2);
    const text = JSON.stringify(audits);
    expect(text).not.toContain("GIẢ LẬP");
    expect(text).not.toContain("Hồ Sơ Giữ Lại");
    expect(audits.every((a) => a.reason === "duplicate_profile")).toBe(true);
  });

  it("a stale session must re-authenticate (🔐) — nothing changes", async () => {
    const a = await createChild("Cũ Phiên A");
    const b = await createChild("Cũ Phiên B");
    const m = await signIn(admin, new Browser(w.env.app), w.env.clock, w.org.managerAUserId);
    w.env.clock.advance(16 * 60_000);
    const r = await m.post(`/api/v1/students/${a}/merge`, { mergeIntoId: b, reason: "duplicate_profile" });
    expect(r.statusCode).toBe(403);
    expect(r.json().code).toBe("reauth_required");
    const s = await admin
      .selectFrom("students")
      .select("enrollment_status")
      .where("id", "=", a)
      .executeTakeFirstOrThrow();
    expect(s.enrollment_status).toBe("intake");
  });
});

describe("delete a profile created by mistake (FR-064)", () => {
  it("≤ 7 days, no dependent data → 204; child, guardian and timeline removed; audit keeps ID + reason only", async () => {
    const owner = await signIn(admin, new Browser(w.env.app), w.env.clock, w.org.ownerUserId);
    const id = await createChild("Tạo Nhầm");
    const guardianIds = (
      await admin
        .selectFrom("guardian_relationships")
        .select("guardian_id")
        .where("student_id", "=", id)
        .execute()
    ).map((g) => g.guardian_id);
    expect(guardianIds).toHaveLength(1);
    expect(
      (
        await (
          await w.as("adminStaff")
        ).request({
          method: "DELETE",
          url: `/api/v1/students/${id}`,
          payload: { reason: "created_by_mistake" },
        })
      ).statusCode,
    ).toBe(404);
    const r = await del(owner, id);
    expect(r.statusCode, r.body).toBe(204);
    expect(await admin.selectFrom("students").select("id").where("id", "=", id).execute()).toEqual([]);
    expect(
      await admin.selectFrom("student_details").select("student_id").where("student_id", "=", id).execute(),
    ).toEqual([]);
    expect(await admin.selectFrom("enrollments").select("id").where("student_id", "=", id).execute()).toEqual(
      [],
    );
    expect(
      await admin.selectFrom("timeline_events").select("id").where("student_id", "=", id).execute(),
    ).toEqual([]);
    expect(await admin.selectFrom("guardians").select("id").where("id", "in", guardianIds).execute()).toEqual(
      [],
    );
    const audit = await auditRows(admin, w.org.orgId, "student.deleted", id);
    expect(audit).toHaveLength(1);
    expect(audit[0]!.reason).toBe("created_by_mistake");
    expect(JSON.stringify(audit)).not.toContain("GIẢ LẬP");
    expect((await owner.get(`/api/v1/students/${id}`)).statusCode).toBe(404);
  });

  it("with consent → 409 has_dependent_data (reason codes); older than 7 days → 409 invalid_transition", async () => {
    const owner = await signIn(admin, new Browser(w.env.app), w.env.clock, w.org.ownerUserId);
    const id = await createChild("Đã Có Đồng Ý");
    const rel = await admin
      .selectFrom("guardian_relationships")
      .select("id")
      .where("student_id", "=", id)
      .executeTakeFirstOrThrow();
    await admin
      .updateTable("guardian_relationships")
      .set({
        has_consent_authority: true,
        verification_status: "verified",
        verified_by: w.org.ownerUserId,
        verified_at: new Date(),
        verification_method: "V1_IN_PERSON_ORIGINALS",
      })
      .where("id", "=", rel.id)
      .execute();
    const fv = await insertFormVersion(admin, w.org.orgId, w.org.ownerUserId);
    await insertConsent(admin, w.org.orgId, id, rel.id, fv, w.org.ownerUserId, {
      M1_EDUCATION_RECORD: "granted",
    });
    const r = await del(owner, id);
    expect(r.statusCode, r.body).toBe(409);
    expect(r.json().code).toBe("has_dependent_data");
    expect(r.json().errors).toContainEqual({ path: "dependent", message: "consent" });

    const old = await insertStudent(admin, w.org, { label: "Cũ Quá", status: "intake" });
    await admin
      .updateTable("students")
      .set({ created_at: new Date(Date.now() - 8 * 86400_000) })
      .where("id", "=", old)
      .execute();
    const r2 = await del(owner, old);
    expect(r2.statusCode, r2.body).toBe(409);
    expect(r2.json().code).toBe("invalid_transition");
    expect(
      await admin.selectFrom("students").select("id").where("id", "in", [id, old]).execute(),
    ).toHaveLength(2);
  });
});
