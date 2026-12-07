import {
  ConfirmImportRequest,
  ConfirmMappingRequest,
  CreateMappingTemplateRequest,
  EditRowRequest,
  ImportRowsQuery,
  RowDecisionRequest,
  SelectSheetRequest,
} from "@sea/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ServiceDeps } from "../../../shared/deps.ts";
import { AppError, NotFoundError } from "../../../shared/errors.ts";
import { requireRecentAuth } from "../../identity/index.ts";
import {
  batchResult,
  cancelBatch,
  confirmBatch,
  confirmMapping,
  createBatch,
  decideRow,
  editRow,
  errorReport,
  getBatch,
  listBatches,
  listRows,
  listSheets,
  mappingSuggestion,
  replaceFile,
  selectSheet,
  undoBatch,
} from "../application/batch-service.ts";
import { assertCan, inImportTx } from "../application/context.ts";
import { createTemplate, deleteTemplate, listTemplates, templateWorkbook } from "../application/templates.ts";
import { IMPORT_MAX_BYTES, UPLOAD_REJECTION_VI } from "../application/upload-check.ts";

/**
 * US7 routes (T135, contracts/api-v1.md §8), registered by tenant-routes.ts inside the tenant scope with `res(...)`.
 * For every route with a batch id the visibility check (role + RLS "creator or owner") runs BEFORE the body or the
 * uploaded file is read, so a request about another organization's batch is a 404 whatever it sends (SC-003).
 */
type ImportResource = "import_batch" | "import_template";
type Res = (resource: ImportResource) => { config: { resource: string } };
const ctx = (req: FastifyRequest) => req.tenant!;
const meta = (req: FastifyRequest) => ({ ip: req.ip, requestId: req.id });
const NIL = "00000000-0000-0000-0000-000000000000";
const idOf = (req: FastifyRequest) => {
  const r = z.object({ id: z.uuid() }).safeParse(req.params);
  return r.success ? r.data.id : NIL;
};
const rowOf = (req: FastifyRequest) => {
  const r = z.object({ rowNumber: z.coerce.number().int().min(1).max(1_000_000) }).safeParse(req.params);
  if (!r.success) throw NotFoundError();
  return r.data.rowNumber;
};

async function assertBatchVisible(deps: ServiceDeps, req: FastifyRequest): Promise<string> {
  const id = idOf(req);
  assertCan(ctx(req), "import.run");
  const found = await inImportTx(deps.db, ctx(req), (trx) =>
    trx.selectFrom("import_batches").select("id").where("id", "=", id).executeTakeFirst(),
  );
  if (!found) throw NotFoundError();
  return id;
}

/** One multipart file, ≤ 10 MB; anything larger is refused before it is stored (FR-055). */
async function readUpload(req: FastifyRequest): Promise<{ bytes: Buffer; declaredName?: string }> {
  let part;
  try {
    part = await req.file({ limits: { fileSize: IMPORT_MAX_BYTES, files: 1 } });
  } catch {
    throw new AppError(400, "validation_failed", "Dữ liệu không hợp lệ", [
      { path: "file", message: "Chưa chọn tệp" },
    ]);
  }
  if (!part)
    throw new AppError(400, "validation_failed", "Dữ liệu không hợp lệ", [
      { path: "file", message: "Chưa chọn tệp" },
    ]);
  let bytes: Buffer;
  try {
    bytes = await part.toBuffer();
  } catch {
    throw new AppError(422, "file_rejected", UPLOAD_REJECTION_VI.file_too_large, [
      { path: "file", message: "file_too_large" },
    ]);
  }
  if (part.file.truncated)
    throw new AppError(422, "file_rejected", UPLOAD_REJECTION_VI.file_too_large, [
      { path: "file", message: "file_too_large" },
    ]);
  return { bytes, ...(part.filename ? { declaredName: part.filename } : {}) };
}

