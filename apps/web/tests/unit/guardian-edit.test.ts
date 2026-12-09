import { describe, expect, it } from "vitest";
import { relationshipPatch, voidsVerification } from "@/components/students/guardians/relationship-edit";

// Lane H (b): the guardian card edits FR-012 flags with PATCH + the read model's version (optimistic lock).
const r = {
  relationType: "mother" as const,
  hasConsentAuthority: false,
  mayBeContacted: true,
  isPrimaryContact: true,
  version: 3,
};
const same = {
  relationType: "mother" as const,
  hasConsentAuthority: false,
  mayBeContacted: true,
  isPrimaryContact: true,
};

describe("relationshipPatch", () => {
  it("null when nothing changed", () => {
    expect(relationshipPatch(r, same)).toBeNull();
  });
  it("only changed fields + version", () => {
    expect(relationshipPatch(r, { ...same, hasConsentAuthority: true })).toEqual({
      hasConsentAuthority: true,
      version: 3,
    });
    expect(relationshipPatch(r, { ...same, relationType: "legal_guardian", mayBeContacted: false })).toEqual({
      relationType: "legal_guardian",
      mayBeContacted: false,
      version: 3,
    });
  });
  it("primary contact can only be set, never cleared", () => {
    expect(relationshipPatch(r, { ...same, isPrimaryContact: false })).toBeNull();
    expect(relationshipPatch({ ...r, isPrimaryContact: false }, { ...same, isPrimaryContact: true })).toEqual(
      { isPrimaryContact: true, version: 3 },
    );
  });
});

describe("voidsVerification", () => {
  it("warns only for a verified relationship whose type or authority changes", () => {
    expect(voidsVerification({ verificationStatus: "verified" }, { hasConsentAuthority: true })).toBe(true);
    expect(voidsVerification({ verificationStatus: "verified" }, { relationType: "father" })).toBe(true);
    expect(voidsVerification({ verificationStatus: "verified" }, { mayBeContacted: false })).toBe(false);
    expect(voidsVerification({ verificationStatus: "unverified" }, { hasConsentAuthority: true })).toBe(
      false,
    );
    expect(voidsVerification({ verificationStatus: "verified" }, null)).toBe(false);
  });
});
