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
}

export class LoginThrottle extends ThrottleStore {
  /**
   * Called before checking the password. Counts the attempt against the source and reports locks.
   * `accountLocked` is reported separately so a known device may bypass it (R-16).
   */
  async before(k: LoginKeys, now: Date): Promise<{ blocked: boolean; accountLocked: boolean }> {
    const state = await this.load([k.source, k.pair, k.spray, k.account]);
    const get = (b: Buffer) => state.get(b.toString("hex"));
    const source = get(k.source);
    const blocked = isLocked(source, now) || isLocked(get(k.pair), now) || isLocked(get(k.spray), now);
    if (!isLocked(source, now)) {
      await this.put(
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
    return { blocked, accountLocked: isLocked(get(k.account), now) };
  }

  /** Records a failed attempt. Returns true when this failure newly locked the whole account. */
  async failure(k: LoginKeys, now: Date): Promise<{ accountLockedNow: boolean }> {
    const state = await this.load([k.pair, k.spray, k.account]);
    const get = (b: Buffer) => state.get(b.toString("hex"));
    await this.put(k.pair, "pair", onPairFailure(get(k.pair), now));
    await this.put(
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
    await this.put(k.account, "account", account);
    return { accountLockedNow: !isLocked(before, now) && isLocked(account, now) };
  }

  /** Successful login clears the pair counter only; account and source counters keep running. */
  async success(k: LoginKeys): Promise<void> {
    await this.clear(k.pair);
  }
}