export function importsRoutes(r: FastifyInstance, deps: ServiceDeps, res: Res): void {
  r.get("/api/v1/imports/template", res("import_batch"), async (_req, reply) =>
    reply
      .header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
      .header("Content-Disposition", 'attachment; filename="mau-nhap-danh-sach-tre.xlsx"')
      .send(await templateWorkbook(ctx(_req))),
  );
  r.post("/api/v1/imports", res("import_batch"), async (req, reply) => {
    assertCan(ctx(req), "import.run");
    const upload = await readUpload(req);
    return reply.code(201).send(await createBatch(deps, ctx(req), upload, meta(req)));
  });
  r.get("/api/v1/imports", res("import_batch"), async (req) => listBatches(deps, ctx(req)));
  r.get("/api/v1/imports/:id", res("import_batch"), async (req) => getBatch(deps, ctx(req), idOf(req)));
  r.get("/api/v1/imports/:id/sheets", res("import_batch"), async (req) =>
    listSheets(deps, ctx(req), idOf(req)),
  );
  r.post("/api/v1/imports/:id/sheet", res("import_batch"), async (req) => {
    const id = await assertBatchVisible(deps, req);
    return selectSheet(deps, ctx(req), id, SelectSheetRequest.parse(req.body));
  });
  r.get("/api/v1/imports/:id/mapping-suggestion", res("import_batch"), async (req) => {
    const id = await assertBatchVisible(deps, req);
    const q = z.object({ templateId: z.uuid().optional() }).parse(req.query);
    return mappingSuggestion(deps, ctx(req), id, q.templateId);
  });
  r.post("/api/v1/imports/:id/mapping", res("import_batch"), async (req, reply) => {
    const id = await assertBatchVisible(deps, req);
    const body = ConfirmMappingRequest.parse(req.body);
    return reply.code(202).send(await confirmMapping(deps, ctx(req), id, body, meta(req)));
  });
  r.get("/api/v1/imports/:id/rows", res("import_batch"), async (req) => {
    const id = await assertBatchVisible(deps, req);
    return listRows(deps, ctx(req), id, ImportRowsQuery.parse(req.query));
  });
  r.get("/api/v1/imports/:id/result", res("import_batch"), async (req) =>
    batchResult(deps, ctx(req), idOf(req)),
  );
  r.patch("/api/v1/imports/:id/rows/:rowNumber", res("import_batch"), async (req) => {
    const id = await assertBatchVisible(deps, req);
    const row = rowOf(req);
    return editRow(deps, ctx(req), id, row, EditRowRequest.parse(req.body).values, meta(req));
  });
  r.post("/api/v1/imports/:id/rows/:rowNumber/decision", res("import_batch"), async (req) => {
    const id = await assertBatchVisible(deps, req);
    const row = rowOf(req);
    return decideRow(deps, ctx(req), id, row, RowDecisionRequest.parse(req.body));
  });
  r.post("/api/v1/imports/:id/replace-file", res("import_batch"), async (req, reply) => {
    const id = await assertBatchVisible(deps, req);
    const upload = await readUpload(req);
    return reply.code(202).send(await replaceFile(deps, ctx(req), id, upload, meta(req)));
  });
  r.post("/api/v1/imports/:id/confirm", res("import_batch"), async (req, reply) => {
    const id = await assertBatchVisible(deps, req);
    const body = ConfirmImportRequest.parse(req.body);
    return reply.code(202).send(await confirmBatch(deps, ctx(req), id, body.version, meta(req)));
  });
  r.post("/api/v1/imports/:id/cancel", res("import_batch"), async (req) => {
    const id = await assertBatchVisible(deps, req);
    return cancelBatch(deps, ctx(req), id, meta(req));
  });
  r.post("/api/v1/imports/:id/undo", res("import_batch"), async (req, reply) => {
    const id = idOf(req);
    // Visibility first (404 for anyone who cannot see the batch), then re-authentication ≤ 15 min (🔐).
    await inImportTx(deps.db, ctx(req), async (trx) => {
      if (!(await trx.selectFrom("import_batches").select("id").where("id", "=", id).executeTakeFirst()))
        throw NotFoundError();
    });
    requireRecentAuth(req.auth!, deps.clock.now());
    return reply.code(202).send(await undoBatch(deps, ctx(req), id, meta(req)));
  });
  r.get("/api/v1/imports/:id/error-report", res("import_batch"), async (req, reply) => {
    const data = await errorReport(deps, ctx(req), idOf(req), meta(req));
    return reply
      .header("Content-Type", "text/csv; charset=utf-8")
      .header("Content-Disposition", 'attachment; filename="bao-cao-loi-nhap.csv"')
      .header("Cache-Control", "no-store")
      .send(data);
  });

  r.get("/api/v1/import-mapping-templates", res("import_template"), async (req) =>
    listTemplates(deps, ctx(req)),
  );
  r.post("/api/v1/import-mapping-templates", res("import_template"), async (req, reply) =>
    reply.code(201).send(await createTemplate(deps, ctx(req), CreateMappingTemplateRequest.parse(req.body))),
  );
  r.delete("/api/v1/import-mapping-templates/:id", res("import_template"), async (req, reply) => {
    const p = z.object({ id: z.uuid() }).safeParse(req.params);
    await deleteTemplate(deps, ctx(req), p.success ? p.data.id : "00000000-0000-0000-0000-000000000000");
    return reply.code(204).send();
  });
}
