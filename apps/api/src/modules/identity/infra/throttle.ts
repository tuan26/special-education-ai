import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { type Kysely, sql } from "kysely";
import type { DB } from "../../../db/types.ts";
import {
  isLocked,
  LIMITS,
  onDistinctTarget,
  onPairFailure,
  onWindowedAttempt,
  type ThrottleRecord,
} from "../domain/throttle.ts";

/**
 * DB-backed login throttling (T035, FR-018, R-16). State lives in auth_throttles, reached only through
 * SECURITY DEFINER functions; keys and targets are SHA-256 hashes, never raw identifiers or IPs.
 */
export type ThrottleKind = "account" | "source" | "pair" | "spray" | "code";
type Kind = ThrottleKind;

const h = (s: string) => createHash("sha256").update(s).digest();

/** IPv4 → /24, IPv6 → /64 (R-16), so one host cannot dodge limits by rotating within its block. */
export function sourceBlock(ip: string): string {
  if (isIP(ip) === 4) return ip.split(".").slice(0, 3).join(".") + ".0/24";
  if (isIP(ip) === 6) {
    const mapped = ip.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    if (mapped) return sourceBlock(mapped[1]!);
    const [head = ""] = ip.split("::");
    return head.split(":").slice(0, 4).join(":") + "::/64";
  }
  return "unknown";
}

export interface LoginKeys {
  account: Buffer;
  source: Buffer;
  pair: Buffer;
  spray: Buffer;
  accountId: string;
  sourceId: string;
}

export function loginKeys(identifier: string, ip: string): LoginKeys {
  const accountId = h(`id:${identifier.trim().toLowerCase()}`).toString("hex");
  const sourceId = h(`ip:${sourceBlock(ip)}`).toString("hex");
  return {
    account: h(`account:${accountId}`),
    source: h(`source:${sourceId}`),
    pair: h(`pair:${accountId}:${sourceId}`),
    spray: h(`spray:${sourceId}`),
    accountId,
    sourceId,
  };
}

interface Row {
  key_hash: Buffer;
  failure_count: number;
  target_hashes: Buffer[];
  window_started_at: Date;
  locked_until: Date | null;
  lock_level: number;
}

const toRecord = (r: Row): ThrottleRecord => ({
  failureCount: r.failure_count,
  targetHashes: r.target_hashes.map((b) => b.toString("hex")),
  windowStartedAt: r.window_started_at,
  lockedUntil: r.locked_until,
  lockLevel: r.lock_level,
});

/** Hash-keyed counter store shared by every secret entry point (FR-018). */
export class ThrottleStore {
  constructor(protected readonly db: Kysely<DB>) {}

  static key(...parts: string[]): Buffer {
    return h(parts.join(":"));
  }

  async load(keys: Buffer[]): Promise<Map<string, ThrottleRecord>> {
    const res = await sql<Row>`select * from throttle_get(${keys}::bytea[])`.execute(this.db);
    return new Map(res.rows.map((r) => [r.key_hash.toString("hex"), toRecord(r)]));
  }

  async get(key: Buffer): Promise<ThrottleRecord | undefined> {
    return (await this.load([key])).get(key.toString("hex"));
  }

  async put(key: Buffer, kind: Kind, rec: ThrottleRecord): Promise<void> {
    const targets = rec.targetHashes.map((t) => Buffer.from(t, "hex"));
    await sql`select throttle_put(${key}, ${kind}, ${rec.failureCount}, ${targets}::bytea[], ${rec.windowStartedAt}, ${rec.lockedUntil}, ${rec.lockLevel}::smallint)`.execute(
      this.db,
    );
  }

  async clear(key: Buffer): Promise<void> {
    await sql`select throttle_clear(${key})`.execute(this.db);
  }

