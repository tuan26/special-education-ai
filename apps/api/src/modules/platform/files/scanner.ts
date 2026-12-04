import { connect } from "node:net";
import type { Readable } from "node:stream";

/**
 * Malware scanning (FR-051, FR-051a, research R2-09). Scanners never throw: any failure, refusal or timeout is
 * `error`, which the scan job turns into `scan_status = failed` ("chưa xác nhận an toàn") — never `clean`.
 */
export type ScanVerdict = "clean" | "infected" | "error";
export interface MalwareScanner {
  scan(input: Readable, opts: { timeoutMs: number }): Promise<ScanVerdict>;
  /** Set only by the fake scanner: refused outside tests/development (registerFileJobs). */
  readonly isFake?: boolean;
}

/**
 * ClamAV `clamd` over TCP with the INSTREAM protocol (no client library, plan "Ghi chú triển khai"):
 * `zINSTREAM\0`, then chunks `<uint32 BE length><bytes>`, terminated by a zero-length chunk.
 * Replies: `stream: OK`, `stream: <name> FOUND`, or `... ERROR` (e.g. size limit exceeded).
 */
export class ClamdScanner implements MalwareScanner {
  constructor(private readonly opts: { host: string; port: number; chunkSize?: number }) {}

  scan(input: Readable, { timeoutMs }: { timeoutMs: number }): Promise<ScanVerdict> {
    const chunkSize = this.opts.chunkSize ?? 64 * 1024;
    return new Promise<ScanVerdict>((resolve) => {
      let settled = false;
      const sock = connect({ host: this.opts.host, port: this.opts.port });
      const finish = (v: ScanVerdict) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        sock.destroy();
        input.destroy();
        resolve(v);
      };
      const timer = setTimeout(() => finish("error"), timeoutMs);
      let reply = "";
      sock.on("error", () => finish("error"));
      sock.on("data", (d) => {
        reply += d.toString("latin1");
        if (reply.includes("\0")) finish(parseReply(reply));
      });
      sock.on("end", () => finish(parseReply(reply)));
      sock.on("connect", () => {
        void (async () => {
          try {
            sock.write("zINSTREAM\0");
            for await (const raw of input) {
              const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw as Uint8Array);
              for (let off = 0; off < buf.length; off += chunkSize) {
                const part = buf.subarray(off, off + chunkSize);
                const len = Buffer.alloc(4);
                len.writeUInt32BE(part.length);
                if (settled) return;
                if (!sock.write(Buffer.concat([len, part])))
                  await new Promise<void>((r) => sock.once("drain", () => r()));
              }
            }
            sock.write(Buffer.alloc(4));
          } catch {
            finish("error");
          }
        })();
      });
    });
  }
}

export function parseReply(reply: string): ScanVerdict {
  const line = reply.replace(/\0.*$/s, "").trim();
  if (/FOUND$/.test(line)) return "infected";
  if (/^stream: OK$/.test(line)) return "clean";
  return "error";
}

/**
 * Test scanner: flags the EICAR test signature. `delegate` lets a test substitute behaviour (slow, failing).
 * Forbidden in production (FR-051a).
 */
export function fakeScanner(): MalwareScanner & { delegate: MalwareScanner | null } {
  const marker = "EICAR-STANDARD-ANTIVIRUS-TEST-FILE";
  const self = {
    isFake: true,
    delegate: null as MalwareScanner | null,
    async scan(input: Readable, opts: { timeoutMs: number }): Promise<ScanVerdict> {
      if (self.delegate) return self.delegate.scan(input, opts);
      try {
        const parts: Buffer[] = [];
        for await (const c of input) parts.push(Buffer.isBuffer(c) ? c : Buffer.from(c as Uint8Array));
        return Buffer.concat(parts).includes(Buffer.from(marker)) ? "infected" : "clean";
      } catch {
        return "error";
      }
    },
  };
  return self;
}

/** Concurrency limit (CLAMD_MAX_CONCURRENCY, default 1): extra scans wait in FIFO order. */
export function limitScanner(scanner: MalwareScanner, max: number): MalwareScanner {
  if (!Number.isInteger(max) || max < 1) throw new Error("scan concurrency must be ≥ 1");
  let active = 0;
  const waiting: (() => void)[] = [];
  const acquire = () =>
    active < max
      ? (active++, Promise.resolve())
      : new Promise<void>((r) => waiting.push(() => (active++, r())));
  const release = () => {
    active--;
    waiting.shift()?.();
  };
  return {
    isFake: scanner.isFake,
    async scan(input, opts) {
      await acquire();
      try {
        return await withTimeout(scanner.scan(input, opts), opts.timeoutMs);
      } catch {
        return "error";
      } finally {
        release();
      }
    },
  };
}

/** A scan that does not answer in time is an error, never a verdict (FR-051a). */
export function withTimeout(p: Promise<ScanVerdict>, ms: number): Promise<ScanVerdict> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve("error"), ms);
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      () => (clearTimeout(t), resolve("error")),
    );
  });
}
