import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signIn } from "../../support/auth.ts";
import { dbAs } from "../../support/db.ts";
import { Browser } from "../../support/http.ts";
import { uploadAndValidate, us7World, type Us7World } from "../../support/us7.ts";

// T127 (FR-058, FR-061): the error report neutralises spreadsheet formulas, expires 24 h after the mapping was
// confirmed; the source file and staged values are removed 7 days after upload (and at once when cancelled — T125).
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us7World;
let batchId: string;

beforeAll(async () => {
  w = await us7World(admin, appDb, "NhapLuuTru");
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

const DANGEROUS = ["=", "+", "-", "@", "\t", "\r"];

async function injectionFile() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Danh sách trẻ");
  ws.addRow([
    "Họ và tên trẻ",
    "Ngày sinh",
    "Chi nhánh",
    "Ngày bắt đầu học",
    "Họ tên người giám hộ",
    "Số điện thoại người giám hộ",
    "Quan hệ với trẻ",
  ]);
  ws.addRow([
    "Bé Hợp Lệ (GIẢ LẬP)",
    "01/02/2020",
    "Chi nhánh 1",
    "01/09/2025",
    "Mẹ Bé (GIẢ LẬP)",
    "0900 000 101",
    "Mẹ",
  ]);
  ws.addRow([
    "Bé Số Lạ (GIẢ LẬP)",
    "01/02/2020",
    "Chi nhánh 1",
    "01/09/2025",
    "Mẹ Bé (GIẢ LẬP)",
    '=HYPERLINK("http://vi-du.invalid","bam")',
    "Mẹ",
  ]);
  ws.addRow(["Bé Ngày Lạ (GIẢ LẬP)", "+cmd|' /C calc'!A0", "Chi nhánh 1", "01/09/2025", "", "", ""]);
  ws.addRow(["Bé Chi Nhánh (GIẢ LẬP)", "01/02/2020", "@SUM(1+1)", "01/09/2025", "", "", ""]);
  ws.addRow(["Bé Âm (GIẢ LẬP)", "01/02/2020", "Chi nhánh 1", "-2+3", "", "", ""]);
  // A real formula cell: the stored value is used and the row gets a "formula" warning.
  const r = ws.addRow(["", "01/02/2020", "Chi nhánh 1", "01/09/2025", "", "", ""]);
  r.getCell(1).value = { formula: 'CONCAT("Bé Công Thức"," (GIẢ LẬP)")', result: "Bé Công Thức (GIẢ LẬP)" };
  return { fileName: "chen-cong-thuc.xlsx", buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
}

/** Minimal RFC 4180 reader for the report (quoted cells may contain commas / quotes). */
function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\r" && text[i + 1] === "\n") {
      row.push(cell);
      out.push(row);
      row = [];
      cell = "";
      i++;
    } else cell += c;
  }
  return out;
}

describe("error report (FR-058)", () => {
  it("lists row / column / reason and neutralises every formula-like cell", async () => {
    const owner = await w.as("owner");
    ({ batchId } = await uploadAndValidate(w, owner, await injectionFile()));
    const r = await owner.get(`/api/v1/imports/${batchId}/error-report`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.headers["content-type"]).toMatch(/text\/csv/);
    expect(r.headers["cache-control"]).toBe("no-store");
    const raw = r.rawPayload;
    expect([...raw.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // BOM so Excel reads UTF-8
    const lines = parseCsv(raw.subarray(3).toString("utf8"));
    expect(lines[0]).toEqual(["Dòng", "Cột", "Mã lý do", "Lý do", "Giá trị ô lỗi"]);
    const body = lines.slice(1);
    expect(body.length).toBeGreaterThanOrEqual(5);
    for (const l of body)
      for (const c of l) expect(DANGEROUS.includes(c[0] ?? ""), JSON.stringify(l)).toBe(false);
    const byRow = (n: number) => body.filter((l) => l[0] === String(n));
    expect(byRow(3).map((l) => [l[1], l[4]])).toContainEqual([
      "Số điện thoại người giám hộ",
      `'=HYPERLINK("http://vi-du.invalid","bam")`,
    ]);
    expect(byRow(4).map((l) => [l[1], l[4]])).toContainEqual(["Ngày sinh", "'+cmd|' /C calc'!A0"]);
    expect(byRow(5).map((l) => l[4])).toContain("'@SUM(1+1)");
    expect(byRow(6).map((l) => l[4])).toContain("'-2+3");
    expect(byRow(7).map((l) => l[2])).toContain("formula");
    expect(byRow(2)).toHaveLength(0);
    for (const l of body) expect(l[3]!.length).toBeGreaterThan(5); // Vietnamese reason
    const audit = await admin
      .selectFrom("audit_events")
      .selectAll()
      .where("action", "=", "import.error_report_downloaded")
      .where("target_id", "=", batchId)
      .execute();
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit)).not.toMatch(/HYPERLINK|GIẢ LẬP/);
  });

  it("is available for 24 hours after the mapping was confirmed, then 404", async () => {
    w.env.clock.advance(23 * 3600_000);
    let owner = await signIn(admin, new Browser(w.env.app), w.env.clock, w.org.ownerUserId);
    expect((await owner.get(`/api/v1/imports/${batchId}/error-report`)).statusCode).toBe(200);
    w.env.clock.advance(3600_000 + 60_000);
    owner = await signIn(admin, new Browser(w.env.app), w.env.clock, w.org.ownerUserId);
    expect((await owner.get(`/api/v1/imports/${batchId}/error-report`)).statusCode).toBe(404);
    // The batch itself is still readable (only the report expired).
    expect((await owner.get(`/api/v1/imports/${batchId}`)).statusCode).toBe(200);
  });
});

