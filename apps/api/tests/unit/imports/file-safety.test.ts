import ExcelJS from "exceljs";
import { ZipArchive } from "archiver";
import { describe, expect, it } from "vitest";
import {
  IMPORT_MAX_BYTES,
  precheckUpload,
  UploadRejectedError,
} from "../../../src/modules/imports/application/upload-check.ts";
import {
  MAX_DATA_ROWS,
  ReadError,
  spreadsheetReader,
} from "../../../src/modules/imports/infra/xlsx-reader.ts";
import {
  countInflatedBytes,
  inspectZip,
  ZIP_LIMITS,
} from "../../../src/modules/imports/infra/zip-inspect.ts";
import { fakeScanner } from "../../../src/modules/platform/index.ts";
import {
  buildSpreadsheet,
  eicar,
  formulaAndExternalLinkWorkbook,
  macroWorkbook,
  oversizedZip,
  readZipEntries,
  toStream,
} from "../../fixtures/imports/build.ts";

// T121 (TC-24, FR-056, FR-056a): only .xlsx/.csv by content; macro / binary / OLE workbooks refused; ZIP limits
// (entries, inflated size, ratio) checked before any parser; formulas read as stored values (row → warning);
// external links ignored; ≤ 10 MB; ≤ 5,000 data rows; EICAR caught by the scanner (only `clean` files are parsed).
async function zip(entries: { name: string; data: Buffer }[], level = 9): Promise<Buffer> {
  const a = new ZipArchive({ zlib: { level } });
  const chunks: Buffer[] = [];
  a.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<void>((resolve, reject) => {
    a.on("end", () => resolve());
    a.on("error", reject);
  });
  for (const e of entries) a.append(e.data, { name: e.name });
  await a.finalize();
  await done;
  return Buffer.concat(chunks);
}
const WB = { name: "xl/workbook.xml", data: Buffer.from("<workbook/>") };
const CT = { name: "[Content_Types].xml", data: Buffer.from("<Types/>") };

const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return "accepted";
  } catch (e) {
    if (e instanceof UploadRejectedError || e instanceof ReadError) return e.code;
    throw e;
  }
};

describe("format by content", () => {
  it("accepts the three synthetic styles (.xlsx A/B, .csv C)", async () => {
    expect((await precheckUpload((await buildSpreadsheet("A")).buffer)).format).toBe("xlsx");
    expect((await precheckUpload((await buildSpreadsheet("B")).buffer)).format).toBe("xlsx");
    expect((await precheckUpload((await buildSpreadsheet("C")).buffer)).format).toBe("csv");
  });

  it("refuses a macro workbook (.xlsm: vbaProject.bin + macroEnabled content type)", async () => {
    expect(await code(precheckUpload((await macroWorkbook()).buffer))).toBe("file_rejected_macro");
  });

  it("refuses vbaProject.bin alone and a macroEnabled content type alone", async () => {
    const vba = await zip([CT, WB, { name: "xl/vbaProject.bin", data: Buffer.from("inert GIA LAP") }]);
    expect(await code(precheckUpload(vba))).toBe("file_rejected_macro");
    const ct = await zip([
      {
        name: "[Content_Types].xml",
        data: Buffer.from("<Types>application/vnd.ms-excel.sheet.macroEnabled.main+xml</Types>"),
      },
      WB,
    ]);
    expect(await code(precheckUpload(ct))).toBe("file_rejected_macro");
  });

  it("refuses .xls (OLE compound file) and .xlsb (binary workbook) and random binary", async () => {
    const ole = Buffer.concat([
      Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
      Buffer.alloc(600),
    ]);
    expect(await code(precheckUpload(ole))).toBe("file_rejected_format");
    const xlsb = await zip([CT, { name: "xl/workbook.bin", data: Buffer.from("bin") }]);
    expect(await code(precheckUpload(xlsb))).toBe("file_rejected_format");
    const notWorkbook = await zip([CT, { name: "word/document.xml", data: Buffer.from("<w/>") }]);
    expect(await code(precheckUpload(notWorkbook))).toBe("file_rejected_format");
    expect(await code(precheckUpload(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 1, 2, 3])))).toBe(
      "file_rejected_format",
    );
  });

  it("refuses an empty file and a file over 10 MB", async () => {
    expect(await code(precheckUpload(Buffer.alloc(0)))).toBe("file_empty");
    expect(await code(precheckUpload(Buffer.alloc(IMPORT_MAX_BYTES + 1, 0x41)))).toBe("file_too_large");
  });
});

