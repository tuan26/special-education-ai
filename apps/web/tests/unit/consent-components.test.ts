import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  ConsentBadges,
  PURPOSES,
  canConsent,
  purposesOf,
} from "@/components/students/consent/consent-section";
import type { FormVersion } from "@/components/students/consent/api";
import type { GuardianRelationship } from "@/lib/students/types";
import { viConsent } from "@/messages/vi-consent";

// T081–T083 (US3, Lane B): consent badges carry words (FR-084), only verified guardians with authority may consent
// (FR-016), forms limit the purposes, and the copy never claims recall of data already sent elsewhere.
const text = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const rel = (over: Partial<GuardianRelationship> = {}): GuardianRelationship => ({
  id: "00000000-0000-4000-8000-000000000001",
  guardian: { id: "00000000-0000-4000-8000-000000000002", fullName: "Phụ huynh GIẢ LẬP" },
  relationType: "mother",
  hasConsentAuthority: true,
  mayBeContacted: true,
  isPrimaryContact: true,
  status: "active",
  verificationStatus: "verified",
  version: 1,
  accountLinks: [],
  ...over,
});

describe("ConsentBadges", () => {
  it("renders one badge per purpose with the state in words", () => {
    const states = {
      M1_EDUCATION_RECORD: { state: "granted" },
      M2_HEALTH_RECORD: { state: "refused" },
      M3_CHILD_PHOTO: { state: "withdrawn" },
      M4_GUARDIAN_ONLINE_SHARING: { state: "conflict" },
      M5_AI_PROCESSING: { state: "none" },
    } as const;
    const t = text(renderToStaticMarkup(h(ConsentBadges, { states })));
    for (const p of PURPOSES) expect(t).toContain(viConsent.purpose[p]);
    for (const s of ["Đã đồng ý", "Không đồng ý", "Đã rút đồng ý", "coi như chưa đồng ý", "Chưa ghi nhận"])
      expect(t).toContain(s);
  });
});

describe("helpers", () => {
  it("only active, verified relationships with consent authority may consent", () => {
    expect(canConsent(rel())).toBe(true);
    expect(canConsent(rel({ verificationStatus: "unverified" }))).toBe(false);
    expect(canConsent(rel({ hasConsentAuthority: false }))).toBe(false);
    expect(canConsent(rel({ status: "restricted" }))).toBe(false);
  });

  it("a form version limits the purposes that can be recorded with it", () => {
    const form = {
      purposeVersions: [
        { code: "M1_EDUCATION_RECORD", version: 1 },
        { code: "M5_AI_PROCESSING", version: 1 },
      ],
    } as unknown as FormVersion;
    expect(purposesOf(form)).toEqual(["M1_EDUCATION_RECORD", "M5_AI_PROCESSING"]);
    expect(purposesOf(undefined)).toEqual([]);
  });
});

describe("copy", () => {
  it("sample wording is labelled and withdrawal never promises recall of data already sent", () => {
    expect(viConsent.sampleLabel).toBe("MẪU — CHƯA DUYỆT PHÁP LÝ");
    expect(viConsent.withdraw.consequences.join(" ")).toContain("không thể thu hồi");
    expect(viConsent.intake.v2Locked).toBe("Chưa được phê duyệt");
    expect(viConsent.intake.evidenceHint).toContain("Không nhập số giấy tờ");
  });
});
