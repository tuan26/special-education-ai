"use client";

import {
  CreateImportResponse,
  ImportBatch,
  ImportResult,
  ImportRow,
  ImportRowPage,
  ImportSheets,
  MappingSuggestion,
} from "@sea/contracts";
import { useMemo } from "react";
import type { z } from "zod";
import { api } from "@/lib/api/instance";
import { STUDENT_DATA_KIND } from "@/lib/students/data-source";

/**
 * Data access for the import flow (T136, contracts/api-v1.md §8). One method per route; responses are validated
 * with the shared Zod contracts. `useImportData()` returns the real API, or — only in a dev/test build with the mock
 * flag (same rule as the students data layer) — a synthetic in-memory version loaded on first use.
 */
export type Batch = z.output<typeof ImportBatch>;
export type Sheets = z.output<typeof ImportSheets>;
export type Suggestion = z.output<typeof MappingSuggestion>;
export type Row = z.output<typeof ImportRow>;
export type RowPage = z.output<typeof ImportRowPage>;
export type Result = z.output<typeof ImportResult>;
export type Field = Suggestion["columns"][number]["field"] & string;
export type S2Field = "profile.strength" | "profile.interest" | "profile.supportNeed";
export type SourceCode =
  | "N2_EDUCATIONAL_ASSESSMENT"
  | "N3_TEACHER_OBSERVATION"
  | "N4_PARENT_REPORTED"
  | "N5_SPECIALIST_JUDGEMENT";
export type DateFormat = "dmy" | "ymd" | "mdy" | "auto";
export type RowStatus = Row["status"];
export type Decision = "skip" | "fill_empty" | "create_new";

export interface MappingInput {
  mapping: { index: number; field: Field | null }[];
  dateFormat: DateFormat;
  s2SourceCodes: Partial<Record<S2Field, SourceCode>>;
  templateId?: string;
  saveAsTemplate?: string;
}

export interface ImportDataSource {
  kind: "http" | "mock";
  templateUrl(): string;
  upload(file: File): Promise<{ batchId: string }>;
  getBatch(id: string): Promise<Batch>;
  listSheets(id: string): Promise<Sheets>;
  selectSheet(id: string, sheetName: string): Promise<Batch>;
  suggestion(id: string, templateId?: string): Promise<Suggestion>;
  confirmMapping(id: string, input: MappingInput): Promise<{ batchId: string }>;
  listRows(id: string, q: { status?: RowStatus; cursor?: string | null; limit?: number }): Promise<RowPage>;
  editRow(id: string, rowNumber: number, values: Record<string, string>): Promise<Row>;
  decideRow(id: string, rowNumber: number, decision: Decision, targetStudentId?: string): Promise<Row>;
  confirm(id: string, version: number): Promise<Batch>;
  cancel(id: string): Promise<Batch>;
  undo(id: string): Promise<void>;
  result(id: string): Promise<Result>;
  errorReportUrl(id: string): string;
}

const path = (id: string, rest = "") => `/imports/${encodeURIComponent(id)}${rest}`;

