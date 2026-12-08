import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { uuidv7 } from "uuidv7";
import { dbAs } from "../../support/db.ts";
import { createStudentWorld, insertStudent, type StudentWorld } from "../../support/students-fixtures.ts";
import { auditRows, previewAndMerge, us1World, type Us1World } from "../../support/us1.ts";

// T195 (FR-006, FR-006a, founder D-40): merge with a preview and per-field choices. Identical → kept; kept profile
// empty → proposed fill (can be unticked); different → the person MUST choose. Verified health records are never
// overwritten (both kept), consent records never merged nor created, assignments moved without widening access,
// the same guardian on both profiles → one relationship with the LOWER verification state. Both rows locked,
// preview token bound to the data (409 when it changed). Audit: IDs, counts, field NAMES — never values.
// Synthetic data only (GIẢ LẬP).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us1World;
let src: StudentWorld;
let dst: StudentWorld;

const SRC_NAME = "Trẻ Nguồn Khác Tên (GIẢ LẬP)";
const SRC_NICK = "Bi Nguồn (GIẢ LẬP)";
const SRC_GROUP = "Lớp Mầm Nguồn (GIẢ LẬP)";
const SRC_DOMAIN = "Mô tả giao tiếp riêng của hồ sơ nguồn (GIẢ LẬP)";
const DST_NOTE = "Ghi chú hồ sơ giữ lại (GIẢ LẬP)";

const count = async (
  table: "consent_records" | "external_assessments",
  studentId: string,
  verified = false,
) => {
  let q = admin
    .selectFrom(table)
    .select((eb) => eb.fn.countAll<string>().as("n"))
    .where("student_id", "=", studentId);
  if (verified && table === "external_assessments") q = q.where("verification_status", "=", "verified");
  return Number((await q.executeTakeFirst())?.n ?? 0);
};

