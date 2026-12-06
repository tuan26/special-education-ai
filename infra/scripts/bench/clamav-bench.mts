/**
 * ClamAV benchmark driver (002 T176, research R2-09 / FQ-5). Synthetic data only.
 *
 * Scans go through the real production adapter: `ClamdScanner` (INSTREAM over TCP) wrapped by `limitScanner`
 * (CLAMD_MAX_CONCURRENCY, FIFO), exactly as `registerFileJobs` builds it for the `files.scan` job. While it scans,
 * it samples the clamd container's cgroup (v1) memory/CPU and probes the running API's latency.
 *
 * Run from apps/api (so tsx and the API's dependencies resolve):
 *   npx tsx ../../infra/scripts/bench/clamav-bench.mts
 * Env: BENCH_CONTAINER (clamd container name), CLAMD_HOST, CLAMD_PORT, BENCH_CONCURRENCY (1|2),
 *   BENCH_PHASES (comma list: idle,sizes,burst,eicar,timeout,down,reload), BENCH_REPS, BENCH_OUT (json),
 *   BENCH_WORKDIR (where generated files go; never committed), BENCH_API_URL, BENCH_API_LOGIN, BENCH_API_PASSWORD,
 *   BENCH_API_ORIGIN.
 * EICAR is assembled in memory at run time and never written to the repository.
 */
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { connect } from "node:net";
import { join } from "node:path";
import { Readable } from "node:stream";
import {
  ClamdScanner,
  limitScanner,
  type ScanVerdict,
} from "../../../apps/api/src/modules/platform/index.ts";

const req = createRequire(new URL("../../../apps/api/package.json", import.meta.url));
const sharp = req("sharp") as typeof import("sharp");
const PDFDocument = req("pdfkit") as typeof import("pdfkit");
const ExcelJS = req("exceljs") as typeof import("exceljs");

const env = (k: string, d?: string) => process.env[k] ?? d ?? "";
const CONTAINER = env("BENCH_CONTAINER", "bench-clamav");
const HOST = env("CLAMD_HOST", "127.0.0.1");
const PORT = Number(env("CLAMD_PORT", "3310"));
const CONC = Number(env("BENCH_CONCURRENCY", "1"));
const REPS = Number(env("BENCH_REPS", "5"));
const PHASES = new Set(env("BENCH_PHASES", "idle,sizes,burst,eicar").split(","));
const WORKDIR = env("BENCH_WORKDIR", "/tmp/clamav-bench");
const OUT = env("BENCH_OUT", join(WORKDIR, `result-c${CONC}.json`));
const API = env("BENCH_API_URL");
const TIMEOUT_MS = 60_000; // CLAMD_TIMEOUT_MS default

const EICAR = ["X5O!P%@AP[4\\PZX54(P^)7CC)7}$", "EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"].join("");

// ---------- helpers ----------
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const now = () => performance.now();
function pct(xs: number[], p: number): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))]!;
}
const r1 = (x: number) => Math.round(x * 10) / 10;
const mb = (b: number) => r1(b / 1024 / 1024);
const docker = (...args: string[]) => execFileSync("docker", args, { encoding: "utf8" }).trim();

function clamdCommand(cmd: string, timeoutMs = 5000): Promise<string> {
  return new Promise((resolve) => {
    let out = "";
    const s = connect({ host: HOST, port: PORT });
    const t = setTimeout(() => (s.destroy(), resolve("TIMEOUT")), timeoutMs);
    s.on("connect", () => s.write(`z${cmd}\0`));
    s.on("data", (d) => (out += d.toString("latin1")));
    s.on("end", () => (clearTimeout(t), resolve(out.replace(/\0/g, "").trim())));
    s.on("error", (e) => (clearTimeout(t), resolve(`ERR ${(e as NodeJS.ErrnoException).code}`)));
  });
}
async function waitPing(maxMs: number): Promise<number> {
  const t0 = now();
  while (now() - t0 < maxMs) {
    if ((await clamdCommand("PING", 2000)) === "PONG") return now() - t0;
    await sleep(250);
  }
  return NaN;
}