describe("source file and staging purge (FR-061)", () => {
  it("7 days after upload: staged values and the source file are removed, statuses and reasons stay", async () => {
    const before = await admin
      .selectFrom("import_batches as b")
      .innerJoin("file_objects as f", "f.id", "b.source_file_id")
      .select(["b.purge_after", "b.created_at", "f.id as fileId", "f.storage_key"])
      .where("b.id", "=", batchId)
      .executeTakeFirstOrThrow();
    // purge_after = upload time + 7 days, both on the DATABASE clock (the clock imports_job_purge compares with).
    const delta = new Date(before.purge_after).getTime() - new Date(before.created_at).getTime();
    expect(delta).toBe(7 * 24 * 3600_000);
    expect(w.env.storage.files.has(before.storage_key)).toBe(true);
    // The purge function compares with the database clock: move the deadline into the past (= 7 days later).
    await admin
      .updateTable("import_batches")
      .set({ purge_after: new Date("2000-01-01") })
      .where("id", "=", batchId)
      .execute();
    w.env.clock.advance(24 * 3600_000); // a new day → the daily purge is enqueued again by the next visit
    const owner = await signIn(admin, new Browser(w.env.app), w.env.clock, w.org.ownerUserId);
    expect((await owner.get("/api/v1/imports")).statusCode).toBe(200);
    expect(w.env.queue.sent.map((j) => j.name)).toContain("imports.purge");
    await w.drain();

    const after = await admin
      .selectFrom("import_batches")
      .select(["purged_at", "source_file_id", "mapping", "status"])
      .where("id", "=", batchId)
      .executeTakeFirstOrThrow();
    expect(after).toMatchObject({ source_file_id: null, mapping: null, status: "ready_for_review" });
    expect(after.purged_at).not.toBeNull();
    const rows = await admin
      .selectFrom("import_rows")
      .select(["raw", "normalized", "filled_fields", "status", "issues"])
      .where("batch_id", "=", batchId)
      .execute();
    expect(rows.length).toBe(6);
    expect(rows.every((r) => r.raw === null && r.normalized === null && r.filled_fields === null)).toBe(true);
    expect(rows.filter((r) => r.status === "error").length).toBeGreaterThanOrEqual(4);
    expect(JSON.stringify(rows)).not.toMatch(/GIẢ LẬP|HYPERLINK/);
    const f = await admin
      .selectFrom("file_objects")
      .select("deleted_at")
      .where("id", "=", before.fileId)
      .executeTakeFirstOrThrow();
    expect(f.deleted_at).not.toBeNull();
    expect(w.env.storage.files.has(before.storage_key)).toBe(false);
    // A purged batch can no longer be confirmed or reported on.
    expect((await owner.get(`/api/v1/imports/${batchId}/error-report`)).statusCode).toBe(404);
    const v = (await owner.get(`/api/v1/imports/${batchId}`)).json().version as number;
    expect((await owner.post(`/api/v1/imports/${batchId}/confirm`, { version: v })).statusCode).toBe(409);
  });
});
