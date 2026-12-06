import { afterEach, describe, expect, it, vi as mock } from "vitest";
import { ApiError } from "@/lib/api/errors";
import { httpImportData, pollUntil } from "@/components/students/import/import-data";
import { createMockImportData } from "@/components/students/import/import-mock";
import { uploadErrorMessage } from "@/components/students/import/import-flow";
import { vi } from "@/messages/vi";

// T136: the import flow's data layer speaks the US7 contract, maps upload refusals to plain Vietnamese, and the
// synthetic backend keeps the FQ-3 rule (a rejected field has row / column / reason, never its value).
const t = vi.students.import;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": status >= 400 ? "application/problem+json" : "application/json" },
  });
type Call = { url: string; init: RequestInit };
function stubFetch(handler: (url: string, init: RequestInit) => Response): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = mock.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(input), init: init ?? {} };
    calls.push(call);
    return handler(call.url, call.init);
  }) as typeof fetch;
  return calls;
}
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const BID = "0190aaaa-0000-7000-8000-00000000b001";
const batch = {
  id: BID,
  status: "ready_for_review",
  fileFormat: "xlsx",
  sheetName: "Danh sách trẻ",
  csvEncoding: null,
  csvDelimiter: null,
  rowCount: 2,
  counts: {
    valid: 1,
    warning: 0,
    error: 1,
    duplicate: 0,
    created: 0,
    filled: 0,
    skipped: 0,
    failed: 0,
    rejectedFields: 0,
  },
  failureCode: null,
  failureMessage: null,
  mappingConfirmed: true,
  hasExternalLinks: false,
  previousImport: null,
  createdAt: "2026-12-02T01:00:00.000Z",
  confirmedAt: null,
  completedAt: null,
  undoDeadline: null,
  undoneAt: null,
  canUndo: false,
  createdByMe: true,
  version: 3,
};

describe("upload refusal messages (FR-055)", () => {
  it("uses the machine code in errors[0].message for file_rejected", () => {
    const e = new ApiError({
      status: 422,
      code: "file_rejected",
      fieldErrors: [{ path: "file", message: "file_rejected_macro" }],
    });
    expect(uploadErrorMessage(e)).toBe(t.rejected.file_rejected_macro);
    const unknown = new ApiError({
      status: 422,
      code: "file_rejected",
      fieldErrors: [{ path: "file", message: "x" }],
    });
    expect(uploadErrorMessage(unknown)).toBe(vi.apiErrors.file_rejected);
    expect(uploadErrorMessage(new Error("boom"))).toBe(vi.apiErrors.unknown);
  });
  it("has copy for the new error codes", () => {
    for (const code of ["file_rejected", "branch_locked", "undo_expired"] as const)
      expect(vi.apiErrors[code].length).toBeGreaterThan(10);
  });
});

describe("HTTP data source (contracts/api-v1.md §8)", () => {
  it("sends the right method, path and body, and validates the response", async () => {
    const calls = stubFetch((url) => {
      if (url.endsWith("/confirm")) return json(202, { ...batch, status: "importing", version: 4 });
      if (url.includes("/rows/5/decision"))
        return json(200, {
          rowNumber: 5,
          status: "duplicate",
          cells: { "0": "Bé (GIẢ LẬP)" },
          issues: [],
          rejectedFields: [],
          hasFormula: false,
          duplicateCandidates: [],
          decision: "create_new",
          targetStudentId: null,
          result: null,
          appliedAt: null,
        });
      if (url.includes("/rows")) return json(200, { items: [], nextCursor: null });
      return json(200, batch);
    });
    const b = await httpImportData.confirm(BID, 3);
    expect(b.status).toBe("importing");
    expect(calls[0]!.url).toBe(`/api/v1/imports/${BID}/confirm`);
    expect(calls[0]!.init.method).toBe("POST");
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ version: 3 });
    await httpImportData.listRows(BID, { status: "error", cursor: "40" });
    expect(calls[1]!.url).toBe(`/api/v1/imports/${BID}/rows?status=error&cursor=40&limit=50`);
    await httpImportData.decideRow(BID, 5, "create_new");
    expect(JSON.parse(String(calls[2]!.init.body))).toEqual({ decision: "create_new" });
    expect(httpImportData.errorReportUrl(BID)).toBe(`/api/v1/imports/${BID}/error-report`);
    expect(httpImportData.templateUrl()).toBe("/api/v1/imports/template");
  });
  it("rejects a response that does not match the contract", async () => {
    stubFetch(() => json(200, { id: "nope" }));
    await expect(httpImportData.getBatch(BID)).rejects.toMatchObject({ code: "invalid_response" });
  });
});

describe("pollUntil", () => {
  it("returns as soon as the condition holds", async () => {
    let n = 0;
    const v = await pollUntil(
      async () => ++n,
      (x) => x >= 1,
    );
    expect(v).toBe(1);
  });
});

describe("synthetic backend (dev/test only)", () => {
  const file = (name: string) => new File(["x"], name);
  it("walks the whole flow: mapping, preview, fix, decision, confirm, result, undo", async () => {
    const src = createMockImportData();
    await expect(src.upload(file("a.xlsm"))).rejects.toMatchObject({ code: "file_rejected" });
    const { batchId } = await src.upload(file("danh-sach-gia-lap.xlsx"));
    const s = await src.suggestion(batchId);
    expect(s.columns.find((c) => c.forbidden)?.header).toBe("Chẩn đoán");
    await expect(
      src.confirmMapping(batchId, { mapping: [], dateFormat: "dmy", s2SourceCodes: {} }),
    ).rejects.toMatchObject({ code: "validation_failed" });
    await src.confirmMapping(batchId, {
      mapping: s.columns.map((c) => ({ index: c.index, field: c.suggested })),
      dateFormat: "dmy",
      s2SourceCodes: { "profile.interest": "N4_PARENT_REPORTED" },
    });
    const rows = (await src.listRows(batchId, {})).items;
    expect(rows.every((r) => r.cells?.["0"]?.includes("GIẢ LẬP"))).toBe(true);
    const rejected = rows.filter((r) => r.rejectedFields.length);
    expect(rejected.length).toBeGreaterThan(0);
    for (const r of rejected) expect(r.cells?.[String(r.rejectedFields[0]!.column)]).toBeUndefined();
    const err = rows.find((r) => r.status === "error")!;
    const fixed = await src.editRow(batchId, err.rowNumber, {
      [String(err.issues[0]!.column)]: "01/02/2020",
    });
    expect(fixed.status).not.toBe("error");
    const dup = rows.find((r) => r.status === "duplicate")!;
    await src.decideRow(batchId, dup.rowNumber, "create_new");
    const stale = await src.getBatch(batchId);
    await expect(src.confirm(batchId, stale.version - 1)).rejects.toMatchObject({ code: "version_conflict" });
    const done = await src.confirm(batchId, stale.version);
    expect(done.canUndo).toBe(true);
    const result = await src.result(batchId);
    expect(result.counts.created).toBeGreaterThan(0);
    expect(JSON.stringify(result.rejectedFields)).not.toMatch(/value/);
    await src.undo(batchId);
    expect((await src.getBatch(batchId)).status).toBe("undone");
    expect((await src.result(batchId)).manualUndo.length).toBeGreaterThan(0);
  });
});
