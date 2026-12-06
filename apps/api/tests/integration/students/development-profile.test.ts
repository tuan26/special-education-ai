import { DevelopmentProfile } from "@sea/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signIn } from "../../support/auth.ts";
import { dbAs } from "../../support/db.ts";
import { Browser } from "../../support/http.ts";
import {
  assign,
  createStudentWorld,
  insertStudent,
  type StudentWorld,
} from "../../support/students-fixtures.ts";
import { auditRows, us1World, type Us1World } from "../../support/us1.ts";

// T099 (TC-26, FR-038, FR-041, FR-042, FR-043, FR-044): 9 domains with an explicit state ("Chưa có thông tin" by
// default); every save is a new version (revision + version + 1) with optimistic locking (409); a manual source is
// mandatory whenever there is information (N1/N6/SYSTEM refused); only the LEAD specialist edits; consent M1 required;
// timeline `student.profile.updated` in the same transaction. Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let world: StudentWorld;
let noConsent: string;

beforeAll(async () => {
  w = await us1World(admin, appDb, "LinhVuc");
  world = await createStudentWorld(admin, w.org, w.staff);
  noConsent = await insertStudent(admin, w.org, { label: "Chưa đồng ý LV" });
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const put = async (
  role: "leadSpecialist" | "teacherA" | "owner",
  code: string,
  body: Record<string, unknown>,
  sid?: string,
) => (await w.as(role)).put(`/api/v1/students/${sid ?? world.studentId}/development-profile/${code}`, body);

describe("development profile (T099)", () => {
  it("GET: 9 domains in catalogue order; unsaved ones are 'no_data' with version 0; teacher reads, cannot edit", async () => {
    const res = await (await w.as("teacherA")).get(`/api/v1/students/${world.studentId}/development-profile`);
    expect(res.statusCode, res.body).toBe(200);
    const p = DevelopmentProfile.parse(res.json());
    expect(p.domains).toHaveLength(9);
    expect(p.canEdit).toBe(false);
    expect(p.domains.find((d) => d.domainCode === "COMMUNICATION")).toMatchObject({
      dataState: "has_data",
      version: 1,
    });
    expect(p.domains.find((d) => d.domainCode === "MOTOR")).toEqual({
      domainCode: "MOTOR",
      dataState: "no_data",
      version: 0,
    });
    const sp = DevelopmentProfile.parse(
      (
        await (await w.as("leadSpecialist")).get(`/api/v1/students/${world.studentId}/development-profile`)
      ).json(),
    );
    expect(sp.canEdit).toBe(true);
  });

  it("source mandatory with information; N1/N6 refused by the contract", async () => {
    const noSource = await put("leadSpecialist", "MOTOR", {
      dataState: "has_data",
      currentDescription: "Đi vững (GIẢ LẬP)",
      version: 0,
    });
    expect(noSource.statusCode).toBe(400);
    expect(noSource.json().errors[0].path).toBe("sourceCode");
    for (const sourceCode of ["N1_EXTERNAL_PROFESSIONAL", "N6_AI_SUGGESTED", "SYSTEM"]) {
      const res = await put("leadSpecialist", "MOTOR", {
        dataState: "has_data",
        currentDescription: "Đi vững (GIẢ LẬP)",
        sourceCode,
        version: 0,
      });
      expect(res.statusCode, sourceCode).toBe(400);
    }
    // "Chưa đánh giá" needs no source and no text (explicit state, never guessed).
    const notAssessed = await put("leadSpecialist", "SENSORY", { dataState: "not_assessed", version: 0 });
    expect(notAssessed.statusCode, notAssessed.body).toBe(200);
    expect(notAssessed.json()).toMatchObject({ dataState: "not_assessed", version: 1 });
  });

  it("each save = new version + revision + audit + timeline event; stale version → 409", async () => {
    const first = await put("leadSpecialist", "MOTOR", {
      dataState: "has_data",
      currentDescription: "Đi vững (GIẢ LẬP)",
      sourceCode: "N3_TEACHER_OBSERVATION",
      recordedOn: "2026-11-01",
      version: 0,
    });
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json().version).toBe(1);
    const second = await put("leadSpecialist", "MOTOR", {
      dataState: "has_data",
      currentDescription: "Đi vững, leo được bậc thấp (GIẢ LẬP)",
      doesWell: "Leo cầu thang có tay vịn (GIẢ LẬP)",
      sourceCode: "N5_SPECIALIST_JUDGEMENT",
      version: 1,
    });
    expect(second.statusCode, second.body).toBe(200);
    expect(second.json()).toMatchObject({ version: 2, sourceCode: "N5_SPECIALIST_JUDGEMENT" });
    const stale = await put("leadSpecialist", "MOTOR", {
      dataState: "unknown",
      version: 1,
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().code).toBe("version_conflict");
    const revs = await admin
      .selectFrom("record_revisions")
      .select(["revision_no", "source_code"])
      .where("student_id", "=", world.studentId)
      .where("target_type", "=", "development_domain")
      .where("target_id", "=", await domainId("MOTOR"))
      .orderBy("revision_no")
      .execute();
    expect(revs.map((r) => [r.revision_no, r.source_code])).toEqual([
      [1, "N3_TEACHER_OBSERVATION"],
      [2, "N5_SPECIALIST_JUDGEMENT"],
    ]);
    expect(
      await auditRows(admin, w.org.orgId, "student.profile.domain_updated", world.studentId),
    ).toHaveLength(3);
    const ev = await admin
      .selectFrom("timeline_events")
      .select(["sensitivity", "domain_code", "summary_params"])
      .where("student_id", "=", world.studentId)
      .where("event_type", "=", "student.profile.updated")
      .where("domain_code", "=", "MOTOR")
      .execute();
    expect(ev).toHaveLength(2);
    expect(ev[0]!.sensitivity).toBe("S2");
    expect(JSON.stringify(ev)).not.toMatch(/GIẢ LẬP/);
  });

  it("only the lead specialist edits (teacher, owner → 404); unknown domain → 404; no M1 → 409", async () => {
    const body = { dataState: "unknown", version: 0 };
    expect((await put("teacherA", "ADAPTIVE", body)).statusCode).toBe(404);
    expect((await put("owner", "ADAPTIVE", body)).statusCode).toBe(404);
    const consult = await signIn(admin, new Browser(w.env.app), w.env.clock, w.staff.consultSpecialistUserId);
    expect(
      (await consult.put(`/api/v1/students/${world.studentId}/development-profile/ADAPTIVE`, body))
        .statusCode,
    ).toBe(404);
    expect((await put("leadSpecialist", "NOT_A_DOMAIN", body)).statusCode).toBe(404);
    await assign(admin, w.org, noConsent, w.staff.leadSpecialistMembershipId, "lead_specialist");
    const res = await put("leadSpecialist", "ADAPTIVE", body, noConsent);
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe("consent_required");
  });
});

async function domainId(code: string) {
  const r = await admin
    .selectFrom("development_profile_domains")
    .select("id")
    .where("student_id", "=", world.studentId)
    .where("domain_code", "=", code)
    .executeTakeFirstOrThrow();
  return r.id;
}
