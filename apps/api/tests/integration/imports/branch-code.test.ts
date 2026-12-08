import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbAs } from "../../support/db.ts";
import { allRows, uploadAndValidate, us7World, type Us7World } from "../../support/us7.ts";

// 002 T192 (FR-078a): the Excel branch column accepts the branch code (any letter case) or the branch name.
const admin = dbAs("admin");
const appDb = dbAs("app_user");
let w: Us7World;

beforeAll(async () => {
  w = await us7World(admin, appDb, "NhapMaCN");
  await admin.updateTable("branches").set({ code: "HN-01" }).where("id", "=", w.org.branchA).execute();
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("import: branch by code or name", () => {
  it("code, lower-case code and name resolve to the branch; an unknown code is an error", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Danh sách trẻ");
    ws.addRow(["Họ và tên trẻ", "Ngày sinh", "Chi nhánh", "Ngày bắt đầu học"]);
    ws.addRow(["Bé Mã Một (GIẢ LẬP)", "05/06/2020", "HN-01", "01/09/2025"]);
    ws.addRow(["Bé Mã Hai (GIẢ LẬP)", "06/06/2020", "hn-01", "01/09/2025"]);
    ws.addRow(["Bé Tên Ba (GIẢ LẬP)", "07/06/2020", "Chi nhánh 1", "01/09/2025"]);
    ws.addRow(["Bé Sai Mã (GIẢ LẬP)", "08/06/2020", "ZZ-99", "01/09/2025"]);
    const owner = await w.as("owner");
    const { batchId } = await uploadAndValidate(w, owner, {
      fileName: "ma-chi-nhanh.xlsx",
      buffer: Buffer.from(await wb.xlsx.writeBuffer()),
    });
    const rows = new Map((await allRows(owner, batchId)).map((r) => [r.rowNumber, r]));
    for (const n of [2, 3, 4]) expect(["valid", "warning"], `row ${n}`).toContain(rows.get(n)!.status);
    expect(rows.get(5)!.status).toBe("error");
    expect(rows.get(5)!.issues.map((i) => i.code)).toContain("unknown_branch");
    const staged = await admin
      .selectFrom("import_rows")
      .select(["row_number", "normalized"])
      .where("batch_id", "=", batchId)
      .where("row_number", "in", [2, 3, 4])
      .execute();
    for (const r of staged)
      expect((r.normalized as { enrollment?: { branchId?: string } }).enrollment?.branchId).toBe(
        w.org.branchA,
      );
  });
});
