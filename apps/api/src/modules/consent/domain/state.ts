/**
 * Effective consent state of one purpose for one child, computed on read (T012, FR-019, FR-020, R2-05).
 * SQL twin: consent_state_internal (migration 0017); the gate cross-checks both and denies on disagreement.
 *
 * Rule: take the latest decision (recordedAt, then recordId) of EACH relationship that holds consent authority and is
 * not ended. A refusal/withdrawal counts as is; a grant counts only while that relationship is still active AND
 * verified (FR-016 — a grant from a relationship that became restricted/unverified no longer authorizes processing).
 * Any withdrawn → withdrawn; granted + refused → conflict; only granted → granted; only refused → refused; else none.
 */
export type ConsentState = "granted" | "refused" | "withdrawn" | "conflict" | "none";

export interface ConsentDecisionFact {
  recordId: string;
  relationshipId: string;
  recordedAt: Date;
  decision: "granted" | "refused" | "withdrawn";
  formVersionId: string;
  /** Current state of the relationship (not at recording time). */
  relationshipStatus: "active" | "restricted" | "ended";
  hasConsentAuthority: boolean;
  relationshipVerified: boolean;
}

export interface ConsentStateResult {
  state: ConsentState;
  /** Form version of the most recent counting grant; only when state = granted. */
  formVersionId?: string;
}

const later = (a: ConsentDecisionFact, b: ConsentDecisionFact) =>
  a.recordedAt.getTime() !== b.recordedAt.getTime()
    ? a.recordedAt.getTime() > b.recordedAt.getTime()
    : a.recordId.toLowerCase() > b.recordId.toLowerCase();

export function computeConsentState(facts: readonly ConsentDecisionFact[]): ConsentStateResult {
  const latest = new Map<string, ConsentDecisionFact>();
  for (const f of facts) {
    if (!f.hasConsentAuthority || f.relationshipStatus === "ended") continue;
    const cur = latest.get(f.relationshipId);
    if (!cur || later(f, cur)) latest.set(f.relationshipId, f);
  }
  const counted = [...latest.values()].filter(
    (f) => f.decision !== "granted" || (f.relationshipStatus === "active" && f.relationshipVerified),
  );
  const has = (d: ConsentDecisionFact["decision"]) => counted.some((f) => f.decision === d);
  if (has("withdrawn")) return { state: "withdrawn" };
  if (has("granted") && has("refused")) return { state: "conflict" };
  if (has("granted")) {
    const newest = counted.filter((f) => f.decision === "granted").reduce((a, b) => (later(b, a) ? b : a));
    return { state: "granted", formVersionId: newest.formVersionId };
  }
  if (has("refused")) return { state: "refused" };
  return { state: "none" };
}