beforeAll(async () => {
  w = await us1World(admin, appDb, "GopXemTruoc");
  src = await createStudentWorld(admin, w.org, w.staff);
  dst = await createStudentWorld(admin, w.org, w.staff);
  await admin
    .updateTable("students")
    .set({ full_name: SRC_NAME, name_search: "tre nguon khac ten (gia lap)", preferred_name: SRC_NICK })
    .where("id", "=", src.studentId)
    .execute();
  await admin
    .updateTable("student_details")
    .set({ group_label: SRC_GROUP })
    .where("student_id", "=", src.studentId)
    .execute();
  await admin
    .updateTable("student_details")
    .set({ admin_note: DST_NOTE })
    .where("student_id", "=", dst.studentId)
    .execute();
  await admin
    .updateTable("development_profile_domains")
    .set({ current_description: SRC_DOMAIN })
    .where("student_id", "=", src.studentId)
    .execute();
  // Same guardian on both profiles: verified on the kept one, NOT verified on the merged one.
  await admin
    .updateTable("guardian_relationships")
    .set({
      guardian_id: dst.guardianId,
      verification_status: "unverified",
      verified_by: null,
      verified_at: null,
      verification_method: null,
      evidence_types: [],
      is_primary_contact: false,
    })
    .where("id", "=", src.relationshipId)
    .execute();
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

type Preview = {
  kept: { id: string };
  merged: { id: string };
  fields: { field: string; state: string; keptValue: string | null; mergedValue: string | null }[];
  history: Record<string, number>;
  guardians: {
    relationshipId: string;
    outcome: string;
    verificationLowered: boolean;
    guardianName: string;
  }[];
  consentRecords: number;
  assignments: { outcome: string }[];
  previewToken: string;
};

describe("merge preview (FR-006a)", () => {
  it("classifies fields, counts history and lists relationships / assignments to review", async () => {
    const owner = await w.as("owner");
    const r = await owner.post(`/api/v1/students/${src.studentId}/merge-preview`, {
      mergeIntoId: dst.studentId,
    });
    expect(r.statusCode, r.body).toBe(200);
    const p = r.json() as Preview;
    expect(p.kept.id).toBe(dst.studentId);
    expect(p.merged.id).toBe(src.studentId);
    const state = Object.fromEntries(p.fields.map((f) => [f.field, f.state]));
    expect(state).toMatchObject({
      full_name: "conflict",
      preferred_name: "fill",
      group_label: "fill",
      admin_note: "kept",
      home_language: "same",
      date_of_birth: "same",
      "domain.COMMUNICATION": "conflict",
    });
    expect(p.fields.find((f) => f.field === "full_name")?.mergedValue).toBe(SRC_NAME);
    expect(p.history.externalAssessments).toBe(1);
    expect(p.history.verifiedExternalAssessments).toBe(1);
    expect(p.history.timelineEvents).toBeGreaterThan(0);
    expect(p.consentRecords).toBeGreaterThan(0);
    expect(p.guardians).toEqual([
      expect.objectContaining({
        relationshipId: src.relationshipId,
        outcome: "merge",
        verificationLowered: true,
      }),
    ]);
    // Same three people in the same roles on both profiles → each kept once.
    expect(p.assignments.map((a) => a.outcome).sort()).toEqual(["duplicate", "duplicate", "duplicate"]);
    expect(p.previewToken.length).toBeGreaterThan(20);
  });

  it("teacher, admin staff, out-of-scope manager → 404", async () => {
    for (const role of ["teacherA", "adminStaff", "managerB"] as const) {
      const r = await (
        await w.as(role)
      ).post(`/api/v1/students/${src.studentId}/merge-preview`, {
        mergeIntoId: dst.studentId,
      });
      expect(r.statusCode, role).toBe(404);
    }
  });
});

describe("merge with choices (FR-006a)", () => {
  it("refuses without preview, with a forged token, or with a missing choice — nothing changes", async () => {
    const owner = await w.as("owner");
    const url = `/api/v1/students/${src.studentId}/merge`;
    const none = await owner.post(url, { mergeIntoId: dst.studentId, reason: "duplicate_profile" });
    expect(none.statusCode, none.body).toBe(409);
    expect(none.json().code).toBe("merge_preview_required");
    const p = (
      await owner.post(`/api/v1/students/${src.studentId}/merge-preview`, { mergeIntoId: dst.studentId })
    ).json() as Preview;
    const forged = await owner.post(url, {
      mergeIntoId: dst.studentId,
      reason: "duplicate_profile",
      previewToken: `${p.previewToken.split(".")[0]}.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`,
      choices: { full_name: "kept", "domain.COMMUNICATION": "kept" },
    });
    expect(forged.statusCode).toBe(409);
    expect(forged.json().code).toBe("merge_preview_stale");
    const missing = await owner.post(url, {
      mergeIntoId: dst.studentId,
      reason: "duplicate_profile",
      previewToken: p.previewToken,
      choices: { full_name: "kept" },
    });
    expect(missing.statusCode).toBe(400);
    expect(missing.json().errors).toContainEqual(
      expect.objectContaining({ path: "choices.domain.COMMUNICATION" }),
    );
    // Another person cannot reuse the owner's token.
    const other = await (
      await w.as("managerA")
    ).post(url, {
      mergeIntoId: dst.studentId,
      reason: "duplicate_profile",
      previewToken: p.previewToken,
      choices: { full_name: "kept", "domain.COMMUNICATION": "kept" },
    });
    expect(other.statusCode).toBe(409);
    const s = await admin
      .selectFrom("students")
      .select("enrollment_status")
      .where("id", "=", src.studentId)
      .executeTakeFirstOrThrow();
    expect(s.enrollment_status).toBe("active");
  });

  it("data changed after the preview → 409 merge_preview_stale (preview again)", async () => {
    const owner = await w.as("owner");
    const p = (
      await owner.post(`/api/v1/students/${src.studentId}/merge-preview`, { mergeIntoId: dst.studentId })
    ).json() as Preview;
    await admin
      .updateTable("student_details")
      .set((eb) => ({ version: eb("version", "+", 1) }))
      .where("student_id", "=", dst.studentId)
      .execute();
    const r = await owner.post(`/api/v1/students/${src.studentId}/merge`, {
      mergeIntoId: dst.studentId,
      reason: "duplicate_profile",
      previewToken: p.previewToken,
      choices: { full_name: "kept", "domain.COMMUNICATION": "kept" },
    });
    expect(r.statusCode, r.body).toBe(409);
    expect(r.json().code).toBe("merge_preview_stale");
  });

  it("applies the choices; keeps both verified records, every consent, one guardian relationship (lower state)", async () => {
    const owner = await w.as("owner");
    const consentBefore =
      (await count("consent_records", src.studentId)) + (await count("consent_records", dst.studentId));
    const { merge } = await previewAndMerge(owner, src.studentId, dst.studentId, {
      choices: { full_name: "merged", "domain.COMMUNICATION": "merged" },
      skipFill: ["group_label"],
    });
    expect(merge.statusCode, merge.body).toBe(200);
    expect(merge.json().takenFromMerged.sort()).toEqual([
      "domain.COMMUNICATION",
      "full_name",
      "preferred_name",
    ]);

    const kept = await admin
      .selectFrom("students as s")
      .innerJoin("student_details as d", "d.student_id", "s.id")
      .select(["s.full_name", "s.preferred_name", "d.group_label", "d.admin_note", "d.home_language"])
      .where("s.id", "=", dst.studentId)
      .executeTakeFirstOrThrow();
    expect(kept).toEqual({
      full_name: SRC_NAME,
      preferred_name: SRC_NICK,
      group_label: null,
      admin_note: DST_NOTE,
      home_language: "Tiếng Việt",
    });
    const domain = await admin
      .selectFrom("development_profile_domains")
      .select("current_description")
      .where("student_id", "=", dst.studentId)
      .where("domain_code", "=", "COMMUNICATION")
      .executeTakeFirstOrThrow();
    expect(domain.current_description).toBe(SRC_DOMAIN);

    // Health records: both verified records kept side by side, unchanged.
    expect(await count("external_assessments", dst.studentId, true)).toBe(2);
    // Consent: every record kept as it is; none created, none merged.
    expect(await count("consent_records", dst.studentId)).toBe(consentBefore);
    // Guardian: one open relationship for the person, now NOT verified (the lower state); duplicate ended.
    const rels = await admin
      .selectFrom("guardian_relationships")
      .select(["id", "status", "verification_status"])
      .where("student_id", "=", dst.studentId)
      .where("guardian_id", "=", dst.guardianId)
      .orderBy("id")
      .execute();
    expect(rels.filter((r) => r.status !== "ended")).toEqual([
      { id: dst.relationshipId, status: "active", verification_status: "unverified" },
    ]);
    expect(rels.find((r) => r.id === src.relationshipId)?.status).toBe("ended");
    // Assignments: same person + role kept once.
    const open = await admin
      .selectFrom("student_assignments")
      .select(["membership_id", "care_role"])
      .where("student_id", "=", dst.studentId)
      .where("ends_on", "is", null)
      .execute();
    expect(open).toHaveLength(3);

    const audits = [
      ...(await auditRows(admin, w.org.orgId, "student.merged", src.studentId)),
      ...(await auditRows(admin, w.org.orgId, "student.merged", dst.studentId)),
    ];
    expect(audits).toHaveLength(2);
    const target = audits.find((a) => a.target_id === dst.studentId)!;
    expect(target.after).toMatchObject({
      takenFromMerged: expect.arrayContaining(["full_name", "domain.COMMUNICATION", "preferred_name"]),
      skippedFill: ["group_label"],
    });
    const text = JSON.stringify(audits);
    for (const value of [SRC_NAME, SRC_NICK, SRC_GROUP, SRC_DOMAIN, DST_NOTE, "GIẢ LẬP"])
      expect(text).not.toContain(value);
  });

  it("a restricted duplicate keeps the restriction on the kept relationship (never widens access)", async () => {
    const a = await insertStudent(admin, w.org, { label: "Hạn Chế Nguồn" });
    const b = await insertStudent(admin, w.org, { label: "Hạn Chế Đích" });
    const guardianId = uuidv7();
    await admin
      .insertInto("guardians")
      .values({
        id: guardianId,
        organization_id: w.org.orgId,
        full_name: "Người Bị Hạn Chế (GIẢ LẬP)",
        name_search: "nguoi bi han che (gia lap)",
        phone_e164: "+84900111222",
        created_by: w.org.ownerUserId,
      })
      .execute();
    const rel = (studentId: string, restricted: boolean) =>
      admin
        .insertInto("guardian_relationships")
        .values({
          id: uuidv7(),
          organization_id: w.org.orgId,
          student_id: studentId,
          guardian_id: guardianId,
          relation_type: "father",
          status: restricted ? "restricted" : "active",
          restriction_reason_code: restricted ? "court_order" : null,
          recorded_by: w.org.ownerUserId,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
    await rel(a, true);
    const keptRel = await rel(b, false);
    const owner = await w.as("owner");
    const { preview, merge } = await previewAndMerge(owner, a, b);
    expect((preview.json() as Preview).guardians[0]).toMatchObject({
      outcome: "merge",
      restrictionKept: true,
    });
    expect(merge.statusCode, merge.body).toBe(200);
    const k = await admin
      .selectFrom("guardian_relationships")
      .select(["status", "restriction_reason_code"])
      .where("id", "=", keptRel.id)
      .executeTakeFirstOrThrow();
    expect(k).toEqual({ status: "restricted", restriction_reason_code: "court_order" });
  });
});

describe("concurrent merges (FR-006a: lock both profiles + preview version)", () => {
  it("two merges into the same kept profile at once → exactly one succeeds, the other must preview again", async () => {
    const owner = await w.as("owner");
    const [x, y, z] = await Promise.all(
      ["Đồng Thời X", "Đồng Thời Y", "Đồng Thời Z"].map((label) => insertStudent(admin, w.org, { label })),
    );
    const prev = async (s: string) =>
      (await owner.post(`/api/v1/students/${s}/merge-preview`, { mergeIntoId: z })).json() as Preview;
    const [px, py] = await Promise.all([prev(x!), prev(y!)]);
    const send = (s: string, p: Preview) =>
      owner.post(`/api/v1/students/${s}/merge`, {
        mergeIntoId: z,
        reason: "duplicate_profile",
        previewToken: p.previewToken,
        choices: Object.fromEntries(
          p.fields.filter((f) => f.state === "conflict").map((f) => [f.field, "kept"]),
        ),
      });
    const results = await Promise.all([send(x!, px), send(y!, py)]);
    const codes = results.map((r) => r.statusCode).sort();
    expect(codes, results.map((r) => r.body).join("\n")).toEqual([200, 409]);
    expect(results.find((r) => r.statusCode === 409)!.json().code).toBe("merge_preview_stale");
    const merged = await admin
      .selectFrom("students")
      .select("id")
      .where("id", "in", [x!, y!])
      .where("enrollment_status", "=", "merged")
      .execute();
    expect(merged).toHaveLength(1);
  });

  it("A→B and B→A at once → one succeeds, no deadlock, never both", async () => {
    const owner = await w.as("owner");
    const [a, b] = await Promise.all(
      ["Chéo A", "Chéo B"].map((label) => insertStudent(admin, w.org, { label })),
    );
    const prev = async (s: string, t: string) =>
      (await owner.post(`/api/v1/students/${s}/merge-preview`, { mergeIntoId: t })).json() as Preview;
    const [pab, pba] = await Promise.all([prev(a!, b!), prev(b!, a!)]);
    const send = (s: string, t: string, p: Preview) =>
      owner.post(`/api/v1/students/${s}/merge`, {
        mergeIntoId: t,
        reason: "duplicate_profile",
        previewToken: p.previewToken,
        choices: Object.fromEntries(
          p.fields.filter((f) => f.state === "conflict").map((f) => [f.field, "kept"]),
        ),
      });
    const results = await Promise.all([send(a!, b!, pab), send(b!, a!, pba)]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    const merged = await admin
      .selectFrom("students")
      .select("id")
      .where("id", "in", [a!, b!])
      .where("enrollment_status", "=", "merged")
      .execute();
    expect(merged).toHaveLength(1);
  });
});
