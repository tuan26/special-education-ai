import yauzl from "yauzl";

/**
 * ZIP pre-check of an uploaded workbook (T128, FR-056a, research R2-11), BEFORE any spreadsheet library sees it.
 *
 * 1. Central directory only (no inflation): ≤ 2,000 entries, declared uncompressed total ≤ 50 MB, per-entry
 *    compression ratio ≤ 100 (entries ≥ 64 KiB; tiny entries have meaningless ratios), macro parts refused
 *    (`xl/vbaProject.bin`, a `macroEnabled` content type, binary workbooks `.xlsb`), external links noted (ignored).
 * 2. `countInflatedBytes`: one bounded inflation pass with yauzl's size validation (actual bytes must equal the
 *    declared sizes) and a running byte counter that aborts above the limit — the "bộ đếm byte thực tế" of R2-11.
 * Error messages never contain entry names or content (FR-055).
 */
export const ZIP_LIMITS = {
  maxEntries: 2_000,
  maxInflatedBytes: 50 * 1024 * 1024,
  maxRatio: 100,
  ratioMinBytes: 64 * 1024,
} as const;
export type ZipLimits = typeof ZIP_LIMITS;

export type ZipRejection = "file_rejected_macro" | "file_rejected_format" | "zip_limits" | "unreadable";

export class ZipRejectedError extends Error {
  constructor(readonly code: ZipRejection) {
    super(code);
  }
}

export interface ZipInspection {
  entryCount: number;
  declaredInflatedBytes: number;
  hasExternalLinks: boolean;
}

const open = (buf: Buffer) =>
  new Promise<yauzl.ZipFile>((resolve, reject) =>
    yauzl.fromBuffer(buf, { lazyEntries: true, validateEntrySizes: true, strictFileNames: false }, (e, z) =>
      e || !z ? reject(new ZipRejectedError("unreadable")) : resolve(z),
    ),
  );

function readEntry(zip: yauzl.ZipFile, entry: yauzl.Entry, max: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    zip.openReadStream(entry, (e, stream) => {
      if (e || !stream) return reject(new ZipRejectedError("unreadable"));
      const parts: Buffer[] = [];
      let total = 0;
      stream.on("data", (c: Buffer) => {
        total += c.length;
        if (total > max) {
          stream.destroy();
          reject(new ZipRejectedError("zip_limits"));
          return;
        }
        parts.push(c);
      });
      stream.on("end", () => resolve(Buffer.concat(parts)));
      stream.on("error", () => reject(new ZipRejectedError("unreadable")));
    });
  });
}

/** Walks the central directory; reads only `[Content_Types].xml` (≤ 1 MB) to look for a macro content type. */
export async function inspectZip(buf: Buffer, limits: ZipLimits = ZIP_LIMITS): Promise<ZipInspection> {
  const zip = await open(buf);
  try {
    return await new Promise<ZipInspection>((resolve, reject) => {
      let entryCount = 0;
      let declared = 0;
      let hasWorkbookXml = false;
      let hasExternalLinks = false;
      const fail = (code: ZipRejection) => reject(new ZipRejectedError(code));
      zip.on("error", () => fail("unreadable"));
      zip.on("entry", (entry: yauzl.Entry) => {
        entryCount++;
        declared += entry.uncompressedSize;
        const name = entry.fileName.replace(/\\/g, "/").toLowerCase();
        if (entryCount > limits.maxEntries || declared > limits.maxInflatedBytes) return fail("zip_limits");
        if (
          entry.uncompressedSize >= limits.ratioMinBytes &&
          entry.uncompressedSize / Math.max(entry.compressedSize, 1) > limits.maxRatio
        )
          return fail("zip_limits");
        if (name.endsWith("vbaproject.bin") || name.endsWith("vbadata.xml"))
          return fail("file_rejected_macro");
        if (name === "xl/workbook.bin") return fail("file_rejected_format");
        if (name === "xl/workbook.xml") hasWorkbookXml = true;
        if (name.startsWith("xl/externallinks/")) hasExternalLinks = true;
        if (name === "[content_types].xml") {
          readEntry(zip, entry, 1024 * 1024)
            .then((data) => {
              if (/macroenabled/i.test(data.toString("utf8"))) return fail("file_rejected_macro");
              zip.readEntry();
            })
            .catch((e: unknown) =>
              reject(e instanceof ZipRejectedError ? e : new ZipRejectedError("unreadable")),
            );
          return;
        }
        zip.readEntry();
      });
      zip.on("end", () => {
        if (!hasWorkbookXml) return fail("file_rejected_format");
        resolve({ entryCount, declaredInflatedBytes: declared, hasExternalLinks });
      });
      zip.readEntry();
    });
  } finally {
    zip.close();
  }
}

/**
 * Inflates every entry once, discarding the bytes, with a running counter. yauzl refuses an entry whose actual size
 * differs from its declared size, so a lying header cannot get past the declared-size check above.
 */
export async function countInflatedBytes(buf: Buffer, limits: ZipLimits = ZIP_LIMITS): Promise<number> {
  const zip = await open(buf);
  let total = 0;
  try {
    return await new Promise<number>((resolve, reject) => {
      zip.on("error", () => reject(new ZipRejectedError("unreadable")));
      zip.on("entry", (entry: yauzl.Entry) => {
        if (entry.fileName.endsWith("/")) return zip.readEntry();
        zip.openReadStream(entry, (e, stream) => {
          if (e || !stream) return reject(new ZipRejectedError("unreadable"));
          stream.on("data", (c: Buffer) => {
            total += c.length;
            if (total > limits.maxInflatedBytes) {
              stream.destroy();
              reject(new ZipRejectedError("zip_limits"));
            }
          });
          stream.on("end", () => zip.readEntry());
          stream.on("error", () => reject(new ZipRejectedError("zip_limits")));
        });
      });
      zip.on("end", () => resolve(total));
      zip.readEntry();
    });
  } finally {
    zip.close();
  }
}

/** Sheet names in workbook order, from `xl/workbook.xml` (≤ 2 MB; attribute values XML-unescaped). */
export async function listWorkbookSheets(buf: Buffer): Promise<string[]> {
  const zip = await open(buf);
  try {
    const xml = await new Promise<string>((resolve, reject) => {
      zip.on("error", () => reject(new ZipRejectedError("unreadable")));
      zip.on("entry", (entry: yauzl.Entry) => {
        if (entry.fileName.toLowerCase() !== "xl/workbook.xml") return zip.readEntry();
        readEntry(zip, entry, 2 * 1024 * 1024)
          .then((d) => resolve(d.toString("utf8")))
          .catch(reject);
      });
      zip.on("end", () => reject(new ZipRejectedError("file_rejected_format")));
      zip.readEntry();
    });
    const unescape = (s: string) =>
      s
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, "&");
    return [...xml.matchAll(/<(?:\w+:)?sheet\b[^>]*?\bname="([^"]*)"/g)].map((m) => unescape(m[1]!));
  } finally {
    zip.close();
  }
}
