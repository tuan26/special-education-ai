import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { redactSnapshot } from "../../../src/modules/audit/index.ts";
import { CONSENT_AUDIT_ACTIONS } from "../../../src/modules/consent/index.ts";
import { CONSENT_AUDIT_FIELDS } from "../../../src/modules/consent/audit.ts";
import { IMPORT_AUDIT_ACTIONS } from "../../../src/modules/imports/index.ts";
import { IMPORT_AUDIT_FIELDS } from "../../../src/modules/imports/audit.ts";
import { STUDENT_AUDIT_ACTIONS } from "../../../src/modules/students/index.ts";
import { GUARDIAN_AUDIT_FIELDS, STUDENT_AUDIT_FIELDS } from "../../../src/modules/students/audit.ts";

// T034 (R2-15, FR-074, FR-076): the 002 audit catalog covers every action of contracts/api-v1.md §10, and the
// allow-lists of the new target types keep only IDs, statuses and reason values — never names or content.
const API_V1 = new URL("../../../../../specs/002-student-profile/contracts/api-v1.md", import.meta.url);

/** Expands `a.{b,c.d}` into a.b, a.c.d from the §10 list. */
function contractActions(): string[] {
  const md = readFileSync(API_V1, "utf8");
  const section = md.slice(md.indexOf("## 10."), md.indexOf("Trường `before/after`"));
  const out: string[] = [];
  for (const [, token] of section.matchAll(/`([^`]+)`/g)) {
    const m = /^(.*)\{(.*)\}$/.exec(token!);
    if (m) for (const part of m[2]!.split(",")) out.push(`${m[1]}${part.trim()}`);
    else out.push(token!);
  }
  return out;
}

const FORBIDDEN = /name|content|text|note|result|birth|dob|phone|email|address|summary|label(?!$)/i;
const ALREADY_EMITTED = ["access.denied", "file.malware_detected"]; // 001 route hook / platform files job

describe("002 audit action catalog", () => {
  it("covers every action listed in contracts/api-v1.md §10, without duplicates", () => {
    const catalog = [...STUDENT_AUDIT_ACTIONS, ...CONSENT_AUDIT_ACTIONS, ...IMPORT_AUDIT_ACTIONS];
    expect(new Set(catalog).size).toBe(catalog.length);
    const expected = contractActions().filter((a) => !ALREADY_EMITTED.includes(a));
    expect(expected.length).toBeGreaterThan(60);
    expect([...catalog].sort()).toEqual([...new Set(expected)].sort());
  });
});

describe("redaction allow-lists of the new target types", () => {
  const lists: Record<string, readonly string[]> = {
    student: STUDENT_AUDIT_FIELDS,
    guardian: GUARDIAN_AUDIT_FIELDS,
    import_batch: IMPORT_AUDIT_FIELDS,
    ...CONSENT_AUDIT_FIELDS,
  };

  it("contain no field that could carry names, content, file names or contact details", () => {
    for (const [type, fields] of Object.entries(lists))
      for (const f of fields) expect(FORBIDDEN.test(f), `${type}.${f}`).toBe(false);
  });

  it("drop everything else from snapshots (names, content, file names, notes)", () => {
    expect(
      redactSnapshot("student", {
        fullName: "Trẻ A (GIẢ LẬP)",
        dateOfBirth: "2020-01-01",
        content: "mô tả",
        fileName: "kham.pdf",
        reasonNote: "ghi chú tự do",
        status: "active",
        section: "profile",
        assessmentId: "0190-x",
      }),
    ).toEqual({ status: "active", section: "profile", assessmentId: "0190-x" });
    expect(redactSnapshot("import_batch", { fileName: "ds.xlsx", status: "completed", rowCount: 3 })).toEqual(
      {
        status: "completed",
        rowCount: 3,
      },
    );
    expect(redactSnapshot("guardian", { fullName: "PH", phone: "+84", status: "active" })).toEqual({
      status: "active",
    });
    expect(redactSnapshot("data_request", { requesterName: "x", status: "open" })).toEqual({
      status: "open",
    });
  });
});