describe("ZIP limits (R2-11) — checked on the central directory, then with a real byte counter", () => {
  it("refuses more than 2,000 entries", async () => {
    const entries = [
      CT,
      WB,
      ...Array.from({ length: 2_000 }, (_, i) => ({ name: `x/${i}.xml`, data: Buffer.from("a") })),
    ];
    expect(await code(precheckUpload(await zip(entries, 1)))).toBe("zip_limits");
  });

  it("refuses more than 50 MB after decompression (fixture zip bomb)", async () => {
    expect(await code(precheckUpload((await oversizedZip()).buffer))).toBe("zip_limits");
  });

  it("refuses a compression ratio above 100 even under 50 MB", async () => {
    const bomb = await zip([
      CT,
      WB,
      { name: "xl/worksheets/sheet1.xml", data: Buffer.alloc(5 * 1024 * 1024) },
    ]);
    expect(await code(precheckUpload(bomb))).toBe("zip_limits");
  });

  it("the byte counter stops at the limit (lower limit for a fast test)", async () => {
    const z = await zip([CT, WB, { name: "a.xml", data: Buffer.alloc(200_000, 0x61) }]);
    await expect(countInflatedBytes(z, { ...ZIP_LIMITS, maxInflatedBytes: 100_000 })).rejects.toMatchObject({
      code: "zip_limits",
    });
    expect(await countInflatedBytes(z)).toBeGreaterThan(200_000);
  });

  it("notes external links (ignored, not refused)", async () => {
    const f = await formulaAndExternalLinkWorkbook();
    expect((await inspectZip(f.buffer)).hasExternalLinks).toBe(true);
    expect((await precheckUpload(f.buffer)).hasExternalLinks).toBe(true);
  });
});

describe("reading stored values only", () => {
  it("formula cells give their cached result and mark the row; plain rows are not marked", async () => {
    const f = await formulaAndExternalLinkWorkbook();
    const sheet = await spreadsheetReader.readSheet(f.buffer, "xlsx", {});
    expect(sheet.header).toEqual(["Họ và tên trẻ", "Ngày sinh", "Chi nhánh", "Ngày bắt đầu học", "Ghi chú"]);
    expect(sheet.rows.map((r) => r.hasFormula)).toEqual([false, true, true]);
    expect(sheet.rows[1]!.cells[0]).toBe("Công Thức Hai (GIẢ LẬP)");
    expect(sheet.rows[1]!.cells[4]).toBe("2");
    expect(sheet.rows[2]!.cells[4]).toBe("giá trị lưu sẵn");
    expect(sheet.rows.map((r) => r.rowNumber)).toEqual([2, 3, 4]);
  });

  it("only the chosen sheet is read; an unknown sheet is refused", async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Hướng dẫn").addRow(["không phải dữ liệu"]);
    const ws = wb.addWorksheet("Dữ liệu");
    ws.addRow(["Họ tên"]);
    ws.addRow(["Bé Một (GIẢ LẬP)"]);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    expect(await spreadsheetReader.listSheets(buf, "xlsx")).toEqual(["Hướng dẫn", "Dữ liệu"]);
    const s = await spreadsheetReader.readSheet(buf, "xlsx", { sheetName: "Dữ liệu" });
    expect(s.header).toEqual(["Họ tên"]);
    expect(s.rows).toHaveLength(1);
    expect(await code(spreadsheetReader.readSheet(buf, "xlsx", { sheetName: "Không có" }))).toBe(
      "sheet_not_found",
    );
  });

  it(`refuses more than ${MAX_DATA_ROWS} data rows (xlsx and csv)`, async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("DS");
    ws.addRow(["Họ tên"]);
    for (let i = 0; i < MAX_DATA_ROWS + 1; i++) ws.addRow([`Bé ${i} (GIẢ LẬP)`]);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    expect(await code(spreadsheetReader.readSheet(buf, "xlsx", {}))).toBe("too_many_rows");
    const ok = await spreadsheetReader.readSheet(buf, "xlsx", { maxRows: MAX_DATA_ROWS + 1 });
    expect(ok.rows).toHaveLength(MAX_DATA_ROWS + 1);
    const csv = Buffer.from(
      ["Họ tên", ...Array.from({ length: MAX_DATA_ROWS + 1 }, (_, i) => `Bé ${i}`)].join("\n"),
    );
    expect(await code(spreadsheetReader.readSheet(csv, "csv", {}))).toBe("too_many_rows");
  });

  it("the macro fixture keeps its inert marker (sanity: refusal is by name/content type, never executed)", async () => {
    const entries = await readZipEntries((await macroWorkbook()).buffer);
    expect(entries.some((e) => e.name === "xl/vbaProject.bin")).toBe(true);
  });
});

describe("malware", () => {
  it("EICAR is reported infected by the scanner used in tests (files.scan keeps it unreadable)", async () => {
    expect(await fakeScanner().scan(toStream(eicar()), { timeoutMs: 1000 })).toBe("infected");
    expect(
      await fakeScanner().scan(toStream((await buildSpreadsheet("C")).buffer), { timeoutMs: 1000 }),
    ).toBe("clean");
  });
});
