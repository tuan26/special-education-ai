import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

/** TOTP (RFC 6238, SHA-1, 6 digits, 30 s) and secret encryption at rest (AES-256-GCM, versioned key) — R-06. */
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const STEP_SECONDS = 30;

export function base32Encode(buf: Buffer): string {
  let bits = 0,
    value = 0,
    out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.replace(/[\s=-]/g, "").toUpperCase();
  let bits = 0,
    value = 0;
  const out: number[] = [];
  for (const c of clean) {
    const idx = ALPHABET.indexOf(c);
    if (idx < 0) throw new Error("invalid base32");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function hotp(secret: Buffer, counter: number, digits = 6): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", secret).update(msg).digest();
  const offset = h[h.length - 1]! & 0x0f;
  const code = ((h.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits).toString();
  return code.padStart(digits, "0");
}

export const stepAt = (now: Date) => Math.floor(now.getTime() / 1000 / STEP_SECONDS);

/**
 * Verifies a code within ±1 step and refuses steps ≤ lastUsedStep (no replay of the same or older code).
 * Returns the matched step, or null.
 */
export function verifyTotp(
  secret: Buffer,
  code: string,
  now: Date,
  lastUsedStep: number | null,
): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const current = stepAt(now);
  for (const step of [current - 1, current, current + 1]) {
    if (lastUsedStep !== null && step <= lastUsedStep) continue;
    const expected = Buffer.from(hotp(secret, step));
    if (timingSafeEqual(expected, Buffer.from(code))) return step;
  }
  return null;
}

export const newTotpSecret = () => randomBytes(20);

export function otpauthUri(secret: Buffer, account: string, issuer: string): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${base32Encode(secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${STEP_SECONDS}`;
}

/** Groups the secret in blocks of 4 for manual entry. */
export const secretDisplay = (secret: Buffer) =>
  base32Encode(secret)
    .replace(/(.{4})/g, "$1 ")
    .trim();

export interface MfaKeyRing {
  current: number;
  keys: Record<number, string>;
}

const keyBytes = (k: string) => createHash("sha256").update(k).digest();

export function encryptSecret(ring: MfaKeyRing, secret: Buffer): { enc: Buffer; version: number } {
  const key = ring.keys[ring.current];
  if (!key) throw new Error("missing MFA key");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyBytes(key), iv);
  const ct = Buffer.concat([cipher.update(secret), cipher.final()]);
  return { enc: Buffer.concat([iv, cipher.getAuthTag(), ct]), version: ring.current };
}

export function decryptSecret(ring: MfaKeyRing, enc: Buffer, version: number): Buffer {
  const key = ring.keys[version];
  if (!key) throw new Error("unknown MFA key version");
  const decipher = createDecipheriv("aes-256-gcm", keyBytes(key), enc.subarray(0, 12));
  decipher.setAuthTag(enc.subarray(12, 28));
  return Buffer.concat([decipher.update(enc.subarray(28)), decipher.final()]);
}

/** Human-friendly one-time codes (no ambiguous characters), e.g. "K7QM-2XPA". */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newOneTimeCode(groups = 2, size = 4): string {
  const bytes = randomBytes(groups * size);
  const chars = [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
  return chars.match(new RegExp(`.{${size}}`, "g"))!.join("-");
}
export const normalizeCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");