// ---------- cgroup v1 sampler (clamd container) ----------
interface Sample {
  t: number;
  phase: string;
  rss: number;
  usage: number;
  cpuNs: number;
  hostAvail: number;
  hostSwapUsed: number;
  queue: number;
}
const samples: Sample[] = [];
let phase = "init";
let queueLen = 0;
function cgPaths() {
  const id = docker("inspect", "-f", "{{.Id}}", CONTAINER);
  return { mem: `/sys/fs/cgroup/memory/docker/${id}`, cpu: `/sys/fs/cgroup/cpuacct/docker/${id}` };
}
let cg = cgPaths();
const readNum = (p: string) => {
  try {
    return Number(readFileSync(p, "utf8").trim());
  } catch {
    return NaN;
  }
};
function memStat(): Record<string, number> {
  try {
    return Object.fromEntries(
      readFileSync(`${cg.mem}/memory.stat`, "utf8")
        .trim()
        .split("\n")
        .map((l) => l.split(" "))
        .map(([k, v]) => [k!, Number(v)]),
    );
  } catch {
    return {};
  }
}
function hostMem() {
  const m = Object.fromEntries(
    readFileSync("/proc/meminfo", "utf8")
      .trim()
      .split("\n")
      .map((l) => l.split(/:\s+/))
      .map(([k, v]) => [k!, Number.parseInt(v!, 10) * 1024]),
  );
  return { avail: m.MemAvailable!, swapUsed: m.SwapTotal! - m.SwapFree! };
}
const sampler = setInterval(() => {
  const st = memStat();
  const h = hostMem();
  samples.push({
    t: now(),
    phase,
    rss: st.total_rss ?? NaN,
    usage: readNum(`${cg.mem}/memory.usage_in_bytes`),
    cpuNs: readNum(`${cg.cpu}/cpuacct.usage`),
    hostAvail: h.avail,
    hostSwapUsed: h.swapUsed,
    queue: queueLen,
  });
}, 250);

function phaseStats(name: string) {
  const s = samples.filter((x) => x.phase === name && Number.isFinite(x.rss));
  if (s.length < 2) return null;
  const cpu: number[] = [];
  for (let i = 1; i < s.length; i++) {
    const dt = (s[i]!.t - s[i - 1]!.t) * 1e6; // ns
    if (dt > 0 && Number.isFinite(s[i]!.cpuNs - s[i - 1]!.cpuNs))
      cpu.push(((s[i]!.cpuNs - s[i - 1]!.cpuNs) / dt) * 100);
  }
  return {
    samples: s.length,
    rssMbMin: mb(Math.min(...s.map((x) => x.rss))),
    rssMbMax: mb(Math.max(...s.map((x) => x.rss))),
    usageMbMax: mb(Math.max(...s.map((x) => x.usage))),
    cpuPctAvg: r1(cpu.reduce((a, b) => a + b, 0) / Math.max(1, cpu.length)),
    cpuPctP95: r1(pct(cpu, 95)),
    cpuPctMax: r1(Math.max(...cpu)),
    hostAvailMbMin: mb(Math.min(...s.map((x) => x.hostAvail))),
    hostSwapUsedMbMax: mb(Math.max(...s.map((x) => x.hostSwapUsed))),
    queueMax: Math.max(...s.map((x) => x.queue)),
  };
}

