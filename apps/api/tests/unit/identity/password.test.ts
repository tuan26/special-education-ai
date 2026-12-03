import { describe, expect, it } from "vitest";
import {
  checkPasswordPolicy,
  hashPassword,
  verifyPassword,
} from "../../../src/modules/identity/domain/password.ts";

// TC-38 / FR-012.
describe("password policy", () => {
  it("accepts a long, uncommon passphrase", () => {
    expect(checkPasswordPolicy("Bé An thích tô màu 2026", { email: "co.lan@example.test" })).toEqual([]);
  });
  it("enforces length 10–128 (counting Vietnamese characters correctly)", () => {
    expect(checkPasswordPolicy("ngắn123", {})).toContain("too_short");
    expect(checkPasswordPolicy("a".repeat(129), {})).toContain("too_long");
    expect(checkPasswordPolicy("đặc biệt ạ", {})).not.toContain("too_short");
  });
  it("rejects common passwords case-insensitively", () => {
    expect(checkPasswordPolicy("MatKhau123", {})).toContain("too_common");
  });
  it("rejects passwords containing the username or email local part", () => {
    expect(checkPasswordPolicy("lan.nguyen-2026!", { username: "lan.nguyen" })).toContain(
      "contains_identifier",
    );
    expect(checkPasswordPolicy("giaovien.hoa999x", { email: "giaovien.hoa@example.test" })).toContain(
      "contains_identifier",
    );
  });
  it("hashes with argon2id and verifies", async () => {
    const h = await hashPassword("một mật khẩu đủ dài");
    expect(h.startsWith("$argon2id$")).toBe(true);
    expect(h).toContain("m=19456,t=2,p=1");
    expect(await verifyPassword(h, "một mật khẩu đủ dài")).toBe(true);
    expect(await verifyPassword(h, "sai mật khẩu")).toBe(false);
  });
});
