import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  buildRows,
  buildSpreadsheet,
  eicar,
  formulaAndExternalLinkWorkbook,
  macroWorkbook,
  oversizedZip,
  readZipEntries,
  SYNTHETIC_TAG,
} from "../../fixtures/imports/build.ts";

// T006: the synthetic import fixtures have the documented shape (150 rows, 10 errors, 6 existing duplicates,
// 3 in-file pairs), every name is tagged GIẢ LẬP, and hostile samples carry the markers the pre-checks look for.
describe("import fixtures (synthetic)", () => {
  it("builds 150 deterministic rows with the documented mix", () => {
    const { rows, manifest } = buildRows();
    expect(rows).toHaveLength(150);
    expect(manifest.counts).toEqual({ valid: 128, error: 10, existing_duplicate: 6, in_file_duplicate: 6 });
    expect(buildRows().rows).toEqual(rows);
    for (const m of manifest.rows.filter((x) => x.kind === "in_file_duplicate")) {
      expect(manifest.rows[m.pairOf! - 1]!.pairOf).toBe(m.rowNumber);
    }
    const named = rows.filter((r) => r.fullName.trim() !== "");
    expect(named.every((r) => r.fullName.toUpperCase().includes(SYNTHETIC_TAG.toUpperCase()))).toBe(true);
    expect(rows.every((r) => r.guardianName.includes(SYNTHETIC_TAG))).toBe(true);
  });

  it("writes three styles with different headers and date formats", async () => {
    const a = await buildSpreadsheet("A");
    const b = await buildSpreadsheet("B");
    const c = await buildSpreadsheet("C");
    const headerOf = async (buf: Buffer) => {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf as unknown as ArrayBuffer);
      const ws = wb.worksheets[0]!;
      return { header: ws.getRow(1).values as unknown[], dob: ws.getRow(2).getCell(2).value };
    };
    const ha = await headerOf(a.buffer);
    const hb = await headerOf(b.buffer);
    expect(ha.header).toContain("Họ và tên trẻ");
    expect(typeof ha.dob).toBe("string");
    expect(hb.header).toContain("Ho ten");
    expect(hb.dob).toBeInstanceOf(Date);
    expect(c.buffer.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    const csv = c.buffer.toString("utf8");
    expect(csv.split("\r\n")[0]).toContain("Tên học sinh;Sinh ngày");
    expect(csv.split("\r\n").filter((l) => l.length > 0)).toHaveLength(151);
  });

  it("hostile samples carry the markers the pre-checks detect", async () => {
    expect(eicar().toString("ascii")).toMatch(/^X5O!P%@AP.*EICAR-STANDARD-ANTIVIRUS-TEST-FILE!\$H\+H\*$/);
    const macro = await readZipEntries((await macroWorkbook()).buffer);
    expect(macro.some((e) => e.name === "xl/vbaProject.bin")).toBe(true);
    expect(macro.find((e) => e.name === "[Content_Types].xml")!.data.toString()).toContain("macroEnabled");
    const formula = await readZipEntries((await formulaAndExternalLinkWorkbook()).buffer);
    expect(formula.some((e) => e.name.startsWith("xl/externalLinks/"))).toBe(true);
    expect(formula.find((e) => e.name === "xl/worksheets/sheet1.xml")!.data.toString()).toContain("<f>");
    const bomb = await oversizedZip(2 * 1024 * 1024);
    expect(bomb.buffer.length).toBeLessThan(64 * 1024);
  });
});
