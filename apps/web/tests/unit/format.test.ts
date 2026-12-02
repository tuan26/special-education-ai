import { describe, expect, it } from "vitest";
import { qrPath } from "@/lib/qr";
import {
  formatDate,
  formatDateTime,
  isOtp,
  looksLikeEmail,
  normalizeOneTimeCode,
  normalizeOtp,
  oneTimeCodeLength,
} from "@/lib/format";
import { securityEventText } from "@/lib/security-events";
import { vi } from "@/messages/vi";

describe("dates in Asia/Ho_Chi_Minh", () => {
  it("formats dd/mm/yyyy and 24-hour time (UTC+7)", () => {
    expect(formatDate("2026-12-01T18:30:00Z")).toBe("02/12/2026");
    expect(formatDateTime("2026-12-02T07:05:00Z")).toBe("02/12/2026 14:05");
    expect(formatDateTime("2026-12-02T16:59:00Z")).toBe("02/12/2026 23:59");
    expect(formatDate("not a date")).toBe("");
  });
});

describe("codes", () => {
  it("normalizes printed one-time codes", () => {
    expect(normalizeOneTimeCode("k7qm 2xpa")).toBe("K7QM-2XPA");
    expect(normalizeOneTimeCode(" K7QM-2XPA ")).toBe("K7QM-2XPA");
    expect(normalizeOneTimeCode("k7q-m2xpa")).toBe("K7QM-2XPA");
    expect(oneTimeCodeLength("k7qm - 2xpa")).toBe(8);
  });
  it("keeps 6 digits for authenticator codes", () => {
    expect(normalizeOtp("123 456")).toBe("123456");
    expect(normalizeOtp("1234567")).toBe("123456");
    expect(isOtp("123456")).toBe(true);
    expect(isOtp("12345a")).toBe(false);
  });
  it("checks e-mail shape", () => {
    expect(looksLikeEmail("lan@trungtam.vn")).toBe(true);
    expect(looksLikeEmail("lan@trungtam")).toBe(false);
  });
});

describe("security notifications", () => {
  it("maps every known event type to a Vietnamese sentence and unknown ones to a generic one", () => {
    const types = [
      "password_changed",
      "password_reset",
      "mfa_enabled",
      "mfa_disabled",
      "mfa_reset",
      "mfa_factor_added",
      "mfa_factor_removed",
      "mfa_recovery_regenerated",
      "mfa_recovery_code_used",
      "account_recovery_regenerated",
      "account_recovery_code_used",
      "email_added",
      "email_changed",
      "new_device_login",
      "account_locked",
      "recovery_requested",
      "session_revoked_by_other",
      "token_reuse",
      "role_changed",
    ];
    for (const type of types) {
      const text = securityEventText(type);
      expect(text).not.toBe(vi.securityEvents.unknown);
      expect(text.endsWith(".")).toBe(true);
    }
    expect(securityEventText("something_new")).toBe(vi.securityEvents.unknown);
    expect(securityEventText("toString")).toBe(vi.securityEvents.unknown);
  });
});

describe("QR code", () => {
  it("renders an otpauth URI as an SVG path with a quiet zone", () => {
    const { size, d } = qrPath("otpauth://totp/GDDB:lan?secret=JBSWY3DPEHPK3PXP&issuer=GDDB");
    expect(size).toBeGreaterThanOrEqual(21 + 8);
    expect(d.startsWith("M")).toBe(true);
  });
});
