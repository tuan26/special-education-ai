import { detectFormat, type ImportFormat, ReadError } from "../infra/xlsx-reader.ts";

/**
 * Synchronous safety checks of an import upload, BEFORE anything is stored (FR-055, FR-056, FR-056a; T121):
 * ≤ 10 MB, format by content (XLSX or CSV only; `.xls`/`.xlsb`/macro workbooks refused), ZIP central-directory
 * limits. Malware scanning (ClamAV) happens after storage in quarantine; only a `clean` file is ever parsed.
 * The refusal carries a code only — never the file name or content.
 */
export const IMPORT_MAX_BYTES = 10 * 1024 * 1024;

export type UploadRejection =
  | "file_too_large"
  | "file_empty"
  | "file_rejected_macro"
  | "file_rejected_format"
  | "zip_limits"
  | "unreadable";

export class UploadRejectedError extends Error {
  constructor(readonly code: UploadRejection) {
    super(code);
  }
}

export const UPLOAD_REJECTION_VI: Record<UploadRejection, string> = {
  file_too_large: "Tệp quá lớn (tối đa 10 MB).",
  file_empty: "Tệp trống.",
  file_rejected_macro: "Tệp có macro (.xlsm) không được nhận. Hãy lưu lại dưới dạng .xlsx rồi tải lên.",
  file_rejected_format: "Chỉ nhận tệp .xlsx hoặc .csv. Tệp .xls/.xlsb cần lưu lại dưới dạng .xlsx.",
  zip_limits: "Tệp có cấu trúc nén bất thường (quá lớn sau giải nén) nên bị từ chối.",
  unreadable: "Không đọc được tệp. Hãy kiểm tra tệp có bị hỏng hoặc đặt mật khẩu không.",
};

export async function precheckUpload(
  buf: Buffer,
): Promise<{ format: ImportFormat; hasExternalLinks: boolean }> {
  if (buf.length === 0) throw new UploadRejectedError("file_empty");
  if (buf.length > IMPORT_MAX_BYTES) throw new UploadRejectedError("file_too_large");
  try {
    return await detectFormat(buf);
  } catch (e) {
    if (e instanceof ReadError) {
      const code = e.code;
      if (
        code === "file_rejected_macro" ||
        code === "file_rejected_format" ||
        code === "zip_limits" ||
        code === "unreadable"
      )
        throw new UploadRejectedError(code);
    }
    throw new UploadRejectedError("unreadable");
  }
}
