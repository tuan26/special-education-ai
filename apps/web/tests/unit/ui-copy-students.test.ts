import { describe, expect, it } from "vitest";
import { vi } from "@/messages/vi";

// FR-081a (part of T182): 002 copy has no internal codes and nothing that ranks children or staff.
const strings = (v: unknown): string[] =>
  typeof v === "string"
    ? [v]
    : Array.isArray(v)
      ? v.flatMap(strings)
      : v && typeof v === "object"
        ? Object.values(v).flatMap(strings)
        : [];

describe("students copy", () => {
  const all = strings(vi.students);
  it("has no sensitivity/consent/source codes or raw states", () => {
    for (const s of all) {
      expect(s, s).not.toMatch(/\b(S[0-3]|M[1-5]|N[1-6])\b/);
      expect(s, s).not.toMatch(/\b(pending|failed|unverified|verified|consent_m1)\b/);
    }
  });
  it("has no ranking or comparison wording", () => {
    for (const s of all)
      expect(s.toLowerCase(), s).not.toMatch(/xếp hạng|bảng xếp|điểm số|tiến bộ nhất|top \d/);
  });
});
