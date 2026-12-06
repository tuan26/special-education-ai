import { ImportBatch, ImportResult } from "@sea/contracts";
import ExcelJS from "exceljs";
import { PassThrough } from "node:stream";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  insertConsent,
  insertFormVersion,
  insertGuardianRelationship,
} from "../../support/consent-fixtures.ts";
import { dbAs } from "../../support/db.ts";
import {
  allRows,
  insertExistingProfiles,
  uploadAndValidate,
  us7World,
  type Us7World,
} from "../../support/us7.ts";
import { EXISTING_PROFILES } from "../../fixtures/imports/build.ts";

// T126 (TC-31, FQ-3, FR-056, FR-058, FR-060, SC-016): S2 columns (interest / strength / support need) are applied
// only to children that have M1 at the time of applying. Otherwise the field is rejected with a reason, shown in
// the preview and the result, and the VALUE is never stored (staging, logs, audit, error report).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
const logs: string[] = [];
let w: Us7World;
let existing: string[];
let form: string;
const rel: Record<number, string> = {};

const secret = (tag: string) => `BIMAT-${tag}-GIA-LAP`;
const dmy = (iso: string) => iso.split("-").reverse().join("/");

beforeAll(async () => {
  const sink = new PassThrough();
  sink.on("data", (c: Buffer) => logs.push(c.toString("utf8")));
  w = await us7World(admin, appDb, "NhapS2", { logDestination: sink });
  existing = await insertExistingProfiles(admin, w);
  form = await insertFormVersion(admin, w.org.orgId, w.org.ownerUserId);
  for (const i of [0, 1, 2])
    rel[i] = await insertGuardianRelationship(admin, w.org.orgId, existing[i]!, w.org.ownerUserId);
  // Children 0 and 1 have M1; child 2 has a guardian but no M1 yet.
  for (const i of [0, 1])
    await insertConsent(
      admin,
      w.org.orgId,
      existing[i]!,
      rel[i]!,
      form,
      w.org.ownerUserId,
      { M1_EDUCATION_RECORD: "granted" },
      60,
    );
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

/** Rows 2–4 = existing children 0, 1, 2; row 5 = a new child. */
async function s2File() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Danh sách trẻ");
  ws.addRow(["Họ và tên trẻ", "Ngày sinh", "Chi nhánh", "Ngày bắt đầu học", "Sở thích", "Điểm mạnh"]);
  for (const i of [0, 1, 2]) {
    const p = EXISTING_PROFILES[i]!;
    ws.addRow([
      p.fullName,
      dmy(p.dateOfBirth),
      "Chi nhánh 1",
      "01/09/2025",
      secret(`ST${i}`),
      secret(`DM${i}`),
    ]);
  }
  ws.addRow([
    "Bé Mới Nhập (GIẢ LẬP)",
    "05/06/2020",
    "Chi nhánh 1",
    "01/09/2025",
    secret("ST9"),
    secret("DM9"),
  ]);
  return { fileName: "s2.xlsx", buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
}

const itemsOf = (studentId: string) =>
  admin
    .selectFrom("student_profile_items")
    .select(["kind", "content", "source_code", "status"])
    .where("student_id", "=", studentId)
    .where("status", "=", "active")
    .execute();

async function stagedText(batchId: string) {
  const rows = await admin
    .selectFrom("import_rows")
    .select(["raw", "normalized", "filled_fields", "rejected_fields", "issues", "result_refs"])
    .where("batch_id", "=", batchId)
    .execute();
  return JSON.stringify(rows);
}

async function auditText() {
  return JSON.stringify(
    await admin.selectFrom("audit_events").selectAll().where("organization_id", "=", w.org.orgId).execute(),
  );
}

describe("S2 columns need M1 at apply time (FQ-3)", () => {
  let batchId: string;

  it("preview: S2 kept only for a single in-scope match with M1; rejected fields carry a reason, no value", async () => {
    const owner = await w.as("owner");
    ({ batchId } = await uploadAndValidate(w, owner, await s2File()));
    const rows = await allRows(owner, batchId);
    const by = new Map(rows.map((r) => [r.rowNumber, r]));
    // Children with M1: duplicates of an existing child, S2 cells kept for a possible fill_empty.
    for (const n of [2, 3]) {
      expect(by.get(n)!.status).toBe("duplicate");
      expect(by.get(n)!.rejectedFields).toEqual([]);
      expect(by.get(n)!.cells?.["4"]).toBe(secret(`ST${n - 2}`));
    }
    // Child without M1 and the new child: both S2 fields rejected (consent_missing), values not staged.
    for (const [n, tag] of [
      [4, "2"],
      [5, "9"],
    ] as const) {
      const r = by.get(n)!;
      expect(r.rejectedFields.map((f) => [f.column, f.field, f.reason])).toEqual([
        [4, "profile.interest", "consent_missing"],
        [5, "profile.strength", "consent_missing"],
      ]);
      expect(r.cells?.["4"]).toBeUndefined();
      expect(r.cells?.["5"]).toBeUndefined();
      expect(JSON.stringify(r)).not.toContain(secret(`ST${tag}`));
    }
    expect(by.get(5)!.status).toBe("warning");
    const text = await stagedText(batchId);
    for (const t of ["ST2", "DM2", "ST9", "DM9"]) expect(text).not.toContain(secret(t));
    const b = ImportBatch.parse((await owner.get(`/api/v1/imports/${batchId}`)).json());
    expect(b.counts.rejectedFields).toBe(4);
  });

  it("apply: M1 present → items created; M1 withdrawn between validate and apply → consent_withdrawn", async () => {
    const owner = await w.as("owner");
    for (const [row, i] of [
      [2, 0],
      [3, 1],
    ] as const) {
      const d = await owner.post(`/api/v1/imports/${batchId}/rows/${row}/decision`, {
        decision: "fill_empty",
        targetStudentId: existing[i],
      });
      expect(d.statusCode, d.body).toBe(200);
    }
    // The parent of child 1 withdraws M1 after the preview was checked.
    await insertConsent(admin, w.org.orgId, existing[1]!, rel[1]!, form, w.org.ownerUserId, {
      M1_EDUCATION_RECORD: "withdrawn",
    });
    const v = ImportBatch.parse((await owner.get(`/api/v1/imports/${batchId}`)).json()).version;
    expect((await owner.post(`/api/v1/imports/${batchId}/confirm`, { version: v })).statusCode).toBe(202);
    await w.drain();

    const ok = await itemsOf(existing[0]!);
    expect(ok.map((i) => [i.kind, i.content, i.source_code]).sort()).toEqual(
      [
        ["interest", secret("ST0"), "N4_PARENT_REPORTED"],
        ["strength", secret("DM0"), "N4_PARENT_REPORTED"],
      ].sort(),
    );
    expect(await itemsOf(existing[1]!)).toHaveLength(0);
    expect(await itemsOf(existing[2]!)).toHaveLength(0);
    const created = await admin
      .selectFrom("students")
      .select("id")
      .where("import_batch_id", "=", batchId)
      .execute();
    expect(created).toHaveLength(1);
    expect(await itemsOf(created[0]!.id)).toHaveLength(0);

    const result = ImportResult.parse((await owner.get(`/api/v1/imports/${batchId}/result`)).json());
    const reasons = result.rejectedFields.map((f) => [f.rowNumber, f.field, f.reason]);
    expect(reasons).toEqual(
      expect.arrayContaining([
        [3, "profile.interest", "consent_withdrawn"],
        [3, "profile.strength", "consent_withdrawn"],
        [4, "profile.interest", "consent_missing"],
        [5, "profile.strength", "consent_missing"],
      ]),
    );
    expect(result.rejectedFields.every((f) => f.columnHeader)).toBe(true);
    expect(result.guidanceVi.join(" ")).toMatch(/đồng ý lưu hồ sơ giáo dục/);
    expect(result.guidanceVi.join(" ")).not.toMatch(/\bM[1-5]\b/); // no internal codes in copy (FR-081a)
    expect(JSON.stringify(result)).not.toMatch(/BIMAT-/);
  });

  it("rejected values are nowhere: staging, filled fields, audit, technical logs, error report", async () => {
    const owner = await w.as("owner");
    const staged = await stagedText(batchId);
    expect(logs.length).toBeGreaterThan(0); // request logs were captured, so the scan below means something
    for (const t of ["ST1", "DM1", "ST2", "DM2", "ST9", "DM9"]) {
      expect(staged, t).not.toContain(secret(t));
      expect(logs.join(""), t).not.toContain(secret(t));
    }
    expect(await auditText()).not.toMatch(/BIMAT-/);
    const report = await owner.get(`/api/v1/imports/${batchId}/error-report`);
    expect(report.statusCode, report.body).toBe(200);
    expect(report.body).toContain("Sở thích"); // column header + reason, never the value
    expect(report.body).not.toMatch(/BIMAT-/);
    expect(logs.join("")).not.toMatch(/BIMAT-/);
  });

  it("re-import after M1 is recorded, twice: the new child's fields are added once, no duplicate items", async () => {
    const owner = await w.as("owner");
    await insertConsent(admin, w.org.orgId, existing[2]!, rel[2]!, form, w.org.ownerUserId, {
      M1_EDUCATION_RECORD: "granted",
    });
    for (let round = 0; round < 2; round++) {
      const { batchId: again } = await uploadAndValidate(w, owner, await s2File());
      for (const [row, i] of [
        [2, 0],
        [4, 2],
      ] as const) {
        const d = await owner.post(`/api/v1/imports/${again}/rows/${row}/decision`, {
          decision: "fill_empty",
          targetStudentId: existing[i],
        });
        expect(d.statusCode, d.body).toBe(200);
      }
      const v = ImportBatch.parse((await owner.get(`/api/v1/imports/${again}`)).json()).version;
      expect((await owner.post(`/api/v1/imports/${again}/confirm`, { version: v })).statusCode).toBe(202);
      await w.drain();
      expect(ImportBatch.parse((await owner.get(`/api/v1/imports/${again}`)).json()).counts.failed).toBe(0);
    }
    expect(await itemsOf(existing[0]!)).toHaveLength(2);
    const two = await itemsOf(existing[2]!);
    expect(two.map((i) => i.content).sort()).toEqual([secret("DM2"), secret("ST2")]);
    expect(logs.join("")).not.toMatch(/BIMAT-/);
  });
});
