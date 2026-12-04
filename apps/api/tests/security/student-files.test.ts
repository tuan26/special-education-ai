import { createServer, type Server, type Socket } from "node:net";
import { Readable } from "node:stream";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TenantContext } from "../../src/modules/authz/index.ts";
import {
  ClamdScanner,
  fakeScanner,
  fileDownloadLink,
  limitScanner,
  memoryFileStorage,
  memoryJobQueue,
  readFileContent,
  registerFileJobs,
  registerFilePurpose,
  runJob,
  storeUpload,
  storeUploads,
  type MalwareScanner,
} from "../../src/modules/platform/index.ts";
import { fixedClock } from "../../src/shared/clock.ts";
import { AppError } from "../../src/shared/errors.ts";
import { dbAs } from "../support/db.ts";
import { createOrg, type OrgFixture } from "../support/fixtures.ts";
import { sharedDbs, TEST_JOB_RING } from "../support/http.ts";

// T017 — TC-12, TC-32, FR-051, FR-051a, FR-055, SC-016. Every file is synthetic and generated in the test.
// EICAR is assembled at run time so the repository never holds the test signature in one piece.
const EICAR = ["X5O!P%@AP[4\\PZX54(P^)7CC)7}$", "EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"].join("");

const admin = dbAs("admin");
const appDb = dbAs("app_user");
const { jobDb } = sharedDbs();
const storage = memoryFileStorage();
const queue = memoryJobQueue();
const clock = fixedClock(new Date("2026-12-04T02:00:00Z"));
let org: OrgFixture;

/** Scanner under test: the fake scanner, with switchable failure modes. */
let mode: "normal" | "error" | "hang" = "normal";
const inner = fakeScanner();
const switchable: MalwareScanner = {
  scan: (input, opts) =>
    mode === "normal"
      ? inner.scan(input, opts)
      : mode === "error"
        ? Promise.resolve("error" as const)
        : new Promise(() => undefined),
};
let photoConsentWithdrawn = false;
const deps = () => ({
  db: appDb,
  clock,
  jobs: { queue, ring: TEST_JOB_RING },
  files: { storage, signingKey: "test-file-signing-key-0123456789abcdef" },
});
const ctxOf = (userId: string): TenantContext => ({
  userId,
  organizationId: org.orgId,
  activeRole: "owner",
  scopes: [{ kind: "org" }],
  requestId: "t-files",
  mfaVerified: true,
  lastAuthAt: clock.now(),
});
const drain = () => queue.drain({ db: jobDb, ring: TEST_JOB_RING });
const row = (id: string) =>
  admin.selectFrom("file_objects").selectAll().where("id", "=", id).executeTakeFirstOrThrow();
const pdf = (body = "noi dung gia lap") => Buffer.from(`%PDF-1.4\n% GIA LAP\n${body}\n%%EOF\n`);
const errCode = async (p: Promise<unknown>) => {
  try {
    await p;
    return "no-error";
  } catch (e) {
    return e instanceof AppError ? `${e.status}:${e.errors?.[0]?.message ?? e.code}` : String(e);
  }
};

beforeAll(async () => {
  org = await createOrg(admin, "FilesSec");
  const canRead = async (_trx: unknown, ctx: TenantContext) => ctx.activeRole === "owner";
  const types = ["application/pdf", "image/jpeg", "image/png", "image/heic", "image/heif"];
  registerFilePurpose("student_document", {
    maxBytes: 20 * 1024 * 1024,
    contentTypes: types,
    scan: true,
    normalizeImages: true,
    auditDownload: true,
    canRead,
  });
  registerFilePurpose("student_photo", {
    maxBytes: 20 * 1024 * 1024,
    contentTypes: ["image/jpeg", "image/png", "image/heic", "image/heif"],
    scan: true,
    normalizeImages: true,
    auditDownload: true,
    canRead,
    // Stand-in for consent.openConsentCheckpoint(ctx, studentId, ["M3_CHILD_PHOTO"]) (T175 checks the real one).
    openImageConsentCheckpoint: async () => ({
      assertStillAllowed: async () => {
        if (photoConsentWithdrawn) throw new Error("consent_withdrawn");
      },
    }),
  });
  registerFileJobs({
    storage,
    scanner: switchable,
    queue,
    ring: TEST_JOB_RING,
    maxConcurrency: 1,
    scanTimeoutMs: 300,
    appEnv: "test",
    // Fake HEVC decoder: the build has no HEIC encoder to make a real sample (see report); returns 4x4 red RGBA.
    decodeHeic: async () => ({ width: 4, height: 4, data: new Uint8ClampedArray(64).fill(200) }),
  });
});
afterAll(async () => {
  await admin.destroy();
  await appDb.destroy();
});

