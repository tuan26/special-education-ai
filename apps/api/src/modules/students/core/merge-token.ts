import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Merge preview token (T195, FR-006a; plan "Đợt hoàn thiện 2026-12-08"): HMAC-SHA256 over the organization, the
 * person, both profile ids, the database plan fingerprint (changes when anything the merge depends on changes) and the
 * conflicting / proposed-fill field names; valid 15 minutes. Signed with the file-link key under its own domain
 * label so a token of one kind is never accepted as the other. Contains IDs and field names only.
 */
export const MERGE_PREVIEW_TTL_MS = 15 * 60 * 1000;
const DOMAIN = "sea.merge-preview.v1";

export interface MergePreviewGrant {
  o: string;
  u: string;
  s: string;
  t: string;
  f: string;
  c: string[];
  fill: string[];
  exp: number;
}

const mac = (key: string, payload: string) =>
  createHmac("sha256", key).update(`${DOMAIN}.${payload}`).digest("base64url");

export function signMergePreview(key: string, g: MergePreviewGrant): string {
  const payload = Buffer.from(JSON.stringify(g)).toString("base64url");
  return `${payload}.${mac(key, payload)}`;
}

export function verifyMergePreview(key: string, token: string, now: Date): MergePreviewGrant | null {
  const [payload, sig, extra] = token.split(".");
  if (!payload || !sig || extra !== undefined) return null;
  const expected = Buffer.from(mac(key, payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const g = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as MergePreviewGrant;
    if (!Array.isArray(g.c) || !Array.isArray(g.fill) || typeof g.f !== "string") return null;
    return g.exp > now.getTime() ? g : null;
  } catch {
    return null;
  }
}
