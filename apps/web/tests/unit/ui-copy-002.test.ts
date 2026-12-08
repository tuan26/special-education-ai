import { ErrorCode } from "@sea/contracts";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TeacherCardView } from "@/components/students/teacher-card";
import type { TeacherCard } from "@/lib/students/types";
import { vi } from "@/messages/vi";
import { viAccess } from "@/messages/vi-access";
import { viConsent } from "@/messages/vi-consent";
import { viGuardians } from "@/messages/vi-guardians";
import { viMerge } from "@/messages/vi-merge";

// T182 (FR-081a): what a user reads on the 002 screens has no internal codes (sensitivity S0–S3, consent purposes
// M1–M5, sources N1–N6, raw states such as `pending`/`failed`, API error codes) and nothing that ranks or compares
// children or staff. Covers every 002 message bundle, literal Vietnamese text inside 002 components, and a rendered
// teacher card. Rendered pages are scanned too, in tests/e2e/a11y-students.spec.ts (same rules, real DOM).
export const INTERNAL_CODE = /\b(S[0-3]|S2F|S3M|M[1-5]|N[1-6]|V[1-3])\b/;
const RAW_STATE =
  /\b(pending|failed|unverified|verified|clean|infected|quarantined|intake|withdrawn|granted|refused|draft|lead_teacher|lead_specialist)\b/;
const RANKING =
  /xếp hạng|bảng xếp|điểm số|tiến bộ nhất|kém nhất|giỏi nhất|so với các bạn|so sánh giáo viên|top \d/i;
const ERROR_CODES = new RegExp(`\\b(${ErrorCode.options.filter((c) => c.includes("_")).join("|")})\\b`);

const strings = (v: unknown): string[] =>
  typeof v === "string"
    ? [v]
    : Array.isArray(v)
      ? v.flatMap(strings)
      : v && typeof v === "object"
        ? Object.values(v).flatMap(strings)
        : [];

function assertCopy(all: string[]) {
  for (const s of all) {
    expect(s, s).not.toMatch(INTERNAL_CODE);
    expect(s, s).not.toMatch(RAW_STATE);
    expect(s, s).not.toMatch(ERROR_CODES);
    expect(s, s).not.toMatch(RANKING);
  }
}

describe("002 message bundles (FR-081a)", () => {
  const bundles = {
    students: strings(vi.students),
    apiErrors: strings(vi.apiErrors),
    consent: strings(viConsent),
    access: strings(viAccess),
    merge: strings(viMerge),
    guardians: strings(viGuardians),
  };
  it("covers the 002 bundles", () => {
    expect(bundles.students.length).toBeGreaterThan(300);
    expect(bundles.consent.length).toBeGreaterThan(40);
    expect(bundles.access.length).toBeGreaterThan(20);
  });
  for (const [name, all] of Object.entries(bundles))
    it(`${name}: no internal codes, raw states, API error codes or ranking`, () => assertCopy(all));
});

/** Vietnamese string literals and JSX text inside 002 components (copy that bypassed the message bundles). */
function literalTexts(dir: string): { file: string; text: string }[] {
  const out: { file: string; text: string }[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...literalTexts(p));
    else if (/\.tsx?$/.test(name) && !name.includes("mock")) {
      const src = readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
      const vnLetter = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
      for (const m of src.matchAll(/"([^"\n]{3,})"|`([^`\n]{3,})`|>([^<>{}\n]{3,})</g)) {
        const text = (m[1] ?? m[2] ?? m[3] ?? "").trim();
        if (vnLetter.test(text)) out.push({ file: p, text });
      }
    }
  }
  return out;
}

describe("literal copy inside 002 components", () => {
  const root = join(__dirname, "../../components/students");
  const found = literalTexts(root);
  it("finds the component sources", () => {
    expect(found.length).toBeGreaterThan(0);
  });
  it("no internal codes, raw states or ranking in literal Vietnamese text", () => {
    for (const { file, text } of found) {
      expect(text, `${file}: ${text}`).not.toMatch(INTERNAL_CODE);
      expect(text, `${file}: ${text}`).not.toMatch(RANKING);
    }
  });
});

const item = (id: string, kind: TeacherCard["safetyNotes"][number]["kind"], content: string) => ({
  id,
  kind,
  content,
  sourceCode: "N4_PARENT_REPORTED" as const,
  status: "active" as const,
});
const CARD: TeacherCard = {
  student: {
    id: "s1",
    fullName: "Trần Gia Bảo (GIẢ LẬP)",
    preferredName: "Bin",
    birthMonth: "2020-03-01",
    isSynthetic: true,
    branchName: "CN (GIẢ LẬP)",
  },
  safetyNotes: [item("a", "safety_note", "Dị ứng đậu phộng (GIẢ LẬP)")],
  interests: [item("b", "interest", "Xe lửa (GIẢ LẬP)")],
  strengths: [item("c", "strength", "Nhớ đường (GIẢ LẬP)")],
  supportNeeds: [item("d", "support_need", "Báo trước khi chuyển hoạt động (GIẢ LẬP)")],
  helpfulSupports: [item("e", "helpful_support", "Đếm ngược 5–1 (GIẢ LẬP)")],
  motivators: [item("f", "motivator", "Được chọn đồ chơi (GIẢ LẬP)")],
  appliedApproaches: [item("g", "applied_approach", "Lịch hình ảnh (GIẢ LẬP)")],
  assignees: [{ membershipId: "m", displayName: "Cô Mai Anh (GIẢ LẬP)", careRole: "lead_teacher" }],
  sharedRecommendations: [],
  safetyState: "has_data",
};

describe("rendered teacher card", () => {
  it("shows source and role labels, never codes or raw states", () => {
    const text = renderToStaticMarkup(h(TeacherCardView, { card: CARD }))
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ");
    expect(text).toContain("Lưu ý an toàn");
    expect(text).not.toMatch(INTERNAL_CODE);
    expect(text).not.toMatch(RAW_STATE);
  });
});

describe("access log shows words, not codes (FR-081a)", () => {
  it("maps level denials, consent and sensitive-access reasons and sections", async () => {
    const { reasonLabel, sectionLabel } = await import("@/components/students/access-log");
    for (const code of ["student_level:S2", "student_level:S3M:apply", "consent_withdrawn", "verify_record"])
      expect(reasonLabel(code), code).not.toMatch(INTERNAL_CODE);
    expect(reasonLabel("student_level:S2")).not.toContain("student_level");
    expect(sectionLabel("external_records")).toBe("Hồ sơ khám");
  });
});
