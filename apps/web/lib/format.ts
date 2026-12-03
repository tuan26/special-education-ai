/**
 * Display formatting (ux-design.md §Design system): dates dd/mm/yyyy, 24-hour times, always in
 * Asia/Ho_Chi_Minh so every device shows the same time as the centre.
 */
export const APP_TIME_ZONE = "Asia/Ho_Chi_Minh";

const formatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: APP_TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function partsOf(value: Date | string): Record<string, string> | null {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return null;
  const out: Record<string, string> = {};
  for (const p of formatter.formatToParts(date)) out[p.type] = p.value;
  return out;
}

/** "02/12/2026". Returns "" for an invalid date. */
export function formatDate(value: Date | string): string {
  const p = partsOf(value);
  return p ? `${p.day}/${p.month}/${p.year}` : "";
}

/** "02/12/2026 14:05" (24-hour). Returns "" for an invalid date. */
export function formatDateTime(value: Date | string): string {
  const p = partsOf(value);
  return p ? `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}` : "";
}

/**
 * One-time codes printed for people (activation codes, recovery codes), e.g. "K7QM-2XPA".
 * Accepts lowercase, spaces and missing/extra dashes; returns upper-case groups of 4 joined by "-".
 */
export function normalizeOneTimeCode(input: string): string {
  const raw = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return (raw.match(/.{1,4}/g) ?? []).join("-");
}

/** Number of significant characters in a one-time code (dashes and spaces ignored). */
export const oneTimeCodeLength = (input: string) => input.replace(/[^A-Za-z0-9]/g, "").length;

/** Keeps only digits, at most 6 (authenticator codes; tolerates "123 456" pasted from apps). */
export const normalizeOtp = (input: string) => input.replace(/\D/g, "").slice(0, 6);

export const isOtp = (input: string) => /^\d{6}$/.test(input);

/** Simple e-mail shape check before calling the API (the API validates again). */
export const looksLikeEmail = (input: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.trim());

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;
