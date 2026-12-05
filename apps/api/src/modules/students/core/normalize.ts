/**
 * Vietnamese name and phone normalization (T046, research R2-12, FR-005, FR-010).
 * - normalizeVietnameseName: search/duplicate key — NFC → strip diacritics (NFD + combining marks, đ/Đ → d) →
 *   lower case → collapse whitespace. Stored in `students.name_search` / `guardians.name_search`.
 * - normalizeDisplayName: what is stored as the name (NFC, trimmed, single spaces; DB CHECK requires NFC).
 * - normalizePhoneVN: E.164 `+84…` from `0xxxxxxxxx`, `84…`, `+84…`, with spaces/dots/dashes/brackets; else null.
 */
const COMBINING = /[\u0300-\u036f]/g;
const SPACES = /[\s\u00a0\u2000-\u200b\u3000]+/g;

export function normalizeDisplayName(input: string): string {
  return input.normalize("NFC").replace(SPACES, " ").trim();
}

export function normalizeVietnameseName(input: string): string {
  return normalizeDisplayName(input)
    .normalize("NFD")
    .replace(COMBINING, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .normalize("NFC");
}

/** Vietnamese numbers: national significant number of 9 (mobile, landline 2xx…) or 10 digits (old landline). */
export function normalizePhoneVN(input: string): string | null {
  const raw = input.trim();
  if (!/^[+\d\s.\-()]+$/.test(raw)) return null;
  let digits = raw.replace(/[^\d]/g, "");
  if (raw.startsWith("+")) {
    if (!digits.startsWith("84")) return null;
    digits = digits.slice(2);
  } else if (digits.startsWith("84") && digits.length >= 11) {
    digits = digits.slice(2);
  } else if (digits.startsWith("0")) {
    digits = digits.slice(1);
  } else {
    return null;
  }
  if (digits.startsWith("0") || digits.length < 9 || digits.length > 10) return null;
  return `+84${digits}`;
}

export function normalizeEmail(input: string): string | null {
  const v = input.trim().toLowerCase();
  return v.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? v : null;
}

/** First day of the birth month (`students.birth_month`, enough for the S0 age without the full date). */
export function birthMonthOf(dateOfBirth: string): string {
  return `${dateOfBirth.slice(0, 7)}-01`;
}
