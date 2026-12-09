import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { fileTypeFromBuffer } from "file-type";
import type { Transaction } from "kysely";
import { withDbContext } from "../../../db/context.ts";
import type { DB } from "../../../db/types.ts";
import { AppError, NotFoundError, ValidationError } from "../../../shared/errors.ts";
import { newId } from "../../../shared/ids.ts";
import type { TenantContext } from "../../authz/index.ts";
import { enqueueTenantJob, type JobQueue } from "../jobs/jobs.ts";
import type { JobKeyRing } from "../jobs/signing.ts";
import {
  finalKey,
  getFilePurpose,
  isReadable,
  quarantineKey,
  type FilePurpose,
  type FileRow,
} from "./purposes.ts";
import type { FileStorage } from "./storage.ts";

/**
 * Generic upload and central read gate (T030, FR-051, FR-051a, R2-09, R2-10).
 * - type from content; declared extension must agree; per-purpose size limit enforced while streaming;
 * - scanned purposes: stored under `org/{orgId}/quarantine/{uuid}`, `scan_status = pending`, `files.scan` queued;
 * - `readFileContent` is the ONLY way to read content: it re-checks `canRead` and refuses anything not clean.
 */
export const MAX_FILES_PER_UPLOAD = 10;
export const SCAN_JOB = "files.scan";
export const NORMALIZE_JOB = "files.normalize_image";

/** 409 for a file that exists and is visible but whose content is not (yet) safe to read (FR-051a). */
export class FileNotReadyError extends AppError {
  constructor() {
    // 409 `file_not_ready` (T036 added the code to @sea/contracts ErrorCode); errors[0] kept for existing clients.
    super(409, "file_not_ready", "Tệp đang được kiểm tra hoặc chưa xác nhận an toàn", [
      { path: "file", message: "file_not_ready" },
    ]);
  }
}

export interface FileRef {
  id: string;
  purpose: FilePurpose;
  contentType: string;
  sizeBytes: number;
  scanStatus: "pending" | "not_required";
}

type UploadDeps = {
  db: import("kysely").Kysely<DB>;
  jobs: { queue: JobQueue; ring: JobKeyRing };
  files: { storage: FileStorage };
};

