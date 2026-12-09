import { describe, expect, it } from "vitest";
import { computeConsentState, type ConsentDecisionFact } from "../../../src/modules/consent/index.ts";

// T012 (FR-019, FR-020, R2-05): effective consent state of one purpose, computed on read from immutable records.
// Rule: latest decision of EACH relationship holding consent authority and not ended; any withdrawn → withdrawn;
// granted + refused → conflict; only granted → granted; only refused → refused; nothing → none.
// A "granted" counts only while its relationship is still active AND verified (FR-016; implementation note in plan).
let seq = 0;
const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute));
function d(
  rel: string,
  decision: ConsentDecisionFact["decision"],
  minute: number,
  over: Partial<ConsentDecisionFact> = {},
): ConsentDecisionFact {
  seq++;
  return {
    recordId: `0190c000-0000-7000-8000-${String(seq).padStart(12, "0")}`,
    relationshipId: rel,
    recordedAt: at(minute),
    decision,
    formVersionId: `form-${minute}`,
    relationshipStatus: "active",
    hasConsentAuthority: true,
    relationshipVerified: true,
    ...over,
  };
}

describe("computeConsentState — one guardian with authority", () => {
  it("none without decisions", () => expect(computeConsentState([])).toEqual({ state: "none" }));
  it("granted, with the form version of that decision", () =>
    expect(computeConsentState([d("A", "granted", 1)])).toEqual({
      state: "granted",
      formVersionId: "form-1",
    }));
  it("refused", () => expect(computeConsentState([d("A", "refused", 1)]).state).toBe("refused"));
  it("granted then withdrawn → withdrawn", () =>
    expect(computeConsentState([d("A", "granted", 1), d("A", "withdrawn", 2)]).state).toBe("withdrawn"));
  it("withdrawn then granted again (new record) → granted with the newest form version", () =>
    expect(computeConsentState([d("A", "granted", 1), d("A", "withdrawn", 2), d("A", "granted", 3)])).toEqual(
      {
        state: "granted",
        formVersionId: "form-3",
      },
    ));
  it("refused then granted → granted; granted then refused → refused (latest decision wins)", () => {
    expect(computeConsentState([d("A", "refused", 1), d("A", "granted", 2)]).state).toBe("granted");
    expect(computeConsentState([d("A", "granted", 1), d("A", "refused", 2)]).state).toBe("refused");
  });
  it("input order does not matter; equal timestamps are ordered by record id", () => {
    const a = d("A", "granted", 5);
    const b = d("A", "withdrawn", 5); // same instant, larger id → later
    expect(computeConsentState([b, a]).state).toBe("withdrawn");
  });
});

describe("computeConsentState — several guardians (FR-020)", () => {
  it("both granted → granted, form version of the most recent grant", () =>
    expect(computeConsentState([d("A", "granted", 1), d("B", "granted", 4)])).toEqual({
      state: "granted",
      formVersionId: "form-4",
    }));
  it("one granted, the other refused → conflict (treated as not consented)", () =>
    expect(computeConsentState([d("A", "granted", 1), d("B", "refused", 2)]).state).toBe("conflict"));
  it("any withdrawal wins over the other's grant", () =>
    expect(
      computeConsentState([d("A", "granted", 1), d("B", "granted", 2), d("B", "withdrawn", 3)]).state,
    ).toBe("withdrawn"));
  it("both refused → refused", () =>
    expect(computeConsentState([d("A", "refused", 1), d("B", "refused", 2)]).state).toBe("refused"));
});

describe("computeConsentState — which relationships count", () => {
  it("ignores relationships without consent authority", () =>
    expect(
      computeConsentState([d("A", "granted", 1), d("B", "refused", 2, { hasConsentAuthority: false })]).state,
    ).toBe("granted"));
  it("ignores ended relationships entirely (their grant and their refusal)", () => {
    expect(computeConsentState([d("A", "granted", 1, { relationshipStatus: "ended" })]).state).toBe("none");
    expect(
      computeConsentState([d("A", "granted", 1), d("B", "withdrawn", 2, { relationshipStatus: "ended" })])
        .state,
    ).toBe("granted");
  });
  it("a grant from a relationship that is now restricted or unverified no longer counts (fail closed)", () => {
    expect(computeConsentState([d("A", "granted", 1, { relationshipStatus: "restricted" })]).state).toBe(
      "none",
    );
    expect(computeConsentState([d("A", "granted", 1, { relationshipVerified: false })]).state).toBe("none");
  });
  it("…but its refusal or withdrawal still counts", () => {
    expect(
      computeConsentState([d("A", "granted", 1), d("B", "refused", 2, { relationshipStatus: "restricted" })])
        .state,
    ).toBe("conflict");
    expect(
      computeConsentState([d("A", "granted", 1), d("B", "withdrawn", 2, { relationshipVerified: false })])
        .state,
    ).toBe("withdrawn");
  });
  it("an older grant of a relationship is superseded by its newer, non-counting decision", () =>
    expect(
      computeConsentState([d("A", "granted", 1), d("A", "granted", 2, { relationshipVerified: false })])
        .state,
    ).toBe("none"));
});
