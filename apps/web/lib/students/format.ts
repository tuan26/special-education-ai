import type { StudentListItem } from "./types";

/**
 * Age shown next to a child's name (FR-086). Computed from the birth month only (S0 never has the full date).
 * Under 3 years shows months so very young children are told apart ("2 tuổi 4 tháng").
 */
export function ageLabel(birthMonth: string, today: Date = new Date()): string {
  const [y, m] = birthMonth.split("-").map(Number);
  if (!y || !m) return "";
  let months = (today.getFullYear() - y) * 12 + (today.getMonth() + 1 - m);
  if (months < 0) months = 0;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (years < 1) return `${months} tháng`;
  if (years < 3 && rest > 0) return `${years} tuổi ${rest} tháng`;
  return `${years} tuổi`;
}

/** Initials for the avatar: last two words of the Vietnamese name ("Trần Gia Bảo" → "GB"). */
export function initials(fullName: string): string {
  const words = fullName
    .replace(/\(.*?\)/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return words
    .slice(-2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/** "Bảo (Bin)" style display: the name staff use every day first, so children are not confused. */
export function displayName(s: Pick<StudentListItem, "fullName" | "preferredName">): string {
  return s.preferredName ? `${s.fullName} (${s.preferredName})` : s.fullName;
}
