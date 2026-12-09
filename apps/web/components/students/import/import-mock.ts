import { ApiError } from "@/lib/api/errors";
import type { Batch, Field, ImportDataSource, MappingInput, Result, Row, Suggestion } from "./import-data";

/**
 * Synthetic import backend for dev/test builds only (never loaded in production — see import-data.ts). Every name
 * is invented and marked "(GIẢ LẬP)". It follows the real API: background stages finish instantly, S2 columns of
 * children without consent are rejected without keeping their values (FQ-3), duplicates default to "skip".
 */
const HEADERS = [
  "Họ tên trẻ",
  "Ngày sinh",
  "Chi nhánh",
  "Ngày vào học",
  "Phụ huynh",
  "SĐT",
  "Quan hệ",
  "Bé thích",
  "Chẩn đoán",
];
const SUGGESTED: (Field | null)[] = [
  "student.fullName",
  "student.dateOfBirth",
  "enrollment.branch",
  "enrollment.startsOn",
  "guardian.fullName",
  "guardian.phone",
  "guardian.relation",
  "profile.interest",
  null,
];
const LABELS: Record<Field, string> = {
  "student.fullName": "Họ và tên trẻ",
  "student.lastName": "Họ",
  "student.givenName": "Tên",
  "student.preferredName": "Tên thường gọi",
  "student.dateOfBirth": "Ngày sinh",
  "student.gender": "Giới tính",
  "student.homeLanguage": "Ngôn ngữ ở nhà",
  "enrollment.branch": "Chi nhánh",
  "enrollment.startsOn": "Ngày bắt đầu học",
  "guardian.fullName": "Họ tên người giám hộ",
  "guardian.phone": "Số điện thoại người giám hộ",
  "guardian.email": "Email người giám hộ",
  "guardian.relation": "Quan hệ với trẻ",
  "guardian.nameAndPhone": "Họ tên và SĐT người giám hộ",
  "profile.strength": "Điểm mạnh",
  "profile.interest": "Sở thích",
  "profile.supportNeed": "Nhu cầu hỗ trợ",
};
const NAMES = [
  "Nguyễn An Khang",
  "Trịnh Bảo Châu",
  "Lê Minh Đức",
  "Phạm Gia Hân",
  "Võ Thành Nam",
  "Đỗ Khánh Linh",
  "Bùi Nhật Minh",
  "Hoàng Tuệ Anh",
  "Mai Gia Huy",
  "Đặng Thu Trang",
  "Phan Quốc Bảo",
  "Lý Ngọc Diệp",
];
/** The synthetic file always has 150 data rows (T137). */
const ROW_COUNT = 150;
const EXISTING_ID = "00000000-0000-7002-8000-00000000a001";
const pause = () => new Promise((r) => setTimeout(r, 120));
const now = () => new Date().toISOString();
const zero = () => ({
  valid: 0,
  warning: 0,
  error: 0,
  duplicate: 0,
  created: 0,
  filled: 0,
  skipped: 0,
  failed: 0,
  rejectedFields: 0,
});

interface MockBatch {
  batch: Batch;
  rows: Row[];
  mapping: MappingInput | null;
}

function buildRows(mapping: MappingInput): Row[] {
  const interestCol = mapping.mapping.find((m) => m.field === "profile.interest")?.index ?? null;
  return Array.from({ length: ROW_COUNT }, (_, i): Row => {
    const name = `${NAMES[i % NAMES.length]!}${i >= NAMES.length ? ` ${Math.floor(i / NAMES.length) + 1}` : ""}`;
    const rowNumber = i + 2;
    const cells: Record<string, string> = {
      "0": `${name} (GIẢ LẬP)`,
      "1": i === 2 ? "31/02/2020" : `1${i % 9}/0${(i % 8) + 1}/2020`,
      "2": i === 5 ? "Cơ sở Mới" : "Chi nhánh 1",
      "3": "07/09/2026",
      "4": `Phụ huynh ${name} (GIẢ LẬP)`,
      "5": `09000000${String(i).padStart(2, "0")}`,
      "6": "Mẹ",
    };
    const row: Row = {
      rowNumber,
      status: "valid",
      cells,
      issues: [],
      rejectedFields: [],
      hasFormula: false,
      duplicateCandidates: [],
      decision: null,
      targetStudentId: null,
      result: null,
      appliedAt: null,
    };
    if (i === 2)
      row.issues.push({
        column: 1,
        columnHeader: HEADERS[1]!,
        field: "student.dateOfBirth",
        code: "invalid_date",
        severity: "error",
        messageVi: "Ngày sinh không hợp lệ. Dùng dạng ngày/tháng/năm, ví dụ 17/05/2020.",
      });
    if (i === 5)
      row.issues.push({
        column: 2,
        columnHeader: HEADERS[2]!,
        field: "enrollment.branch",
        code: "branch_unknown",
        severity: "error",
        messageVi: "Không có chi nhánh này trong trung tâm. Ghi đúng tên chi nhánh.",
      });
    if (i === 7) {
      row.status = "duplicate";
      row.decision = "skip";
      row.duplicateCandidates.push({
        kind: "existing",
        studentId: EXISTING_ID,
        studentCode: "HS00042",
        branchName: "Chi nhánh 1",
        inScope: true,
      });
    }
    if (interestCol !== null && i % 3 === 0)
      row.rejectedFields.push({
        column: interestCol,
        columnHeader: HEADERS[interestCol] ?? null,
        field: "profile.interest",
        reason: "consent_missing",
        messageVi:
          "Sở thích chưa được nhập: trẻ chưa có đồng ý lưu hồ sơ giáo dục của gia đình. Ghi nhận đồng ý rồi nhập lại cột này.",
      });
    if (row.issues.length) row.status = "error";
    else if (row.status === "valid" && row.rejectedFields.length) row.status = "warning";
    return row;
  });
}

