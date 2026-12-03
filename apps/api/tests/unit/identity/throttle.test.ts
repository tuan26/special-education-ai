import { describe, expect, it } from "vitest";
import {
  isLocked,
  LIMITS,
  onDistinctTarget,
  onPairFailure,
  onWindowedAttempt,
  type ThrottleRecord,
} from "../../../src/modules/identity/domain/throttle.ts";

// FR-018 thresholds.
const t0 = new Date("2026-12-02T00:00:00Z");
const at = (min: number) => new Date(t0.getTime() + min * 60_000);

describe("throttle decisions", () => {
  it("pair: 5 failures then progressive 1 → 5 → 15 → 60 minute locks", () => {
    let rec: ThrottleRecord | undefined;
    for (let i = 0; i < 4; i++) {
      rec = onPairFailure(rec, t0);
      expect(isLocked(rec, t0)).toBe(false);
    }
    rec = onPairFailure(rec, t0);
    expect(rec.lockedUntil).toEqual(at(1));
    for (const expected of [5, 15, 60, 60]) {
      for (let i = 0; i < 5; i++) rec = onPairFailure(rec, t0);
      expect(rec!.lockedUntil).toEqual(at(expected));
    }
  });
  it("source: more than 30 attempts in 10 minutes locks the source; a new window resets", () => {
    let rec: ThrottleRecord | undefined;
    for (let i = 0; i < 30; i++)
      rec = onWindowedAttempt(rec, t0, LIMITS.sourceWindowMinutes, LIMITS.sourceMaxAttempts, 10);
    expect(isLocked(rec, t0)).toBe(false);
    rec = onWindowedAttempt(rec, t0, LIMITS.sourceWindowMinutes, LIMITS.sourceMaxAttempts, 10);
    expect(isLocked(rec, t0)).toBe(true);
    expect(onWindowedAttempt(rec, at(11), 10, 30, 10).failureCount).toBe(1);
  });
  it("spraying: one source failing on more than 10 distinct accounts in 10 minutes is blocked 60 minutes", () => {
    let rec: ThrottleRecord | undefined;
    for (let i = 0; i < 10; i++)
      rec = onDistinctTarget(rec, t0, `acct${i}`, 10, LIMITS.sprayMaxAccounts, LIMITS.sprayLockMinutes);
    expect(isLocked(rec, t0)).toBe(false);
    rec = onDistinctTarget(rec, t0, "acct10", 10, LIMITS.sprayMaxAccounts, LIMITS.sprayLockMinutes);
    expect(rec.lockedUntil).toEqual(at(60));
  });
  it("account-wide lock only when 3 distinct sources fail within an hour", () => {
    let rec: ThrottleRecord | undefined;
    rec = onDistinctTarget(rec, t0, "s1", 60, LIMITS.accountDistinctSources, LIMITS.accountLockMinutes, true);
    rec = onDistinctTarget(rec, t0, "s1", 60, LIMITS.accountDistinctSources, LIMITS.accountLockMinutes, true);
    rec = onDistinctTarget(rec, t0, "s2", 60, LIMITS.accountDistinctSources, LIMITS.accountLockMinutes, true);
    expect(isLocked(rec, t0)).toBe(false);
    rec = onDistinctTarget(rec, t0, "s3", 60, LIMITS.accountDistinctSources, LIMITS.accountLockMinutes, true);
    expect(isLocked(rec, t0)).toBe(true);
  });
});
