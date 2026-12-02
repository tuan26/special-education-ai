import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

/**
 * Shared file store (FR-031). Storage keys are random (`org/<orgId>/<purpose>/<uuid>`), never the original name.
 * Downloads only through short-lived signed links (≤ 5 minutes) issued after an authorization check.
 * Adapters: local disk (development / single server) and memory (tests). An S3-compatible adapter (MinIO or
 * the chosen provider) plugs in behind the same interface once hosting is decided.
 */
export interface FileStorage {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  remove(key: string): Promise<void>;
}

export function localFileStorage(root: string): FileStorage {
  const base = resolve(root);
  const path = (key: string) => {
    if (!/^org\/[0-9a-f-]{36}\/[a-z_]+\/[0-9a-f-]{36}$/.test(key)) throw new Error("invalid storage key");
    return join(base, key);
  };
  return {
    async put(key, data) {
      await mkdir(dirname(path(key)), { recursive: true });
      await writeFile(path(key), data, { mode: 0o600 });
    },
    get: (key) => readFile(path(key)).catch(() => null),
    remove: (key) => rm(path(key), { force: true }),
  };
}

export function memoryFileStorage(): FileStorage & { files: Map<string, Buffer> } {
  const files = new Map<string, Buffer>();
  return {
    files,
    put: async (k, d) => void files.set(k, d),
    get: async (k) => files.get(k) ?? null,
    remove: async (k) => void files.delete(k),
  };
}

export const DOWNLOAD_LINK_TTL_MS = 5 * 60 * 1000;

export interface DownloadGrant {
  /** Organization and file the link was issued for: re-checked on every download (FR-031(a)). */
  orgId: string;
  fileId: string;
  key: string;
  contentType: string;
  fileName: string;
  userId: string;
  exp: number;
}

export function signDownload(secret: string, grant: DownloadGrant): string {
  const payload = Buffer.from(JSON.stringify(grant)).toString("base64url");
  const sig = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyDownload(secret: string, token: string, now: Date): DownloadGrant | null {
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(createHmac("sha256", secret).update(payload).digest("base64url"));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const g = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as DownloadGrant;
    return g.exp > now.getTime() ? g : null;
  } catch {
    return null;
  }
}
