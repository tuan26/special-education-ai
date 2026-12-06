import { ImportBatch, ImportResult, ImportRowPage, MappingSuggestion } from "@sea/contracts";
import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { auditRows } from "../../support/us1.ts";
import {
  allRows,
  insertExistingProfiles,
  upload,
  uploadAndValidate,
  us7World,
  type Us7World,
} from "../../support/us7.ts";
import {
  buildSpreadsheet,
  eicar,
  macroWorkbook,
  type FixtureManifest,
} from "../../fixtures/imports/build.ts";

// T124 (TC-10, TC-11, SC-002, FR-056 → FR-061): full batch with the 3 synthetic styles — errors on the right
// row/column/reason, duplicates with existing records / inside the file / guardians, decisions skip / fill_empty /
// create_new, never overwrite or merge, out-of-scope branch = error, diagnosis column refused, real-data lock,
// imported relationships always unverified.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us7World;
let existing: string[];

const ERROR_COLUMN: Record<string, number> = {
  fullName: 0,
  dateOfBirth: 1,
  branch: 3,
  startDate: 4,
  guardianPhone: 6,
  relation: 7,
};
const fileRow = (m: { rowNumber: number }) => m.rowNumber + 1; // header is row 1

beforeAll(async () => {
  w = await us7World(admin, appDb, "NhapLo");
  existing = await insertExistingProfiles(admin, w);
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

function expectManifest(rows: Awaited<ReturnType<typeof allRows>>, manifest: FixtureManifest) {
  expect(rows).toHaveLength(150);
  const byRow = new Map(rows.map((r) => [r.rowNumber, r]));
  for (const m of manifest.rows) {
    const r = byRow.get(fileRow(m))!;
    if (m.kind === "error") {
      expect(r.status, `row ${fileRow(m)}`).toBe("error");
      const errors = r.issues.filter((i) => i.severity === "error");
      expect(
        errors.map((i) => [i.code, i.column]),
        `row ${fileRow(m)}`,
      ).toContainEqual([m.error!.code, ERROR_COLUMN[m.error!.field]]);
      for (const e of errors) expect(e.messageVi.length).toBeGreaterThan(10);
    } else if (m.kind === "existing_duplicate") {
      expect(r.status).toBe("duplicate");
      expect(r.decision).toBe("skip");
      expect(r.duplicateCandidates).toContainEqual(
        expect.objectContaining({ kind: "existing", studentId: existing[m.existingIndex!], inScope: true }),
      );
    } else if (m.kind === "in_file_duplicate") {
      if (m.pairOf! < m.rowNumber) {
        expect(r.status).toBe("duplicate");
        expect(r.duplicateCandidates).toContainEqual(
          expect.objectContaining({ kind: "in_file", rowNumber: m.pairOf! + 1 }),
        );
      } else expect(["valid", "warning"]).toContain(r.status);
    } else {
      expect(["valid", "warning"], `row ${fileRow(m)} ${JSON.stringify(r.issues)}`).toContain(r.status);
    }
  }
}

describe("style A (xlsx, accented headers, dd/mm/yyyy) by the owner", () => {
  let batchId: string;
  let manifest: FixtureManifest;
  let fileA: Awaited<ReturnType<typeof buildSpreadsheet>>;

  it("suggests the mapping, validates, reports errors by row/column/reason and duplicates", async () => {
    const owner = await w.as("owner");
    const file = (fileA = await buildSpreadsheet("A"));
    manifest = file.manifest;
    const up = await upload(w, owner, "/api/v1/imports", file.fileName, file.buffer);
    expect(up.statusCode, up.body).toBe(201);
    batchId = up.json().batchId;
    expect(up.json().status).toBe("checking");
    await w.drain();
    const b1 = ImportBatch.parse((await owner.get(`/api/v1/imports/${batchId}`)).json());
    expect(b1).toMatchObject({
      status: "ready_for_review",
      rowCount: 150,
      fileFormat: "xlsx",
      sheetName: "Danh sách trẻ",
    });
    const sugg = MappingSuggestion.parse(
      (await owner.get(`/api/v1/imports/${batchId}/mapping-suggestion`)).json(),
    );
    expect(sugg.columns.map((c) => c.field)).toEqual([
      "student.fullName",
      "student.dateOfBirth",
      "student.gender",
      "enrollment.branch",
      "enrollment.startsOn",
      "guardian.fullName",
      "guardian.phone",
      "guardian.relation",
      "profile.interest",
      "profile.strength",
    ]);
    // No staging row exists before the mapping is confirmed (S2 values are filtered at validate, FQ-3).
    expect(
      await admin.selectFrom("import_rows").select("id").where("batch_id", "=", batchId).execute(),
    ).toHaveLength(0);

    await uploadAndValidateExisting(owner, batchId);
    const page = ImportRowPage.parse((await owner.get(`/api/v1/imports/${batchId}/rows?limit=5`)).json());
    expect(page.items).toHaveLength(5);
    const rows = await allRows(owner, batchId);
    expectManifest(rows, manifest);
    const b2 = ImportBatch.parse((await owner.get(`/api/v1/imports/${batchId}`)).json());
    expect(b2.counts.error).toBe(10);
    expect(b2.counts.duplicate).toBe(9);
    expect(b2.counts.valid + b2.counts.warning).toBe(131);
    // S2 columns of children without M1 are rejected with reasons and their values are not staged.
    const s2Row = rows.find((r) => r.rejectedFields.length > 0)!;
    expect(s2Row.rejectedFields[0]).toMatchObject({ reason: "consent_missing" });
    expect(s2Row.cells?.["8"]).toBeUndefined();
    expect(s2Row.cells?.["9"]).toBeUndefined();
    expect(b2.counts.rejectedFields).toBeGreaterThan(50);
  });

  it("imports valid/warning rows, skips duplicates by default, never touches existing children", async () => {
    const owner = await w.as("owner");
    const before = await admin
      .selectFrom("students")
      .selectAll()
      .where("id", "in", existing)
      .orderBy("id")
      .execute();
    const b = ImportBatch.parse((await owner.get(`/api/v1/imports/${batchId}`)).json());
    const c = await owner.post(`/api/v1/imports/${batchId}/confirm`, { version: b.version });
    expect(c.statusCode, c.body).toBe(202);
    expect(c.json().status).toBe("importing");
    await w.drain();
    const done = ImportBatch.parse((await owner.get(`/api/v1/imports/${batchId}`)).json());
    expect(done.status).toBe("partially_completed");
    expect(done.counts).toMatchObject({ created: 131, skipped: 9, error: 10, failed: 0, filled: 0 });
    expect(done.canUndo).toBe(true);

    const created = await admin
      .selectFrom("students")
      .select(["id", "is_synthetic", "enrollment_status"])
      .where("import_batch_id", "=", batchId)
      .execute();
    expect(created).toHaveLength(131);
    expect(created.every((s) => s.is_synthetic && s.enrollment_status === "intake")).toBe(true);
    const rels = await admin
      .selectFrom("guardian_relationships")
      .select(["verification_status", "has_consent_authority"])
      .where("import_batch_id", "=", batchId)
      .execute();
    expect(rels.length).toBe(131);
    expect(rels.every((r) => r.verification_status === "unverified" && !r.has_consent_authority)).toBe(true);
    // No S2 item for children without M1; existing children unchanged (no overwrite, no merge).
    const items = await admin
      .selectFrom("student_profile_items")
      .select("id")
      .where(
        "student_id",
        "in",
        created.map((s) => s.id),
      )
      .execute();
    expect(items).toHaveLength(0);
    expect(
      await admin.selectFrom("students").selectAll().where("id", "in", existing).orderBy("id").execute(),
    ).toEqual(before);
    // No lock left, notification sent, audit with counts only.
    expect(
      await admin.selectFrom("import_branch_locks").selectAll().where("batch_id", "=", batchId).execute(),
    ).toHaveLength(0);
    const notes = await admin
      .selectFrom("in_app_notifications")
      .select("kind")
      .where("ref_id", "=", batchId)
      .execute();
    expect(notes.map((n) => n.kind)).toEqual(["import.finished"]);
    const audit = await auditRows(admin, w.org.orgId, "import.completed", batchId);
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit[0])).not.toMatch(/GIẢ LẬP|\+849/);
    const result = ImportResult.parse((await owner.get(`/api/v1/imports/${batchId}/result`)).json());
    expect(result.counts.created).toBe(131);
    expect(result.rejectedFields.length).toBe(done.counts.rejectedFields);
    expect(result.guidanceVi.join(" ")).toMatch(/đồng ý lưu hồ sơ giáo dục/);
  });

  it("US7-4: the same file again is recognised; every row matches an existing child → nothing created", async () => {
    const owner = await w.as("owner");
    const { batchId: again } = await uploadAndValidate(w, owner, fileA);
    const b = ImportBatch.parse((await owner.get(`/api/v1/imports/${again}`)).json());
    expect(b.previousImport?.batchId).toBe(batchId);
    const rows = await allRows(owner, again);
    expect(rows.filter((r) => r.status === "duplicate")).toHaveLength(140);
    expect((await owner.post(`/api/v1/imports/${again}/confirm`, { version: b.version })).statusCode).toBe(
      202,
    );
    await w.drain();
    const done = ImportBatch.parse((await owner.get(`/api/v1/imports/${again}`)).json());
    expect(done.counts.created).toBe(0);
    expect(
      await admin.selectFrom("students").select("id").where("organization_id", "=", w.org.orgId).execute(),
    ).toHaveLength(6 + 131);
  });
});