// ---------- API latency probe ----------
class ApiProbe {
  private cookies = new Map<string, string>();
  lat: { phase: string; path: string; ms: number; status: number }[] = [];
  private running = false;
  private cookieHeader() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }
  private keep(res: Response) {
    for (const c of res.headers.getSetCookie()) {
      const [kv] = c.split(";");
      const i = kv!.indexOf("=");
      this.cookies.set(kv!.slice(0, i), kv!.slice(i + 1));
    }
  }
  async login() {
    if (!API) return;
    const origin = env("BENCH_API_ORIGIN", "http://localhost:3000");
    this.cookies.clear();
    this.keep(await fetch(`${API}/api/v1/auth/csrf`));
    const res = await fetch(`${API}/api/v1/auth/login`, {
      method: "POST",
      headers: {
        origin,
        cookie: this.cookieHeader(),
        "x-csrf-token": this.cookies.get("__Host-csrf") ?? "",
        "content-type": "application/json",
      },
      body: JSON.stringify({ identifier: env("BENCH_API_LOGIN"), password: env("BENCH_API_PASSWORD") }),
    });
    this.keep(res);
    if (res.status !== 200) throw new Error(`API login failed: ${res.status}`);
  }
  /** ~5 req/s (under the 600/min rate limit), rotating authenticated + readiness endpoints. */
  start() {
    if (!API || this.running) return;
    this.running = true;
    const paths = ["/api/v1/session", "/api/v1/branches", "/api/v1/health/ready", "/api/v1/me/notifications"];
    void (async () => {
      let i = 0;
      while (this.running) {
        const path = paths[i++ % paths.length]!;
        const t0 = now();
        try {
          const res = await fetch(`${API}${path}`, { headers: { cookie: this.cookieHeader() } });
          await res.arrayBuffer();
          this.lat.push({ phase, path, ms: now() - t0, status: res.status });
        } catch {
          this.lat.push({ phase, path, ms: now() - t0, status: 0 });
        }
        await sleep(200);
      }
    })();
  }
  stop() {
    this.running = false;
  }
  stats(name: string) {
    const xs = this.lat.filter((l) => l.phase === name);
    if (!xs.length) return null;
    const ms = xs.map((x) => x.ms);
    return {
      n: xs.length,
      non200: xs.filter((x) => x.status !== 200).length,
      p50: r1(pct(ms, 50)),
      p95: r1(pct(ms, 95)),
      max: r1(Math.max(...ms)),
    };
  }
}