describe("upload validation (FR-051, TC-12)", () => {
  it("detects the type from content: a disguised extension or an unknown payload is rejected", async () => {
    const ctx = ctxOf(org.ownerUserId);
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#123456" } })
      .png()
      .toBuffer();
    const exe = Buffer.concat([Buffer.from("MZ"), Buffer.alloc(200, 0x90)]);
    expect(
      await errCode(
        storeUpload(deps(), ctx, { purpose: "student_document", bytes: exe, declaredName: "a.pdf" }),
      ),
    ).toMatch(/^400:/);
    expect(
      await errCode(
        storeUpload(deps(), ctx, { purpose: "student_document", bytes: png, declaredName: "phieu.pdf" }),
      ),
    ).toMatch(/^400:/);
    expect(
      await errCode(
        storeUpload(deps(), ctx, {
          purpose: "student_document",
          bytes: Buffer.from("chi la chu"),
          declaredName: "a.txt",
        }),
      ),
    ).toMatch(/^400:/);
    // Error messages never echo the file name or content (FR-055).
    const msg = await errCode(
      storeUpload(deps(), ctx, { purpose: "student_document", bytes: exe, declaredName: "Nguyen Van A.pdf" }),
    );
    expect(msg).not.toContain("Nguyen");
  });

  it("rejects a file over 20 MB (streamed, stops early) and more than 10 files at once, storing nothing", async () => {
    const ctx = ctxOf(org.ownerUserId);
    const before = storage.files.size;
    const big = Readable.from(
      (function* () {
        yield pdf();
        for (let i = 0; i < 21; i++) yield Buffer.alloc(1024 * 1024, 0x20);
      })(),
    );
    expect(await errCode(storeUpload(deps(), ctx, { purpose: "student_document", bytes: big }))).toMatch(
      /^400:.*20 MB/,
    );
    const eleven = Array.from({ length: 11 }, () => ({ bytes: pdf() }));
    expect(await errCode(storeUploads(deps(), ctx, "student_document", eleven))).toMatch(/^400:.*10 tệp/);
    expect(storage.files.size).toBe(before);
  });
});