export const httpImportData: ImportDataSource = {
  kind: "http",
  templateUrl: () => "/api/v1/imports/template",
  upload(file) {
    const form = new FormData();
    form.set("file", file);
    return api.post("/imports", { body: form, schema: CreateImportResponse });
  },
  getBatch: (id) => api.get(path(id), { schema: ImportBatch }),
  listSheets: (id) => api.get(path(id, "/sheets"), { schema: ImportSheets }),
  selectSheet: (id, sheetName) => api.post(path(id, "/sheet"), { body: { sheetName }, schema: ImportBatch }),
  suggestion: (id, templateId) =>
    api.get(path(id, "/mapping-suggestion"), { query: { templateId }, schema: MappingSuggestion }),
  confirmMapping: (id, input) => api.post(path(id, "/mapping"), { body: input, schema: CreateImportResponse }),
  listRows: (id, q) =>
    api.get(path(id, "/rows"), {
      query: { status: q.status, cursor: q.cursor ?? undefined, limit: q.limit ?? 50 },
      schema: ImportRowPage,
    }),
  editRow: (id, n, values) => api.patch(path(id, `/rows/${n}`), { body: { values }, schema: ImportRow }),
  decideRow: (id, n, decision, targetStudentId) =>
    api.post(path(id, `/rows/${n}/decision`), {
      body: targetStudentId ? { decision, targetStudentId } : { decision },
      schema: ImportRow,
    }),
  confirm: (id, version) => api.post(path(id, "/confirm"), { body: { version }, schema: ImportBatch }),
  cancel: (id) => api.post(path(id, "/cancel"), { body: {}, schema: ImportBatch }),
  undo: async (id) => {
    await api.post(path(id, "/undo"), { body: {} });
  },
  result: (id) => api.get(path(id, "/result"), { schema: ImportResult }),
  errorReportUrl: (id) => `/api/v1${path(id, "/error-report")}`,
};

const MOCK_TEMPLATE =
  "\uFEFFHọ và tên trẻ,Ngày sinh,Chi nhánh,Ngày bắt đầu học\r\nNguyễn Minh An (GIẢ LẬP),17/05/2020,Chi nhánh 1,01/09/2025\r\n";
const MOCK_REPORT = "\uFEFFDòng,Cột,Mã lý do,Lý do,Giá trị ô lỗi\r\n4,Ngày sinh,invalid_date,Ngày sinh không hợp lệ (GIẢ LẬP),31/02/2020\r\n";

/** One synthetic backend per page load, shared by every step (state lives in it, like a server). */
let mockLoaded: Promise<ImportDataSource> | null = null;
let mockSource: ImportDataSource | null = null;

function lazyMock(): ImportDataSource {
  if (mockSource) return mockSource;
  let loaded = mockLoaded;
  const get = () => (loaded ??= mockLoaded ??= import("./import-mock").then((m) => m.createMockImportData()));
  const call =
    (key: keyof ImportDataSource) =>
    (...args: unknown[]) =>
      get().then((src) => (src[key] as (...a: unknown[]) => Promise<unknown>)(...args));
  mockSource = {
    kind: "mock",
    templateUrl: () => `data:text/csv;charset=utf-8,${encodeURIComponent(MOCK_TEMPLATE)}`,
    upload: call("upload"),
    getBatch: call("getBatch"),
    listSheets: call("listSheets"),
    selectSheet: call("selectSheet"),
    suggestion: call("suggestion"),
    confirmMapping: call("confirmMapping"),
    listRows: call("listRows"),
    editRow: call("editRow"),
    decideRow: call("decideRow"),
    confirm: call("confirm"),
    cancel: call("cancel"),
    undo: call("undo"),
    result: call("result"),
    errorReportUrl: () => `data:text/csv;charset=utf-8,${encodeURIComponent(MOCK_REPORT)}`,
  } as ImportDataSource;
  return mockSource;
}

export function useImportData(): ImportDataSource {
  return useMemo(() => (STUDENT_DATA_KIND === "mock" ? lazyMock() : httpImportData), []);
}

/** Polls `load` until `done(value)` (the server works in background jobs); 1 s, then 2 s between reads. */
export async function pollUntil<T>(
  load: () => Promise<T>,
  done: (v: T) => boolean,
  opts: { signal?: AbortSignal; maxMs?: number } = {},
): Promise<T> {
  const started = Date.now();
  for (let i = 0; ; i++) {
    const v = await load();
    if (done(v)) return v;
    if (opts.signal?.aborted) throw new DOMException("aborted", "AbortError");
    if (Date.now() - started > (opts.maxMs ?? 10 * 60_000)) return v;
    await new Promise((r) => setTimeout(r, i < 5 ? 1000 : 2000));
  }
}
