/** Accent-insensitive search key (FR-009: "không phân biệt dấu"), e.g. "Đặng Quốc Anh" → "dang quoc anh". */
export function normalizeForSearch(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** FR-009: search starts at 2 typed characters. */
export const SEARCH_MIN_CHARS = 2;
