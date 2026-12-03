/**
 * Brute-force protection decisions (T035, FR-018, R-16). Pure logic; persistence is in infra/throttle-store.
 * Keys are hashes of identifiers, never raw values.
 */
export interface ThrottleRecord {
  failureCount: number;
  targetHashes: string[];
  windowStartedAt: Date;
  lockedUntil: Date | null;
  lockLevel: number;
}

export const LIMITS = {
  pairFreeFailures: 5,
  pairLockMinutes: [1, 5, 15, 60] as const,
  sourceWindowMinutes: 10,
  sourceMaxAttempts: 30,
  sprayWindowMinutes: 10,
  sprayMaxAccounts: 10,
  sprayLockMinutes: 60,
  accountDistinctSources: 3,
  accountWindowMinutes: 60,
  accountLockMinutes: 15,
} as const;

const minutes = (n: number) => n * 60_000;

export function isLocked(rec: ThrottleRecord | undefined, now: Date): boolean {
  return !!rec?.lockedUntil && rec.lockedUntil.getTime() > now.getTime();
}

/** Pair (account+source): progressive lock after the free failures. */
export function onPairFailure(rec: ThrottleRecord | undefined, now: Date): ThrottleRecord {
  const count = (rec?.failureCount ?? 0) + 1;
  const level = rec?.lockLevel ?? 0;
  if (count < LIMITS.pairFreeFailures)
    return {
      failureCount: count,
      targetHashes: [],
      windowStartedAt: rec?.windowStartedAt ?? now,
      lockedUntil: null,
      lockLevel: level,
    };
  const lockMinutes = LIMITS.pairLockMinutes[Math.min(level, LIMITS.pairLockMinutes.length - 1)]!;
  return {
    failureCount: 0,
    targetHashes: [],
    windowStartedAt: now,
    lockedUntil: new Date(now.getTime() + minutes(lockMinutes)),
    lockLevel: level + 1,
  };
}

/** Sliding counter within a window; locks when the window maximum is exceeded. */
export function onWindowedAttempt(
  rec: ThrottleRecord | undefined,
  now: Date,
  windowMin: number,
  max: number,
  lockMin: number,
): ThrottleRecord {
  const fresh = !rec || now.getTime() - rec.windowStartedAt.getTime() > minutes(windowMin);
  const count = (fresh ? 0 : rec!.failureCount) + 1;
  const windowStartedAt = fresh ? now : rec!.windowStartedAt;
  return {
    failureCount: count,
    targetHashes: fresh ? [] : rec!.targetHashes,
    windowStartedAt,
    lockedUntil: count > max ? new Date(now.getTime() + minutes(lockMin)) : (rec?.lockedUntil ?? null),
    lockLevel: 0,
  };
}

/** Distinct-target counter: spraying (one source → many accounts) or distributed attack (many sources → one account). */
export function onDistinctTarget(
  rec: ThrottleRecord | undefined,
  now: Date,
  target: string,
  windowMin: number,
  maxDistinct: number,
  lockMin: number,
  inclusive = false,
): ThrottleRecord {
  const fresh = !rec || now.getTime() - rec.windowStartedAt.getTime() > minutes(windowMin);
  const targets = new Set(fresh ? [] : rec!.targetHashes);
  targets.add(target);
  const exceeded = inclusive ? targets.size >= maxDistinct : targets.size > maxDistinct;
  return {
    failureCount: (fresh ? 0 : rec!.failureCount) + 1,
    targetHashes: [...targets],
    windowStartedAt: fresh ? now : rec!.windowStartedAt,
    lockedUntil: exceeded ? new Date(now.getTime() + minutes(lockMin)) : (rec?.lockedUntil ?? null),
    lockLevel: 0,
  };
}