describe("quarantine and scan (FR-051a, TC-32)", () => {
  it("a new file sits in quarantine as pending: no link, no content; clean → leaves quarantine and becomes readable", async () => {
    mode = "normal";
    const ctx = ctxOf(org.ownerUserId);
    const ref = await storeUpload(deps(), ctx, {
      purpose: "student_document",
      bytes: pdf(),
      declaredName: "x.pdf",
    });
    expect(ref.scanStatus).toBe("pending");
    const r = await row(ref.id);
    expect(r.scan_status).toBe("pending");
    expect(r.quarantined).toBe(true);
    expect(r.storage_key).toBe(`org/${org.orgId}/quarantine/${ref.id}`);
    expect(await errCode(readFileContent(deps(), ctx, ref.id))).toMatch(/^409:file_not_ready/);
    expect(await errCode(fileDownloadLink(deps(), ctx, ref.id, { ip: "127.0.0.1", requestId: "r" }))).toMatch(
      /^409:file_not_ready/,
    );
    expect(queue.sent.some((j) => j.name === "files.scan")).toBe(true);
    await drain();
    const after = await row(ref.id);
    expect(after.scan_status).toBe("clean");
    expect(after.quarantined).toBe(false);
    expect(after.storage_key).toBe(`org/${org.orgId}/student_document/${ref.id}`);
    expect(storage.files.has(`org/${org.orgId}/quarantine/${ref.id}`)).toBe(false);
    const content = await readFileContent(deps(), ctx, ref.id);
    const chunks: Buffer[] = [];
    for await (const c of content) chunks.push(c as Buffer);
    expect(Buffer.concat(chunks).toString()).toContain("GIA LAP");
    expect(await fileDownloadLink(deps(), ctx, ref.id, { ip: "127.0.0.1", requestId: "r" })).toMatch(/\./);
  });

  it("EICAR → infected: content removed, metadata kept, audit file.malware_detected, uploader notified, never readable", async () => {
    mode = "normal";
    const ctx = ctxOf(org.ownerUserId);
    const ref = await storeUpload(deps(), ctx, { purpose: "student_document", bytes: pdf(EICAR) });
    await drain();
    const r = await row(ref.id);
    expect(r.scan_status).toBe("infected");
    expect(storage.files.has(r.storage_key)).toBe(false);
    expect(await errCode(readFileContent(deps(), ctx, ref.id))).toMatch(/^409:file_not_ready/);
    const audit = await admin
      .selectFrom("audit_events")
      .select(["action", "reason"])
      .where("target_id", "=", ref.id)
      .execute();
    expect(audit.map((a) => a.action)).toContain("file.malware_detected");
    const notes = await admin
      .selectFrom("in_app_notifications")
      .select("kind")
      .where("ref_id", "=", ref.id)
      .execute();
    expect(notes.map((n) => n.kind)).toContain("file.malware_detected");
  });

  it("scanner error or timeout → failed after limited retries; never clean, still quarantined and unreadable", async () => {
    const ctx = ctxOf(org.ownerUserId);
    for (const m of ["error", "hang"] as const) {
      mode = m;
      const ref = await storeUpload(deps(), ctx, { purpose: "student_document", bytes: pdf(`loi ${m}`) });
      await drain();
      const r = await row(ref.id);
      expect(r.scan_status, m).toBe("failed");
      expect(r.quarantined).toBe(true);
      expect(r.scan_attempts).toBe(3);
      expect(await errCode(readFileContent(deps(), ctx, ref.id))).toMatch(/^409:file_not_ready/);
    }
    mode = "normal";
  });

  it("the scan queue respects CLAMD_MAX_CONCURRENCY (default 1; 2 when configured)", async () => {
    // Through the real job: three scan jobs started at once never scan in parallel with the limit of 1.
    let inFlight = 0;
    let peak = 0;
    const slow: MalwareScanner = {
      async scan() {
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        await new Promise((r) => setTimeout(r, 60));
        inFlight -= 1;
        return "clean";
      },
    };
    const previous = mode;
    const ctx = ctxOf(org.ownerUserId);
    const refs = [];
    for (let i = 0; i < 3; i++)
      refs.push(
        await storeUpload(deps(), ctx, { purpose: "student_document", bytes: pdf(`song song ${i}`) }),
      );
    const jobs = queue.sent.splice(0).filter((j) => j.name === "files.scan");
    expect(jobs).toHaveLength(3);
    inner.delegate = slow;
    try {
      await Promise.all(jobs.map((j) => runJob({ db: jobDb, ring: TEST_JOB_RING }, j.data)));
    } finally {
      inner.delegate = null;
      mode = previous;
    }
    expect(peak).toBe(1);
    for (const r of refs) expect((await row(r.id)).scan_status).toBe("clean");
    // The limiter itself with 2.
    inFlight = 0;
    peak = 0;
    const two = limitScanner(slow, 2);
    await Promise.all(
      Array.from({ length: 5 }, () => two.scan(Readable.from([Buffer.from("x")]), { timeoutMs: 1000 })),
    );
    expect(peak).toBe(2);
  });
});

