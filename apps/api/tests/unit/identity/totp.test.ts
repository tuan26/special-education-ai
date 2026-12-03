import { describe, expect, it } from "vitest";
import {
  base32Decode,
  base32Encode,
  decryptSecret,
  encryptSecret,
  hotp,
  newOneTimeCode,
  normalizeCode,
  stepAt,
  verifyTotp,
} from "../../../src/modules/identity/domain/totp.ts";

// R-06: RFC 6238 test vector (SHA-1 secret "12345678901234567890").
const secret = Buffer.from("12345678901234567890");
describe("TOTP", () => {
  it("matches RFC 6238 vectors (6 digits)", () => {
    expect(hotp(secret, Math.floor(59 / 30))).toBe("287082");
    expect(hotp(secret, Math.floor(1111111109 / 30))).toBe("081804");
    expect(hotp(secret, Math.floor(2000000000 / 30))).toBe("279037");
  });
  it("accepts ±1 step and refuses replay of a used step", () => {
    const now = new Date(1111111109 * 1000);
    const code = hotp(secret, stepAt(now));
    const step = verifyTotp(secret, code, now, null);
    expect(step).toBe(stepAt(now));
    expect(verifyTotp(secret, code, now, step)).toBeNull();
    expect(verifyTotp(secret, hotp(secret, stepAt(now) - 1), now, null)).toBe(stepAt(now) - 1);
    expect(verifyTotp(secret, hotp(secret, stepAt(now) - 3), now, null)).toBeNull();
    expect(verifyTotp(secret, "12a456", now, null)).toBeNull();
  });
  it("base32 round-trips", () => {
    expect(base32Decode(base32Encode(secret)).equals(secret)).toBe(true);
  });
  it("encrypts secrets with AES-256-GCM and a versioned key; tampering fails", () => {
    const ring = {
      current: 2,
      keys: { 1: "old-key-0123456789abcdef0123456789", 2: "new-key-0123456789abcdef0123456789" },
    };
    const { enc, version } = encryptSecret(ring, secret);
    expect(version).toBe(2);
    expect(enc.includes(secret)).toBe(false);
    expect(decryptSecret(ring, enc, version).equals(secret)).toBe(true);
    const bad = Buffer.from(enc);
    bad[bad.length - 1] = bad[bad.length - 1]! ^ 1;
    expect(() => decryptSecret(ring, bad, version)).toThrow();
  });
  it("one-time codes are readable and normalize", () => {
    const c = newOneTimeCode();
    expect(c).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(normalizeCode(c.toLowerCase().replace("-", " "))).toBe(c.replace("-", ""));
  });
});
