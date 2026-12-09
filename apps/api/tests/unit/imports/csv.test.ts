import { describe, expect, it } from "vitest";
import {
  decodeCsv,
  detectDelimiter,
  looksLikeText,
  parseCsv,
} from "../../../src/modules/imports/infra/csv.ts";
import { spreadsheetReader } from "../../../src/modules/imports/infra/xlsx-reader.ts";
import { buildSpreadsheet } from "../../fixtures/imports/build.ts";

// T122 (FR-056): BOM, strict UTF-8 → windows-1258 fallback, `,` `;` tab, quotes and line breaks inside cells.
describe("decodeCsv", () => {
  it("strips the UTF-8 BOM", () => {
    const buf = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("Họ tên;Ngày sinh\n", "utf8")]);
    const d = decodeCsv(buf);
    expect(d.encoding).toBe("utf-8");
    expect(d.text.startsWith("Họ tên")).toBe(true);
  });

  it("strict UTF-8 first; invalid UTF-8 falls back to windows-1258 (NFC output)", () => {
    // windows-1258: 0xE0 = "à", 0xD0 = "Đ", 0xF2 = combining dot below (tone mark stored separately).
    const bytes = Buffer.from([0x48, 0xe0, 0x20, 0xd0, 0x61, 0x20, 0x6e, 0x61, 0xf2, 0x6d]);
    expect(() => new TextDecoder("utf-8", { fatal: true }).decode(bytes)).toThrow();
    const d = decodeCsv(bytes);
    expect(d.encoding).toBe("windows-1258");
    expect(d.text).toBe("Hà Đa nạm".normalize("NFC"));
  });

  it("the person can force an encoding", () => {
    const utf = Buffer.from("Bé Ơn (GIẢ LẬP)", "utf8");
    expect(decodeCsv(utf, "utf-8").text).toBe("Bé Ơn (GIẢ LẬP)");
    expect(decodeCsv(utf, "windows-1258").encoding).toBe("windows-1258");
  });

  it("recognises text by content (no NUL bytes)", () => {
    expect(looksLikeText(Buffer.from("a;b\n1;2\n"))).toBe(true);
    expect(looksLikeText(Buffer.from([0x41, 0x00, 0x42]))).toBe(false);
  });
});

describe("delimiters", () => {
  it.each([
    ["Họ tên,Ngày sinh,Chi nhánh\n", ","],
    ["Họ tên;Ngày sinh;Chi nhánh\n", ";"],
    ["Họ tên\tNgày sinh\tChi nhánh\n", "\t"],
    ['"Họ, tên";Ngày sinh;Chi nhánh\n', ";"],
  ])("detects %j", (text, d) => {
    expect(detectDelimiter(text)).toBe(d);
  });
});

describe("parseCsv (RFC 4180)", () => {
  it("quoted cells, doubled quotes, delimiters and line breaks inside quotes; CRLF; empty lines dropped", () => {
    const text = 'a;b;c\r\n"x;1";"say ""hi""";"line1\nline2"\r\n\r\n;;\r\nlast;2;3';
    expect(parseCsv(text, ";")).toEqual([
      ["a", "b", "c"],
      ["x;1", 'say "hi"', "line1\nline2"],
      ["", "", ""],
      ["last", "2", "3"],
    ]);
  });

  it("an unterminated quote is unreadable", () => {
    expect(() => parseCsv('a;"b\n1;2', ";")).toThrow("unreadable");
  });

  it("reads fixture style C (UTF-8 BOM, `;`) through the reader: 150 data rows, header row 1", async () => {
    const f = await buildSpreadsheet("C");
    const s = await spreadsheetReader.readSheet(f.buffer, "csv", {});
    expect(s.encoding).toBe("utf-8");
    expect(s.delimiter).toBe(";");
    expect(s.header[0]).toBe("Tên học sinh");
    expect(s.rows).toHaveLength(150);
    expect(s.rows[0]!.rowNumber).toBe(2);
    expect(s.rows.every((r) => !r.hasFormula)).toBe(true);
  });
});