async function uploadAndValidateExisting(owner: Awaited<ReturnType<Us7World["as"]>>, batchId: string) {
  const s = MappingSuggestion.parse(
    (await owner.get(`/api/v1/imports/${batchId}/mapping-suggestion`)).json(),
  );
  const m = await owner.post(`/api/v1/imports/${batchId}/mapping`, {
    mapping: s.columns.map((c) => ({ index: c.index, field: c.field })),
    dateFormat: "dmy",
    s2SourceCodes: { "profile.interest": "N4_PARENT_REPORTED", "profile.strength": "N3_TEACHER_OBSERVATION" },
  });
  expect(m.statusCode, m.body).toBe(202);
  await w.drain();
}

describe("decisions on possible duplicates (FR-059)", () => {
  it("fill_empty writes only empty fields of the chosen child; create_new creates; skip creates nothing", async () => {
    const owner = await w.as("owner");
    const file = await buildSpreadsheet("C", 77); // different children, same layout
    const { batchId } = await uploadAndValidate(w, owner, file, { dateFormat: "auto" });
    const rows = await allRows(owner, batchId);
    const importable = rows.filter((r) => r.status === "valid" || r.status === "warning").length;
    const ex = file.manifest.rows.filter((m) => m.kind === "existing_duplicate");
    const pair = file.manifest.rows.find((m) => m.kind === "in_file_duplicate" && m.pairOf! < m.rowNumber)!;
    const exRow = rows.find((r) => r.rowNumber === fileRow(ex[0]!))!;
    expect(exRow.status).toBe("duplicate");
    const target = existing[ex[0]!.existingIndex!]!;
    // fill_empty needs an in-scope candidate of THIS row.
    const bad = await owner.post(`/api/v1/imports/${batchId}/rows/${exRow.rowNumber}/decision`, {
      decision: "fill_empty",
      targetStudentId: existing[ex[1]!.existingIndex!],
    });
    expect(bad.statusCode).toBe(400);
    const ok = await owner.post(`/api/v1/imports/${batchId}/rows/${exRow.rowNumber}/decision`, {
      decision: "fill_empty",
      targetStudentId: target,
    });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json()).toMatchObject({ decision: "fill_empty", targetStudentId: target });
    const cn = await owner.post(`/api/v1/imports/${batchId}/rows/${fileRow(pair)}/decision`, {
      decision: "create_new",
    });
    expect(cn.statusCode, cn.body).toBe(200);
    // A non-duplicate row cannot take a decision.
    const valid = rows.find((r) => r.status === "valid" || r.status === "warning")!;
    expect(
      (await owner.post(`/api/v1/imports/${batchId}/rows/${valid.rowNumber}/decision`, { decision: "skip" }))
        .statusCode,
    ).toBe(400);

    const genderBefore = await admin
      .selectFrom("student_details")
      .select("gender")
      .where("student_id", "=", target)
      .executeTakeFirstOrThrow();
    expect(genderBefore.gender).toBeNull();
    const b = ImportBatch.parse((await owner.get(`/api/v1/imports/${batchId}`)).json());
    expect((await owner.post(`/api/v1/imports/${batchId}/confirm`, { version: b.version })).statusCode).toBe(
      202,
    );
    await w.drain();
    const done = ImportBatch.parse((await owner.get(`/api/v1/imports/${batchId}`)).json());
    expect(done.counts.filled).toBe(1);
    expect(done.counts.created).toBe(importable + 1);
    const t = await admin
      .selectFrom("students as s")
      .innerJoin("student_details as d", "d.student_id", "s.id")
      .select(["s.full_name", "d.gender", "d.date_of_birth"])
      .where("s.id", "=", target)
      .executeTakeFirstOrThrow();
    expect(t.full_name).toMatch(/Hồ Sơ Có Sẵn/); // name never overwritten
    const filledRow = (await allRows(owner, batchId)).find((r) => r.rowNumber === exRow.rowNumber)!;
    expect(filledRow.result).toBe("filled");
    // The guardian of the row was added to the existing child, unverified.
    const rel = await admin
      .selectFrom("guardian_relationships")
      .select(["verification_status"])
      .where("student_id", "=", target)
      .execute();
    expect(rel.every((r) => r.verification_status === "unverified")).toBe(true);
  });
});

