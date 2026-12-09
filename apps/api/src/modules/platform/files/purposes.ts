import type { Selectable, Transaction } from "kysely";
import type { DB, FileObjectsTable } from "../../../db/types.ts";
import type { TenantContext } from "../../authz/index.ts";

/**
 * File purposes registered by the owning modules (002 contract change #3, contracts/internal-interfaces.md §1,
 * research R2-09/R2-10). Replaces the 001 if/else by purpose in download.ts.
 * - `canRead` is evaluated at EVERY link issue and download (FR-031(a), FR-052).
 * - `scan: true` → uploads go to quarantine with `scan_status = pending`; only `clean` content is readable
 *   (FR-051a). There is no configuration that skips scanning: a purpose registered with scanning can never be
 *   re-registered without it.
 */
export type FilePurpose = FileObjectsTable["purpose"];
export type FileRow = Selectable<FileObjectsTable>;

/** Same shape as consent.openConsentCheckpoint(...) (contracts/internal-interfaces.md §3, FR-017b). */
export interface ConsentCheckpoint {
  assertStillAllowed(): Promise<void>;
}

export interface FilePurposeRule {
  maxBytes: number;
  /** Allowed content types, detected from CONTENT (magic bytes), never from the name. */
  contentTypes: string[];
  /**
   * 002 US7 (additive): content sniffing for formats without magic bytes (CSV), used only when the magic-byte
   * detection finds nothing. Must still decide from content, never from the name.
   */
  detectTextType?: (data: Buffer) => string | undefined;
  scan: boolean;
  /** Images are re-encoded after a clean verdict (EXIF/GPS removed, HEIC → JPEG) before becoming readable. */
  normalizeImages?: boolean;
  /**
   * Child photos (M3): opened by files.normalize_image before reading and re-checked right before writing.
   * The owning module (students) implements it with consent.openConsentCheckpoint(ctx, studentId, ["M3_CHILD_PHOTO"]).
   */
  openImageConsentCheckpoint?: (trx: Transaction<DB>, file: FileRow) => Promise<ConsentCheckpoint>;
  /** `at.now` is the service clock (injectable in tests). */
  canRead(trx: Transaction<DB>, ctx: TenantContext, file: FileRow, at: { now: Date }): Promise<boolean>;
  /** Write `file.downloaded` to the audit log on every link issued. */
  auditDownload: boolean;
}

const purposes = new Map<string, FilePurposeRule>();

export function registerFilePurpose(purpose: FilePurpose, rule: FilePurposeRule): void {
  const existing = purposes.get(purpose);
  if (existing?.scan && !rule.scan) throw new Error(`file purpose ${purpose}: scanning cannot be turned off`);
  if (rule.maxBytes <= 0 || rule.contentTypes.length === 0)
    throw new Error(`file purpose ${purpose}: invalid rule`);
  purposes.set(purpose, rule);
}

export function getFilePurpose(purpose: string): FilePurposeRule | undefined {
  return purposes.get(purpose);
}

/** Content is readable only when scanning is not required (001 purposes) or the file is clean (FR-051a). */
export function isReadable(file: Pick<FileRow, "scan_status" | "quarantined">): boolean {
  return (file.scan_status === "clean" || file.scan_status === "not_required") && !file.quarantined;
}

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/heic", "image/heif", "image/webp"];
export const quarantineKey = (orgId: string, id: string) => `org/${orgId}/quarantine/${id}`;
export const finalKey = (orgId: string, purpose: string, id: string) => `org/${orgId}/${purpose}/${id}`;
