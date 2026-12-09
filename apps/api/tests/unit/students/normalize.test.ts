import { describe, expect, it } from "vitest";
import {
  birthMonthOf,
  normalizeDisplayName,
  normalizeEmail,
  normalizePhoneVN,
  normalizeVietnameseName,
} from "../../../src/modules/students/core/normalize.ts";

// T041 (unit part), R2-12, FR-005: names compared without diacritics, case, extra spaces or Unicode form;
// phone numbers normalized to E.164 (+84…).
describe("normalizeVietnameseName", () => {
  it("removes diacritics, đ/Đ, case and repeated spaces", () => {
    expect(normalizeVietnameseName("  Nguyễn   Văn  Giả ")).toBe("nguyen van gia");
    expect(normalizeVietnameseName("ĐẶNG THỊ ĐÀO")).toBe("dang thi dao");
  });

  it("gives the same key for NFC and NFD input and different spellings of the same name", () => {
    const nfc = "Trần Thị Ánh (GIẢ LẬP)".normalize("NFC");
    const nfd = "Trần Thị Ánh (GIẢ LẬP)".normalize("NFD");
    expect(nfd).not.toBe(nfc);
    expect(normalizeVietnameseName(nfd)).toBe(normalizeVietnameseName(nfc));
    expect(normalizeVietnameseName("tran thi anh (gia lap)")).toBe(normalizeVietnameseName(nfc));
  });

  it("treats tabs and non-breaking spaces as spaces", () => {
    expect(normalizeVietnameseName("Lê\tHoàng Nam")).toBe("le hoang nam");
  });
});

describe("normalizeDisplayName", () => {
  it("stores NFC, trimmed, single-spaced names", () => {
    const v = normalizeDisplayName("  Phạm   Minh  Khôi ".normalize("NFD"));
    expect(v).toBe("Phạm Minh Khôi".normalize("NFC"));
    expect(v.normalize("NFC")).toBe(v);
  });
});

describe("normalizePhoneVN", () => {
  it.each([
    ["0912345678", "+84912345678"],
    ["0912 345 678", "+84912345678"],
    ["0912.345.678", "+84912345678"],
    ["84912345678", "+84912345678"],
    ["+84 912-345-678", "+84912345678"],
    ["(028) 3822 1234", "+842838221234"],
  ])("%s → %s", (input, expected) => {
    expect(normalizePhoneVN(input)).toBe(expected);
  });

  it.each(["", "123", "09123", "abcdefghij", "+1 650 555 1234", "0912345678901234"])(
    "rejects %s",
    (input) => {
      expect(normalizePhoneVN(input)).toBeNull();
    },
  );
});

describe("normalizeEmail / birthMonthOf", () => {
  it("lower-cases and trims e-mail; rejects malformed", () => {
    expect(normalizeEmail("  Me@Example.TEST ")).toBe("me@example.test");
    expect(normalizeEmail("not-an-email")).toBeNull();
  });
  it("birth month is the first day of the month", () => {
    expect(birthMonthOf("2020-03-14")).toBe("2020-03-01");
    expect(birthMonthOf("2019-12-01")).toBe("2019-12-01");
  });
});