// ---------- synthetic files ----------
interface Sample_File {
  name: string;
  kind: string;
  buf: Buffer;
}
async function makePdf(pages: number, withImage: boolean): Promise<Buffer> {
  const doc = new PDFDocument({ compress: true });
  const parts: Buffer[] = [];
  doc.on("data", (c: Buffer) => parts.push(c));
  const done = new Promise<void>((r) => doc.on("end", () => r()));
  const noise = withImage
    ? await sharp(randomBytes(800 * 800 * 3), { raw: { width: 800, height: 800, channels: 3 } })
        .jpeg({ quality: 90 })
        .toBuffer()
    : null;
  for (let p = 0; p < pages; p++) {
    if (p) doc.addPage();
    doc
      .fontSize(10)
      .text(`TAI LIEU GIA LAP (synthetic) trang ${p + 1}. ` + "Noi dung danh gia gia lap. ".repeat(60));
    if (noise) doc.image(noise, 50, 300, { width: 400 });
  }
  doc.end();
  await done;
  return Buffer.concat(parts);
}
async function makeXlsx(rows: number): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("GiaLap");
  ws.addRow(["ma", "ho_ten_gia_lap", "ngay_sinh", "ghi_chu"]);
  for (let i = 0; i < rows; i++)
    ws.addRow([
      `GL${i}`,
      `Tre Gia Lap ${i}`,
      `2019-0${(i % 9) + 1}-1${i % 9}`,
      randomBytes(24).toString("hex"),
    ]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
const noiseImg = (w: number, h: number) =>
  sharp(randomBytes(w * h * 3), { raw: { width: w, height: h, channels: 3 } });

async function generateFiles(): Promise<Sample_File[]> {
  mkdirSync(WORKDIR, { recursive: true });
  const files: Sample_File[] = [
    { name: "rand-0.1MB.bin", kind: "random", buf: randomBytes(100 * 1024) },
    { name: "rand-1MB.bin", kind: "random", buf: randomBytes(1024 * 1024) },
    { name: "rand-5MB.bin", kind: "random", buf: randomBytes(5 * 1024 * 1024) },
    { name: "rand-10MB.bin", kind: "random", buf: randomBytes(10 * 1024 * 1024) },
    { name: "rand-20MB.bin", kind: "random", buf: randomBytes(20 * 1024 * 1024) },
    { name: "text.pdf", kind: "pdf", buf: await makePdf(20, false) },
    { name: "images-small.pdf", kind: "pdf", buf: await makePdf(3, true) },
    { name: "images-large.pdf", kind: "pdf", buf: await makePdf(40, true) },
    { name: "photo.jpg", kind: "jpeg", buf: await noiseImg(1600, 1200).jpeg({ quality: 85 }).toBuffer() },
    {
      name: "photo-large.jpg",
      kind: "jpeg",
      buf: await noiseImg(4000, 3000).jpeg({ quality: 92 }).toBuffer(),
    },
    { name: "photo.png", kind: "png", buf: await noiseImg(1200, 1000).png().toBuffer() },
    { name: "photo-large.png", kind: "png", buf: await noiseImg(2600, 2400).png().toBuffer() },
    { name: "import-500.xlsx", kind: "xlsx", buf: await makeXlsx(500) },
    { name: "import-5000.xlsx", kind: "xlsx", buf: await makeXlsx(5000) },
  ];
  for (const f of files) writeFileSync(join(WORKDIR, f.name), f.buf); // used by the clamscan batch mode
  return files;
}

// ---------- main ----------
const scanner = limitScanner(new ClamdScanner({ host: HOST, port: PORT }), CONC);
// clamd caches verdicts of clean content by hash, so a repeated identical buffer is a cache hit (~ms). Every real
// upload is new content: append 32 random bytes so each scan is a cold, full scan.
const scanOnce = async (buf: Buffer, timeoutMs = TIMEOUT_MS): Promise<{ v: ScanVerdict; ms: number }> => {
  const data = Buffer.concat([buf, randomBytes(32)]);
  const t0 = now();
  const v = await scanner.scan(Readable.from([data]), { timeoutMs });
  return { v, ms: now() - t0 };
};

const result: Record<string, unknown> = {
  container: CONTAINER,
  concurrency: CONC,
  memLimitBytes: readNum(`${cg.mem}/memory.limit_in_bytes`),
  clamdVersion: await clamdCommand("VERSION"),
  startedAt: new Date().toISOString(),
};
const api = new ApiProbe();
await api.login();
const files = await generateFiles();
result.files = files.map((f) => ({
  name: f.name,
  kind: f.kind,
  mb: Math.round((f.buf.length / 1048576) * 100) / 100,
}));

async function runPhase(name: string, fn: () => Promise<unknown>) {
  phase = name;
  const out = await fn();
  await sleep(500);
  phase = "between";
  return out;
}

if (PHASES.has("idle")) {
  api.start();
  await runPhase("idle", () => sleep(15_000));
  result.idle = { clamd: phaseStats("idle"), api: api.stats("idle") };
}

if (PHASES.has("sizes")) {
  const per: Record<string, unknown>[] = [];
  await runPhase("sizes", async () => {
    for (const f of files) {
      const ms: number[] = [];
      const verdicts = new Set<string>();
      for (let i = 0; i < REPS; i++) {
        const r = await scanOnce(f.buf);
        ms.push(r.ms);
        verdicts.add(r.v);
      }
      per.push({
        file: f.name,
        kind: f.kind,
        mb: Math.round((f.buf.length / 1048576) * 100) / 100,
        verdicts: [...verdicts],
        p50: r1(pct(ms, 50)),
        p95: r1(pct(ms, 95)),
        max: r1(Math.max(...ms)),
      });
    }
  });
  result.sizes = { perFile: per, clamd: phaseStats("sizes"), api: api.stats("sizes") };
}

if (PHASES.has("burst")) {
  // "10 tệp/lần": one upload batch of 10 mixed files (≈ 61 MB) submitted at once, 3 rounds.
  const pick = [
    "text.pdf",
    "images-small.pdf",
    "images-large.pdf",
    "photo.jpg",
    "photo-large.jpg",
    "photo.png",
    "photo-large.png",
    "import-5000.xlsx",
    "rand-10MB.bin",
    "rand-20MB.bin",
  ].map((n) => files.find((f) => f.name === n)!);
  const rounds: Record<string, unknown>[] = [];
  const perFileTotal: number[] = [];
  await runPhase("burst", async () => {
    for (let r = 0; r < 3; r++) {
      const t0 = now();
      queueLen = pick.length;
      const res = await Promise.all(
        pick.map(async (f) => {
          const x = await scanOnce(f.buf);
          queueLen -= 1;
          return x;
        }),
      );
      res.forEach((x) => perFileTotal.push(x.ms));
      rounds.push({
        makespanMs: r1(now() - t0),
        verdicts: [...new Set(res.map((x) => x.v))],
        totalMb: mb(pick.reduce((a, f) => a + f.buf.length, 0)),
      });
      await sleep(2000);
    }
  });
  result.burst = {
    rounds,
    waitPlusScanMs: {
      p50: r1(pct(perFileTotal, 50)),
      p95: r1(pct(perFileTotal, 95)),
      max: r1(Math.max(...perFileTotal)),
    },
    clamd: phaseStats("burst"),
    api: api.stats("burst"),
  };
}

if (PHASES.has("eicar")) {
  // EICAR as a whole upload (the standard test file: the string at offset 0), sent without the random suffix.
  const t0 = now();
  const v = await scanner.scan(Readable.from([Buffer.from(EICAR)]), { timeoutMs: TIMEOUT_MS });
  result.eicar = { verdict: v, ms: r1(now() - t0) };
}

if (PHASES.has("timeout")) {
  // clamd frozen (docker pause): the scanner must give up at the timeout with `error` (→ scan_status failed).
  const f = files.find((x) => x.name === "photo.jpg")!;
  docker("pause", CONTAINER);
  const r = await scanOnce(f.buf, 5000);
  docker("unpause", CONTAINER);
  result.timeout = { verdict: r.v, ms: r1(r.ms), timeoutMs: 5000, afterUnpause: (await scanOnce(f.buf)).v };
}

if (PHASES.has("down")) {
  const f = files.find((x) => x.name === "photo.jpg")!;
  docker("stop", "-t", "5", CONTAINER);
  const r = await scanOnce(f.buf, 5000);
  const tStart = now();
  docker("start", CONTAINER);
  cg = cgPaths();
  phase = "restart";
  const pingMs = await waitPing(300_000);
  await sleep(5000);
  phase = "between";
  result.down = {
    verdictWhileDown: r.v,
    ms: r1(r.ms),
    restartToPongMs: r1(pingMs),
    restartTotalMs: r1(now() - tStart),
    restart: phaseStats("restart"),
    afterRestart: (await scanOnce(f.buf)).v,
  };
}

if (PHASES.has("reload")) {
  // Signature reload (what freshclam triggers after an update). clamd 1.4 default ConcurrentDatabaseReload=yes:
  // the new engine is loaded next to the old one → temporary memory peak.
  phase = "reload";
  const t0 = now();
  const ans = await clamdCommand("RELOAD");
  const f = files.find((x) => x.name === "photo.jpg")!;
  const during: string[] = [];
  let lastRss = 0;
  let stableFor = 0;
  while (now() - t0 < 120_000) {
    await sleep(1000);
    during.push((await scanOnce(f.buf, 10_000)).v);
    const rss = samples.at(-1)!.rss;
    stableFor = Math.abs(rss - lastRss) < 5 * 1048576 ? stableFor + 1 : 0;
    lastRss = rss;
    if (now() - t0 > 20_000 && stableFor >= 5) break;
  }
  phase = "between";
  result.reload = {
    answer: ans,
    observedMs: r1(now() - t0),
    clamd: phaseStats("reload"),
    scansDuringReload: during.reduce<Record<string, number>>((a, v) => ((a[v] = (a[v] ?? 0) + 1), a), {}),
  };
}

api.stop();
clearInterval(sampler);
result.cgroup = {
  maxUsageMb: mb(readNum(`${cg.mem}/memory.max_usage_in_bytes`)),
  failcnt: readNum(`${cg.mem}/memory.failcnt`),
  oomControl: (() => {
    try {
      return readFileSync(`${cg.mem}/memory.oom_control`, "utf8").trim().replace(/\n/g, "; ");
    } catch {
      return "n/a";
    }
  })(),
  oomKilled: docker("inspect", "-f", "{{.State.OOMKilled}}", CONTAINER),
  restartCount: docker("inspect", "-f", "{{.RestartCount}}", CONTAINER),
};
result.finishedAt = new Date().toISOString();
writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(0);
