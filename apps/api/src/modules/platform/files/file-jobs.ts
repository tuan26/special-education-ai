import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import type { OrgRole } from "@sea/contracts";
import type { Transaction } from "kysely";
import sharp from "sharp";
import { z } from "zod";
import type { DB } from "../../../db/types.ts";
import { recordAudit } from "../../audit/index.ts";
import type { TenantContext } from "../../authz/index.ts";
import { enqueueTenantJob, registerJob, type JobQueue, type JobRunContext } from "../jobs/jobs.ts";
import type { JobKeyRing } from "../jobs/signing.ts";
import { notifyUser, type NotificationKind } from "../notifications/index.ts";
import { finalKey, getFilePurpose, IMAGE_TYPES, type FileRow } from "./purposes.ts";
import { limitScanner, type MalwareScanner } from "./scanner.ts";
import { NORMALIZE_JOB, SCAN_JOB } from "./store.ts";
import type { FileStorage } from "./storage.ts";

/**
 * Jobs `files.scan` and `files.normalize_image` (T030, FR-051, FR-051a, contracts/internal-interfaces.md §5).
 *
 * files.scan (idempotent per file): reads the quarantined bytes, scans with at most CLAMD_MAX_CONCURRENCY scans at
 * once and a per-file timeout. infected → content deleted, row kept, audit `file.malware_detected`, uploader
 * notified, ops hook. error/timeout → `failed` (still quarantined), retried up to `maxAttempts`, never clean.
 * clean → non-image: moved to the final key and marked clean; image of a purpose with `normalizeImages`: stays
 * `pending` with `scanned_at` set (verdict recorded) until files.normalize_image has re-encoded it, so the original
 * with EXIF/GPS is never readable (plan "Ghi chú triển khai").
 *
 * files.normalize_image: only after a clean verdict; HEIC → JPEG, other images re-encoded without metadata;
 * child photos open the M3 consent checkpoint and re-check it right before writing (FR-017b). A stop or a decode
 * failure leaves the file unreadable (`failed`) and deletes the quarantined content.
 */
export interface FileJobDeps {
  storage: FileStorage | null;
  scanner: MalwareScanner;
  queue: JobQueue;
  ring: JobKeyRing;
  /** CLAMD_MAX_CONCURRENCY (default 1). The worker should also run the queue with the same local concurrency. */
  maxConcurrency?: number;
  /** CLAMD_TIMEOUT_MS (default 60 s per file). */
  scanTimeoutMs?: number;
  maxAttempts?: number;
  appEnv: "development" | "test" | "staging" | "production";
  decodeHeic?: (input: {
    buffer: Buffer;
  }) => Promise<{ width: number; height: number; data: Uint8ClampedArray }>;
  /** Operator alert on malware (FR-055); defaults to nothing besides the audit event. */
  onMalware?: (info: { organizationId: string; fileId: string }) => void;
  now?: () => Date;
}

const MAX_PIXELS = 40_000_000;

async function defaultDecodeHeic(input: { buffer: Buffer }) {
  const { default: decode } = await import("heic-decode");
  return decode(input);
}