  /**
   * Atomic read-modify-write of several counters (security review H1): a transaction-scoped advisory lock per
   * key serializes concurrent attempts, so N parallel requests cannot all read the same "not locked" state.
   * The lock is held only for this short transaction, never while a password or code is being checked.
   */
  async atomic<T>(
    keys: Buffer[],
    fn: (
      get: (key: Buffer) => ThrottleRecord | undefined,
      put: (key: Buffer, kind: Kind, rec: ThrottleRecord) => void,
    ) => T,
  ): Promise<T> {
    return this.db.transaction().execute(async (trx) => {
      const unique = [...new Map(keys.map((k) => [k.toString("hex"), k])).values()].sort(Buffer.compare);
      for (const k of unique)
        await sql`select pg_advisory_xact_lock(${k.readBigInt64BE(0).toString()}::bigint)`.execute(trx);
      const res = await sql<Row>`select * from throttle_get(${unique}::bytea[])`.execute(trx);
      const state = new Map(res.rows.map((r) => [r.key_hash.toString("hex"), toRecord(r)]));
      const writes: [Buffer, Kind, ThrottleRecord][] = [];
      const out = fn(
        (key) => state.get(key.toString("hex")),
        (key, kind, rec) => {
          writes.push([key, kind, rec]);
          state.set(key.toString("hex"), rec);
        },
      );
      for (const [key, kind, rec] of writes) {
        const targets = rec.targetHashes.map((t) => Buffer.from(t, "hex"));
        await sql`select throttle_put(${key}, ${kind}, ${rec.failureCount}, ${targets}::bytea[], ${rec.windowStartedAt}, ${rec.lockedUntil}, ${rec.lockLevel}::smallint)`.execute(
          trx,
        );
      }
      return out;
    });
  }

  /**
   * Counts one attempt BEFORE the secret is checked (H1). Returns `blocked` when the counter was already locked
   * (the attempt is refused and not counted), otherwise the record after counting this attempt as a failure.
   * Call `undo` after a successful check to remove the pre-counted failure.
   */
  async reserve(
    key: Buffer,
    kind: Kind,
    onFailure: (rec: ThrottleRecord | undefined) => ThrottleRecord,
    now: Date,
  ): Promise<{ blocked: true } | { blocked: false; after: ThrottleRecord }> {
    return this.atomic([key], (get, put) => {
      const rec = get(key);
      if (isLocked(rec, now)) return { blocked: true as const };
      const after = onFailure(rec);
      put(key, kind, after);
      return { blocked: false as const, after };
    });
  }

  /**
   * Removes one pre-counted failure after a successful check, for windowed counters that are not simply cleared
   * on success. A lock is lifted only if the count drops back to `max` or below, i.e. this attempt set it.
   */
  async undo(key: Buffer, kind: Kind, max: number): Promise<void> {
    await this.atomic([key], (get, put) => {
      const rec = get(key);
      if (!rec || rec.failureCount === 0) return;
      const failureCount = rec.failureCount - 1;
      put(key, kind, { ...rec, failureCount, lockedUntil: failureCount <= max ? null : rec.lockedUntil });
    });
  }
}

export class LoginThrottle extends ThrottleStore {
  /**
   * Called before checking the password. Counts the attempt against the source and reports locks.
   * `accountLocked` is reported separately so a known device may bypass it (R-16).
   */
  async before(k: LoginKeys, now: Date): Promise<{ blocked: boolean; accountLocked: boolean }> {
    // H1: one atomic step checks the locks, counts the source attempt and pre-charges the pair failure, so
    // parallel guesses from one source cannot exceed the pair limit. success() clears the pair counter again.
    return this.atomic([k.source, k.pair, k.spray, k.account], (get, put) => {
      const source = get(k.source);
      const blocked = isLocked(source, now) || isLocked(get(k.pair), now) || isLocked(get(k.spray), now);
      if (!isLocked(source, now)) {
        put(
          k.source,
          "source",
          onWindowedAttempt(
            source,
            now,
            LIMITS.sourceWindowMinutes,
            LIMITS.sourceMaxAttempts,
            LIMITS.sourceWindowMinutes,
          ),
        );
      }
      if (!blocked) put(k.pair, "pair", onPairFailure(get(k.pair), now));
      return { blocked, accountLocked: isLocked(get(k.account), now) };
    });
  }

  /** Records a failed attempt (the pair failure was pre-charged). Returns true when this failure locked the account. */
  async failure(k: LoginKeys, now: Date): Promise<{ accountLockedNow: boolean }> {
    return this.atomic([k.spray, k.account], (get, put) => {
      put(
        k.spray,
        "spray",
        onDistinctTarget(
          get(k.spray),
          now,
          k.accountId,
          LIMITS.sprayWindowMinutes,
          LIMITS.sprayMaxAccounts,
          LIMITS.sprayLockMinutes,
        ),
      );
      const before = get(k.account);
      const account = onDistinctTarget(
        before,
        now,
        k.sourceId,
        LIMITS.accountWindowMinutes,
        LIMITS.accountDistinctSources,
        LIMITS.accountLockMinutes,
        true,
      );
      put(k.account, "account", account);
      return { accountLockedNow: !isLocked(before, now) && isLocked(account, now) };
    });
  }

  /** Successful login clears the pair counter only; account and source counters keep running. */
  async success(k: LoginKeys): Promise<void> {
    await this.clear(k.pair);
  }
}
