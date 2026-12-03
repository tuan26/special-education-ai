import { fileTypeFromBuffer } from "file-type";
import sharp from "sharp";
import { ValidationError } from "../../../shared/errors.ts";

/**
 * Upload validation (T098, FR-031a, R-30): type from CONTENT (magic bytes), per-purpose allow-list and size limit,
 * images decoded and re-encoded (drops EXIF/metadata and hidden payloads), pixel limit against decompression bombs.
 */
export type UploadPurpose = "org_logo";

const RULES: Record<UploadPurpose, { maxBytes: number; types: string[]; maxSide: number }> = {
  org_logo: { maxBytes: 1024 * 1024, types: ["image/png", "image/jpeg", "image/webp"], maxSide: 1024 },
};

export async function sanitizeImage(
  purpose: UploadPurpose,
  data: Buffer,
): Promise<{ data: Buffer; contentType: string }> {
  const rule = RULES[purpose];
  const bad = (message: string) => ValidationError([{ path: "file", message }]);
  if (data.length === 0) throw bad("Tệp trống");
  if (data.length > rule.maxBytes) throw bad("Tệp quá lớn (tối đa 1 MB)");
  const detected = await fileTypeFromBuffer(data);
  if (!detected || !rule.types.includes(detected.mime)) throw bad("Chỉ nhận ảnh PNG, JPEG hoặc WebP");
  try {
    const img = sharp(data, { limitInputPixels: 25_000_000, failOn: "error" })
      .rotate()
      .resize({ width: rule.maxSide, height: rule.maxSide, fit: "inside", withoutEnlargement: true });
    const out =
      detected.mime === "image/png"
        ? await img.png().toBuffer()
        : detected.mime === "image/jpeg"
          ? await img.jpeg({ quality: 85 }).toBuffer()
          : await img.webp({ quality: 85 }).toBuffer();
    return { data: out, contentType: detected.mime };
  } catch {
    throw bad("Không đọc được ảnh");
  }
}