const EXT: Record<string, string[]> = {
  "application/pdf": ["pdf"],
  "image/jpeg": ["jpg", "jpeg", "jpe"],
  "image/png": ["png"],
  "image/heic": ["heic", "heif"],
  "image/heif": ["heic", "heif"],
  "image/webp": ["webp"],
  "text/csv": ["csv"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["xlsx"],
};
const KNOWN_EXT = new Set(Object.values(EXT).flat());

const bad = (message: string) => ValidationError([{ path: "file", message }]);
const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;

async function readLimited(bytes: Readable | Buffer, max: number): Promise<Buffer> {
  if (Buffer.isBuffer(bytes)) {
    if (bytes.length > max) throw bad(`Tệp quá lớn (tối đa ${mb(max)})`);
    return bytes;
  }
  const parts: Buffer[] = [];
  let total = 0;
  for await (const c of bytes) {
    const buf = Buffer.isBuffer(c) ? c : Buffer.from(c as Uint8Array);
    total += buf.length;
    if (total > max) {
      bytes.destroy();
      throw bad(`Tệp quá lớn (tối đa ${mb(max)})`);
    }
    parts.push(buf);
  }
  return Buffer.concat(parts);
}

/** Validates one upload without storing anything. Messages never echo the file name or content (FR-055). */
export async function inspectUpload(
  purpose: FilePurpose,
  input: { bytes: Readable | Buffer; declaredName?: string },
): Promise<{ data: Buffer; contentType: string }> {
  const rule = getFilePurpose(purpose);
  if (!rule) throw new Error(`unknown file purpose ${purpose}`);
  const data = await readLimited(input.bytes, rule.maxBytes);
  if (data.length === 0) throw bad("Tệp trống");
  const detected = await fileTypeFromBuffer(data);
  const mime =
    (detected?.mime === "image/heic-sequence" ? "image/heic" : detected?.mime) ??
    (detected ? undefined : rule.detectTextType?.(data));
  if (!mime || !rule.contentTypes.includes(mime)) throw bad("Định dạng tệp không được hỗ trợ");
  const ext = input.declaredName?.match(/\.([A-Za-z0-9]{1,8})$/)?.[1]?.toLowerCase();
  if (ext && KNOWN_EXT.has(ext) && !(EXT[mime] ?? []).includes(ext))
    throw bad("Nội dung tệp không khớp với định dạng của tên tệp");
  return { data, contentType: mime };
}

/** Stores one validated upload (optionally inside the caller's transaction) and queues its scan. */
export async function storeUpload(
  deps: UploadDeps,
  ctx: TenantContext,
  input: { purpose: FilePurpose; bytes: Readable | Buffer; declaredName?: string },
  opts: { trx?: Transaction<DB> } = {},
): Promise<FileRef> {
  const rule = getFilePurpose(input.purpose)!;
  const { data, contentType } = await inspectUpload(input.purpose, input);
  return persist(deps, ctx, input.purpose, rule.scan, data, contentType, opts.trx);
}

/** Up to 10 files per request (FR-051): all validated before any is stored. */
export async function storeUploads(
  deps: UploadDeps,
  ctx: TenantContext,
  purpose: FilePurpose,
  inputs: { bytes: Readable | Buffer; declaredName?: string }[],
  opts: { trx?: Transaction<DB> } = {},
): Promise<FileRef[]> {
  if (inputs.length === 0) throw bad("Chưa chọn tệp");
  if (inputs.length > MAX_FILES_PER_UPLOAD) throw bad(`Tối đa ${MAX_FILES_PER_UPLOAD} tệp mỗi lần tải`);
  const rule = getFilePurpose(purpose);
  if (!rule) throw new Error(`unknown file purpose ${purpose}`);
  const checked = [];
  for (const i of inputs) checked.push(await inspectUpload(purpose, i));
  const out: FileRef[] = [];
  for (const c of checked)
    out.push(await persist(deps, ctx, purpose, rule.scan, c.data, c.contentType, opts.trx));
  return out;
}

async function persist(
  deps: UploadDeps,
  ctx: TenantContext,
  purpose: FilePurpose,
  scan: boolean,
  data: Buffer,
  contentType: string,
  trx?: Transaction<DB>,
): Promise<FileRef> {
  const id = newId();
  const key = scan ? quarantineKey(ctx.organizationId, id) : finalKey(ctx.organizationId, purpose, id);
  await deps.files.storage.put(key, data);
  const insert = (t: Transaction<DB>) =>
    t
      .insertInto("file_objects")
      .values({
        id,
        organization_id: ctx.organizationId,
        storage_key: key,
        purpose,
        content_type: contentType,
        size_bytes: data.length,
        sha256: createHash("sha256").update(data).digest(),
        created_by: ctx.userId,
        deleted_at: null,
        scan_status: scan ? "pending" : "not_required",
        quarantined: scan,
      })
      .execute();
  try {
    if (trx) await insert(trx);
    else
      await withDbContext(
        deps.db,
        { organizationId: ctx.organizationId, userId: ctx.userId, activeRole: ctx.activeRole },
        insert,
      );
  } catch (e) {
    await deps.files.storage.remove(key);
    throw e;
  }
  // Enqueued after the insert. When the caller's transaction is still open, the scan job retries until the
  // row is visible (handler throws `file_not_visible_yet`, pg-boss retries with backoff).
  if (scan)
    await enqueueTenantJob(
      deps.jobs.queue,
      deps.jobs.ring,
      ctx,
      SCAN_JOB,
      { fileId: id, attempt: 1 },
      {
        idempotencyKey: `${SCAN_JOB}:${id}:1`,
      },
    );
  return { id, purpose, contentType, sizeBytes: data.length, scanStatus: scan ? "pending" : "not_required" };
}

/** Reads content inside an existing tenant transaction (jobs, imports). Refuses anything not clean. */
export async function readFileContentTx(
  trx: Transaction<DB>,
  storage: FileStorage,
  fileId: string,
): Promise<{ file: FileRow; content: Readable }> {
  const file = await trx
    .selectFrom("file_objects")
    .selectAll()
    .where("id", "=", fileId)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (!file) throw NotFoundError();
  if (!isReadable(file)) throw new FileNotReadyError();
  const data = await storage.get(file.storage_key);
  if (!data) throw NotFoundError();
  return { file, content: Readable.from([data]) };
}

/** The central read gate for requests: permission at THIS moment (canRead), then clean-only (FR-051a). */
export async function readFileContent(
  deps: { db: import("kysely").Kysely<DB>; files: { storage: FileStorage }; clock: { now(): Date } },
  ctx: TenantContext,
  fileId: string,
): Promise<Readable> {
  return withDbContext(
    deps.db,
    { organizationId: ctx.organizationId, userId: ctx.userId, activeRole: ctx.activeRole },
    async (trx) => {
      const file = await trx
        .selectFrom("file_objects")
        .selectAll()
        .where("id", "=", fileId)
        .where("deleted_at", "is", null)
        .executeTakeFirst();
      const rule = file && getFilePurpose(file.purpose);
      if (!file || !rule || !(await rule.canRead(trx, ctx, file, { now: deps.clock.now() })))
        throw NotFoundError();
      return (await readFileContentTx(trx, deps.files.storage, fileId)).content;
    },
  );
}
