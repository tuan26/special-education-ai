import { vi } from "@/messages/vi";

/** Audit action groups (prefix of the action code) offered as a filter; the API matches by prefix. */
export const AUDIT_GROUPS = Object.keys(vi.audit.groups) as (keyof typeof vi.audit.groups)[];
export type AuditGroup = (typeof AUDIT_GROUPS)[number];

/** Short Vietnamese label for an audit action code; falls back to its group, then a generic label. */
export function auditActionLabel(action: string): string {
  const labels = vi.auditActions as Record<string, string>;
  if (Object.hasOwn(labels, action)) return labels[action]!;
  const group = action.split(".")[0] ?? "";
  const groups = vi.audit.groups as Record<string, string>;
  return Object.hasOwn(groups, group) ? groups[group]! : vi.auditActions.unknown;
}

export function auditOutcomeLabel(outcome: string): {
  label: string;
  tone: "success" | "warning" | "danger";
} {
  if (outcome === "success") return { label: vi.audit.outcomeSuccess, tone: "success" };
  if (outcome === "denied") return { label: vi.audit.outcomeDenied, tone: "danger" };
  return { label: vi.audit.outcomeFailure, tone: "warning" };
}

/**
 * Converts the date inputs (yyyy-mm-dd, centre time UTC+7) to the API range: `from` at 00:00 and
 * `to` at 00:00 of the next day (exclusive), so "đến ngày 02/12" includes the whole day.
 */
export function auditRange(from: string, to: string): { from?: string; to?: string; invalid: boolean } {
  const valid = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
  const out: { from?: string; to?: string; invalid: boolean } = { invalid: false };
  if (valid(from)) out.from = new Date(`${from}T00:00:00+07:00`).toISOString();
  if (valid(to)) {
    const end = new Date(`${to}T00:00:00+07:00`);
    end.setUTCDate(end.getUTCDate() + 1);
    out.to = end.toISOString();
  }
  if (out.from && out.to && out.from >= out.to) out.invalid = true;
  return out;
}