describe("image normalization (FR-051, R2-10) — only after a clean verdict", () => {
  it("strips EXIF/GPS: the stored JPEG has no metadata, and the original is not readable before normalization", async () => {
    mode = "normal";
    const ctx = ctxOf(org.ownerUserId);
    const withGps = await sharp({ create: { width: 16, height: 16, channels: 3, background: "#808080" } })
      .jpeg()
      .withExif({
        IFD0: { Copyright: "GIA LAP" },
        IFD3: { GPSLatitudeRef: "N", GPSLatitude: "10/1 46/1 0/1" },
      })
      .toBuffer();
    expect((await sharp(withGps).metadata()).exif).toBeDefined();
    const ref = await storeUpload(deps(), ctx, {
      purpose: "student_document",
      bytes: withGps,
      declaredName: "anh.jpg",
    });
    // Run the scan only: verdict clean, but still pending until normalized.
    const scan = queue.sent.splice(0).find((j) => j.name === "files.scan")!;
    await runJob({ db: jobDb, ring: TEST_JOB_RING }, scan.data);
    const mid = await row(ref.id);
    expect(mid.scan_status).toBe("pending");
    expect(mid.scanned_at).not.toBeNull();
    expect(await errCode(readFileContent(deps(), ctx, ref.id))).toMatch(/^409:file_not_ready/);
    expect(queue.sent.some((j) => j.name === "files.normalize_image")).toBe(true);
    await drain();
    const r = await row(ref.id);
    expect(r.scan_status).toBe("clean");
    const stored = storage.files.get(r.storage_key)!;
    const meta = await sharp(stored).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.exif).toBeUndefined();
    expect(stored.includes(Buffer.from("GIA LAP"))).toBe(false);
  });

  it("HEIC → JPEG", async () => {
    mode = "normal";
    const ctx = ctxOf(org.ownerUserId);
    // Minimal ISO-BMFF header with the `heic` brand: detected by content as image/heic.
    const heic = Buffer.concat([
      Buffer.from([0, 0, 0, 0x18]),
      Buffer.from("ftypheic"),
      Buffer.from([0, 0, 0, 0]),
      Buffer.from("mif1heic"),
      Buffer.alloc(64),
    ]);
    const ref = await storeUpload(deps(), ctx, {
      purpose: "student_document",
      bytes: heic,
      declaredName: "IMG_0001.HEIC",
    });
    expect((await row(ref.id)).content_type).toBe("image/heic");
    await drain();
    const r = await row(ref.id);
    expect(r.scan_status).toBe("clean");
    expect(r.content_type).toBe("image/jpeg");
    expect((await sharp(storage.files.get(r.storage_key)!).metadata()).format).toBe("jpeg");
  });

  it("child photo: consent M3 withdrawn before the write → stopped, nothing readable, content removed", async () => {
    mode = "normal";
    const ctx = ctxOf(org.ownerUserId);
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#00ff00" } })
      .png()
      .toBuffer();
    const ref = await storeUpload(deps(), ctx, { purpose: "student_photo", bytes: png });
    photoConsentWithdrawn = true;
    try {
      await drain();
    } finally {
      photoConsentWithdrawn = false;
    }
    const r = await row(ref.id);
    expect(r.scan_status).toBe("failed");
    expect(storage.files.has(r.storage_key)).toBe(false);
    expect(await errCode(readFileContent(deps(), ctx, ref.id))).toMatch(/^409:file_not_ready/);
  });
});

describe("no way to skip the scan", () => {
  it("the fake scanner is refused in production; a scanned purpose cannot be re-registered without scanning", () => {
    expect(() =>
      registerFileJobs({ storage, scanner: fakeScanner(), queue, ring: TEST_JOB_RING, appEnv: "production" }),
    ).toThrow();
    expect(() =>
      registerFilePurpose("student_document", {
        maxBytes: 1,
        contentTypes: ["application/pdf"],
        scan: false,
        auditDownload: false,
        canRead: async () => true,
      }),
    ).toThrow();
  });
});

describe("ClamdScanner (INSTREAM) against a local simulated clamd", () => {
  let server: Server;
  let port = 0;
  let behaviour: "answer" | "silent" = "answer";
  beforeAll(async () => {
    server = createServer((sock: Socket) => {
      let buf = Buffer.alloc(0);
      sock.on("data", (d) => {
        buf = Buffer.concat([buf, d as Buffer]);
        if (behaviour === "silent") return;
        const cmd = Buffer.from("zINSTREAM\0");
        if (buf.length < cmd.length) return;
        expect(buf.subarray(0, cmd.length).equals(cmd)).toBe(true);
        let off = cmd.length;
        const parts: Buffer[] = [];
        while (off + 4 <= buf.length) {
          const len = buf.readUInt32BE(off);
          if (len === 0) {
            const body = Buffer.concat(parts).toString("latin1");
            sock.end(
              body.includes("EICAR-STANDARD") ? "stream: Eicar-Test-Signature FOUND\0" : "stream: OK\0",
            );
            return;
          }
          if (off + 4 + len > buf.length) return;
          parts.push(buf.subarray(off + 4, off + 4 + len));
          off += 4 + len;
        }
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    port = (server.address() as { port: number }).port;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it("clean, infected, timeout → error, connection refused → error", async () => {
    const s = new ClamdScanner({ host: "127.0.0.1", port, chunkSize: 7 });
    behaviour = "answer";
    expect(await s.scan(Readable.from([pdf()]), { timeoutMs: 2000 })).toBe("clean");
    expect(await s.scan(Readable.from([pdf(EICAR)]), { timeoutMs: 2000 })).toBe("infected");
    behaviour = "silent";
    expect(await s.scan(Readable.from([pdf()]), { timeoutMs: 200 })).toBe("error");
    const closed = new ClamdScanner({ host: "127.0.0.1", port: 1 });
    expect(await closed.scan(Readable.from([pdf()]), { timeoutMs: 500 })).toBe("error");
  });
});