function recount(m: MockBatch) {
  const c = zero();
  for (const r of m.rows) {
    c[r.status] += 1;
    c.rejectedFields += r.rejectedFields.length;
    if (r.result) c[r.result] += 1;
  }
  m.batch = { ...m.batch, counts: c };
}

export function createMockImportData(): ImportDataSource {
  const batches = new Map<string, MockBatch>();
  let seq = 1;
  const get = (id: string) => {
    const m = batches.get(id);
    if (!m) throw new ApiError({ status: 404, code: "not_found" });
    return m;
  };
  const bump = (m: MockBatch, patch: Partial<Batch> = {}) => {
    m.batch = { ...m.batch, ...patch, version: m.batch.version + 1 };
    return m.batch;
  };

  return {
    kind: "mock",
    templateUrl: () => "",
    errorReportUrl: () => "",
    async upload(file) {
      await pause();
      if (!/\.(xlsx|csv)$/i.test(file.name))
        throw new ApiError({
          status: 422,
          code: "file_rejected",
          fieldErrors: [{ path: "file", message: "file_rejected_format" }],
        });
      const id = `00000000-0000-7002-8000-${String(0xb000 + seq++).padStart(12, "0")}`;
      batches.set(id, {
        rows: [],
        mapping: null,
        batch: {
          id,
          status: "ready_for_review",
          fileFormat: file.name.toLowerCase().endsWith(".csv") ? "csv" : "xlsx",
          sheetName: file.name.toLowerCase().endsWith(".csv") ? null : "Danh sách trẻ",
          csvEncoding: null,
          csvDelimiter: null,
          rowCount: ROW_COUNT,
          counts: zero(),
          failureCode: null,
          failureMessage: null,
          mappingConfirmed: false,
          hasExternalLinks: false,
          previousImport: null,
          createdAt: now(),
          confirmedAt: null,
          completedAt: null,
          undoDeadline: null,
          undoneAt: null,
          canUndo: false,
          createdByMe: true,
          version: 1,
        },
      });
      return { batchId: id };
    },
    async getBatch(id) {
      await pause();
      return get(id).batch;
    },
    async listSheets(id) {
      await pause();
      const b = get(id).batch;
      return {
        sheets: b.fileFormat === "xlsx" ? ["Danh sách trẻ", "Hướng dẫn"] : [],
        selected: b.sheetName,
        csvEncoding: null,
        csvDelimiter: null,
      };
    },
    async selectSheet(id, sheetName) {
      await pause();
      return bump(get(id), { sheetName });
    },
    async suggestion(id): Promise<Suggestion> {
      await pause();
      get(id);
      return {
        columns: HEADERS.map((header, index) => ({
          index,
          header,
          field: SUGGESTED[index] ?? null,
          suggested: SUGGESTED[index] ?? null,
          forbidden: header === "Chẩn đoán",
        })),
        dateFormat: "dmy",
        fields: (Object.keys(LABELS) as Field[]).map((field) => ({
          field,
          label: LABELS[field],
          s2: field.startsWith("profile."),
          allowed: true,
        })),
        templates: [],
      };
    },
    async confirmMapping(id, input) {
      await pause();
      const m = get(id);
      const fields = new Set(input.mapping.map((c) => c.field).filter(Boolean));
      const missing = (
        ["student.fullName", "student.dateOfBirth", "enrollment.branch", "enrollment.startsOn"] as const
      ).filter((f) => !fields.has(f));
      if (missing.length)
        throw new ApiError({
          status: 400,
          code: "validation_failed",
          fieldErrors: [{ path: "mapping", message: "Chưa ghép đủ cột bắt buộc (GIẢ LẬP)." }],
        });
      m.mapping = input;
      m.rows = buildRows(input);
      recount(m);
      bump(m, { mappingConfirmed: true });
      return { batchId: id };
    },
    async listRows(id, q) {
      await pause();
      const m = get(id);
      const all = m.rows.filter((r) => !q.status || r.status === q.status);
      const start = q.cursor ? all.findIndex((r) => r.rowNumber > Number(q.cursor)) : 0;
      const items = start < 0 ? [] : all.slice(start, start + (q.limit ?? 50));
      const last = items.at(-1);
      const more = last && all.indexOf(last) < all.length - 1;
      return { items, nextCursor: more ? String(last.rowNumber) : null };
    },
    async editRow(id, n, values) {
      await pause();
      const m = get(id);
      const row = m.rows.find((r) => r.rowNumber === n);
      if (!row) throw new ApiError({ status: 404, code: "not_found" });
      const cells = { ...(row.cells ?? {}) };
      for (const [k, v] of Object.entries(values)) {
        if (v.trim()) cells[k] = v;
        else delete cells[k];
      }
      row.cells = cells;
      row.issues = row.issues.filter((i) => i.column === null || !(String(i.column) in values));
      for (const k of ["0", "1", "2", "3"])
        if (!cells[k])
          row.issues.push({
            column: Number(k),
            columnHeader: HEADERS[Number(k)]!,
            code: "required",
            severity: "error",
            messageVi: "Thiếu thông tin bắt buộc.",
          });
      row.status = row.issues.length ? "error" : row.rejectedFields.length ? "warning" : "valid";
      recount(m);
      bump(m);
      return row;
    },
    async decideRow(id, n, decision, targetStudentId) {
      await pause();
      const m = get(id);
      const row = m.rows.find((r) => r.rowNumber === n);
      if (!row || row.status !== "duplicate") throw new ApiError({ status: 400, code: "validation_failed" });
      row.decision = decision;
      row.targetStudentId = decision === "fill_empty" ? (targetStudentId ?? null) : null;
      bump(m);
      return row;
    },
    async confirm(id, version) {
      await pause();
      const m = get(id);
      if (version !== m.batch.version) throw new ApiError({ status: 409, code: "version_conflict" });
      for (const r of m.rows) {
        if (r.status === "error") continue;
        r.appliedAt = now();
        if (r.status === "duplicate")
          r.result =
            r.decision === "create_new" ? "created" : r.decision === "fill_empty" ? "filled" : "skipped";
        else r.result = "created";
      }
      recount(m);
      const completed = now();
      return bump(m, {
        status: "partially_completed",
        confirmedAt: completed,
        completedAt: completed,
        undoDeadline: new Date(Date.now() + 48 * 3_600_000).toISOString(),
        canUndo: true,
      });
    },
    async cancel(id) {
      await pause();
      const m = get(id);
      m.rows = [];
      recount(m);
      return bump(m, { status: "cancelled" });
    },
    async undo(id) {
      await pause();
      const m = get(id);
      if (!m.batch.canUndo) throw new ApiError({ status: 409, code: "undo_expired" });
      bump(m, { status: "undone", canUndo: false, undoneAt: now() });
    },
    async result(id): Promise<Result> {
      await pause();
      const m = get(id);
      const undone = m.batch.status === "undone";
      return {
        batchId: id,
        status: m.batch.status,
        counts: m.batch.counts,
        rejectedFields: m.rows.flatMap((r) =>
          r.rejectedFields.map((f) => ({
            rowNumber: r.rowNumber,
            column: f.column,
            columnHeader: f.columnHeader,
            field: f.field,
            reason: f.reason,
          })),
        ),
        failedRows: [],
        manualUndo: undone
          ? m.rows
              .filter((r) => r.result === "created")
              .slice(0, 2)
              .map((r, i) => ({
                rowNumber: r.rowNumber,
                studentId: null,
                reasons: i === 0 ? ["edited"] : ["removal_unavailable"],
              }))
          : [],
        undoDeadline: m.batch.undoDeadline,
        guidanceVi: m.batch.counts.rejectedFields
          ? [
              `${m.batch.counts.rejectedFields} trường chưa được nhập vì trẻ chưa có đồng ý lưu hồ sơ giáo dục. Sau khi ghi nhận đồng ý, nhập lại cùng tệp (GIẢ LẬP).`,
            ]
          : [],
      };
    },
  };
}