describe("scope, refused columns and files", () => {
  it("a branch manager: rows of another branch are errors (FR-061)", async () => {
    const manager = await w.as("managerA");
    const { batchId } = await uploadAndValidate(w, manager, await buildSpreadsheet("B", 91));
    const rows = await allRows(manager, batchId);
    const outside = rows.filter((r) => r.issues.some((i) => i.code === "branch_out_of_scope"));
    expect(outside.length).toBeGreaterThan(20);
    expect(outside.every((r) => r.status === "error")).toBe(true);
    // The owner sees every batch; another manager does not see this one (creator or owner).
    expect((await (await w.as("owner")).get(`/api/v1/imports/${batchId}`)).statusCode).toBe(200);
    expect((await (await w.as("managerB")).get(`/api/v1/imports/${batchId}`)).statusCode).toBe(404);
    expect((await (await w.as("teacherA")).get(`/api/v1/imports/${batchId}`)).statusCode).toBe(404);
    expect((await (await w.as("teacherA")).get("/api/v1/imports")).statusCode).toBe(404);
  });

  it("US7-5: a diagnosis column is flagged and cannot be mapped", async () => {
    const owner = await w.as("owner");
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("DS");
    ws.addRow(["Họ tên", "Ngày sinh", "Chi nhánh", "Ngày bắt đầu", "Chẩn đoán"]);
    ws.addRow(["Bé Chẩn (GIẢ LẬP)", "01/02/2020", "Chi nhánh 1", "01/09/2025", "nội dung giả lập"]);
    const up = await upload(
      w,
      owner,
      "/api/v1/imports",
      "chan-doan.xlsx",
      Buffer.from(await wb.xlsx.writeBuffer()),
    );
    const batchId = up.json().batchId as string;
    await w.drain();
    const s = MappingSuggestion.parse(
      (await owner.get(`/api/v1/imports/${batchId}/mapping-suggestion`)).json(),
    );
    expect(s.columns[4]).toMatchObject({ forbidden: true, field: null });
    const m = await owner.post(`/api/v1/imports/${batchId}/mapping`, {
      mapping: [
        ...s.columns.slice(0, 4).map((c) => ({ index: c.index, field: c.field })),
        { index: 4, field: "profile.supportNeed" },
      ],
      s2SourceCodes: { "profile.supportNeed": "N4_PARENT_REPORTED" },
    });
    expect(m.statusCode).toBe(400);
    expect(m.body).toMatch(/chẩn đoán/);
  });

  it("administrative staff cannot map S2 columns (HC: S0–S1 only)", async () => {
    const hc = await w.as("adminStaff");
    const up = await upload(w, hc, "/api/v1/imports", "a.csv", (await buildSpreadsheet("C", 5)).buffer);
    const batchId = up.json().batchId as string;
    await w.drain();
    const s = MappingSuggestion.parse((await hc.get(`/api/v1/imports/${batchId}/mapping-suggestion`)).json());
    expect(s.columns.filter((c) => c.field?.startsWith("profile."))).toHaveLength(0);
    expect(s.fields.find((f) => f.field === "profile.interest")?.allowed).toBe(false);
    const m = await hc.post(`/api/v1/imports/${batchId}/mapping`, {
      mapping: s.columns.map((c) => ({ index: c.index, field: c.suggested })),
      s2SourceCodes: { "profile.interest": "N4_PARENT_REPORTED", "profile.strength": "N4_PARENT_REPORTED" },
    });
    expect(m.statusCode).toBe(400);
  });

  it("macro workbook → 422 file_rejected (nothing stored); EICAR → batch failed `malware`", async () => {
    const owner = await w.as("owner");
    const filesBefore = await admin
      .selectFrom("file_objects")
      .select("id")
      .where("organization_id", "=", w.org.orgId)
      .execute();
    const macro = await macroWorkbook();
    const r = await upload(w, owner, "/api/v1/imports", macro.fileName, macro.buffer);
    expect(r.statusCode).toBe(422);
    expect(r.json()).toMatchObject({
      code: "file_rejected",
      errors: [{ path: "file", message: "file_rejected_macro" }],
    });
    expect(r.body).not.toMatch(/macro-GIA-LAP/);
    expect(
      await admin
        .selectFrom("file_objects")
        .select("id")
        .where("organization_id", "=", w.org.orgId)
        .execute(),
    ).toHaveLength(filesBefore.length);

    const e = await upload(w, owner, "/api/v1/imports", "eicar.csv", eicar());
    expect(e.statusCode, e.body).toBe(201);
    await w.drain();
    const b = ImportBatch.parse((await owner.get(`/api/v1/imports/${e.json().batchId}`)).json());
    expect(b).toMatchObject({ status: "failed", failureCode: "malware" });
    expect(b.failureMessage).toMatch(/mã độc/);
  });

  it("US7-6: a real (non-synthetic) organization without the platform switch cannot import", async () => {
    const owner = await w.as("owner");
    await admin
      .updateTable("organizations")
      .set({ is_synthetic: false })
      .where("id", "=", w.org.orgId)
      .execute();
    try {
      const r = await upload(w, owner, "/api/v1/imports", "c.csv", (await buildSpreadsheet("C", 3)).buffer);
      expect(r.statusCode).toBe(409);
      expect(r.json().code).toBe("real_data_locked");
    } finally {
      await admin
        .updateTable("organizations")
        .set({ is_synthetic: true })
        .where("id", "=", w.org.orgId)
        .execute();
    }
  });
});