export function registerFileJobs(deps: FileJobDeps): void {
  if (deps.scanner.isFake && (deps.appEnv === "production" || deps.appEnv === "staging"))
    throw new Error("FakeScanner is not allowed outside development/test (FR-051a)");
  const scanner = limitScanner(deps.scanner, deps.maxConcurrency ?? 1);
  const timeoutMs = deps.scanTimeoutMs ?? 60_000;
  const maxAttempts = deps.maxAttempts ?? 3;
  const now = deps.now ?? (() => new Date());
  const decodeHeic = deps.decodeHeic ?? defaultDecodeHeic;

  const storage = () => {
    if (!deps.storage) throw new Error("file storage not configured");
    return deps.storage;
  };
  const load = async (trx: Transaction<DB>, id: string) => {
    const f = await trx.selectFrom("file_objects").selectAll().where("id", "=", id).executeTakeFirst();
    // Row not visible yet (uploader's transaction still open) → throw so the queue retries later.
    if (!f) throw new Error("file_not_visible_yet");
    return f;
  };
  const notify = async (trx: Transaction<DB>, f: FileRow, kind: NotificationKind) => {
    if (f.created_by)
      await notifyUser(
        trx,
        { organizationId: f.organization_id },
        {
          userId: f.created_by,
          kind,
          refType: "file",
          refId: f.id,
        },
      ).catch(() => undefined);
  };
  const enqueueAgain = (job: JobRunContext, name: string, payload: object, key: string) =>
    enqueueTenantJob(
      deps.queue,
      deps.ring,
      {
        organizationId: job.organizationId!,
        userId: job.actor!.id,
        activeRole: (job.activeRole ?? undefined) as OrgRole,
      } as TenantContext,
      name,
      payload,
      { idempotencyKey: key },
    );
  const release = async (trx: Transaction<DB>, f: FileRow, data: Buffer, contentType: string) => {
    const key = finalKey(f.organization_id, f.purpose, f.id);
    await storage().put(key, data);
    await trx
      .updateTable("file_objects")
      .set({
        storage_key: key,
        content_type: contentType,
        size_bytes: data.length,
        sha256: createHash("sha256").update(data).digest(),
        scan_status: "clean",
        quarantined: false,
        scanned_at: f.scanned_at ?? now(),
      })
      .where("id", "=", f.id)
      .execute();
    if (key !== f.storage_key) await storage().remove(f.storage_key);
  };
  const stop = async (trx: Transaction<DB>, f: FileRow, kind: NotificationKind) => {
    await storage().remove(f.storage_key);
    await trx.updateTable("file_objects").set({ scan_status: "failed" }).where("id", "=", f.id).execute();
    await notify(trx, f, kind);
  };

  registerJob({
    name: SCAN_JOB,
    tenantScoped: true,
    payload: z.object({ fileId: z.uuid(), attempt: z.number().int().min(1).max(20) }),
    async handler(job, p) {
      const trx = job.trx;
      const f = await load(trx, p.fileId);
      const rule = getFilePurpose(f.purpose);
      if (!rule?.scan || f.deleted_at) return;
      if (!(f.scan_status === "pending" || f.scan_status === "failed") || f.scanned_at) return;
      const data = await storage().get(f.storage_key);
      const verdict = data ? await scanner.scan(Readable.from([data]), { timeoutMs }) : "error";
      const attempts = f.scan_attempts + 1;

      if (verdict === "infected") {
        await storage().remove(f.storage_key);
        await trx
          .updateTable("file_objects")
          .set({ scan_status: "infected", scanned_at: now(), scan_attempts: attempts })
          .where("id", "=", f.id)
          .execute();
        await recordAudit(trx, {
          organizationId: f.organization_id,
          actorType: "system",
          action: "file.malware_detected",
          outcome: "failure",
          targetType: "file",
          targetId: f.id,
          reason: f.purpose,
        });
        await notify(trx, f, "file.malware_detected");
        deps.onMalware?.({ organizationId: f.organization_id, fileId: f.id });
        return;
      }
      if (verdict === "error") {
        await trx
          .updateTable("file_objects")
          .set({ scan_status: "failed", scan_attempts: attempts })
          .where("id", "=", f.id)
          .execute();
        if (attempts < maxAttempts)
          await enqueueAgain(
            job,
            SCAN_JOB,
            { fileId: f.id, attempt: attempts + 1 },
            `${SCAN_JOB}:${f.id}:${attempts + 1}`,
          );
        else await notify(trx, f, "file.scan_failed");
        return;
      }
      // clean
      if (rule.normalizeImages && IMAGE_TYPES.includes(f.content_type)) {
        await trx
          .updateTable("file_objects")
          .set({ scan_status: "pending", scanned_at: now(), scan_attempts: attempts })
          .where("id", "=", f.id)
          .execute();
        await enqueueAgain(job, NORMALIZE_JOB, { fileId: f.id }, `${NORMALIZE_JOB}:${f.id}`);
        return;
      }
      await trx.updateTable("file_objects").set({ scan_attempts: attempts }).where("id", "=", f.id).execute();
      await release(trx, { ...f, scanned_at: now() }, data!, f.content_type);
    },
  });

  registerJob({
    name: NORMALIZE_JOB,
    tenantScoped: true,
    payload: z.object({ fileId: z.uuid() }),
    async handler(job, p) {
      const trx = job.trx;
      const f = await load(trx, p.fileId);
      const rule = getFilePurpose(f.purpose);
      // Only after a recorded clean verdict, while still quarantined (idempotent: anything else is done/refused).
      if (!rule?.normalizeImages || f.deleted_at) return;
      if (f.scan_status !== "pending" || !f.scanned_at || !f.quarantined) return;

      let checkpoint: { assertStillAllowed(): Promise<void> } | null = null;
      if (rule.openImageConsentCheckpoint) {
        try {
          checkpoint = await rule.openImageConsentCheckpoint(trx, f);
        } catch {
          return stop(trx, f, "file.processing_stopped"); // `stopped_consent`
        }
      }
      const data = await storage().get(f.storage_key);
      if (!data) return stop(trx, f, "file.scan_failed");
      let out: { data: Buffer; contentType: string };
      try {
        out = await reencode(data, f.content_type, decodeHeic);
      } catch {
        return stop(trx, f, "file.scan_failed");
      }
      if (checkpoint) {
        try {
          await checkpoint.assertStillAllowed();
        } catch {
          return stop(trx, f, "file.processing_stopped"); // `stopped_consent`: nothing written
        }
      }
      await release(trx, f, out.data, out.contentType);
    },
  });
}

/** Decodes and re-encodes: drops EXIF/GPS/XMP and hidden payloads; HEIC/HEIF → JPEG (R2-10). */
async function reencode(
  data: Buffer,
  contentType: string,
  decodeHeic: NonNullable<FileJobDeps["decodeHeic"]>,
): Promise<{ data: Buffer; contentType: string }> {
  if (contentType === "image/heic" || contentType === "image/heif") {
    const img = await decodeHeic({ buffer: data });
    if (img.width * img.height > MAX_PIXELS) throw new Error("image too large");
    const jpeg = await sharp(Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength), {
      raw: { width: img.width, height: img.height, channels: 4 },
    })
      .jpeg({ quality: 85 })
      .toBuffer();
    return { data: jpeg, contentType: "image/jpeg" };
  }
  const img = sharp(data, { limitInputPixels: MAX_PIXELS, failOn: "error" }).rotate();
  if (contentType === "image/png") return { data: await img.png().toBuffer(), contentType };
  if (contentType === "image/webp") return { data: await img.webp({ quality: 85 }).toBuffer(), contentType };
  return { data: await img.jpeg({ quality: 85 }).toBuffer(), contentType: "image/jpeg" };
}
