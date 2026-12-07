import type { RelationType } from "@/lib/students/types";
import { format, vi } from "@/messages/vi";

const t = vi.students.create;

export interface ChildForm {
  fullName: string;
  /** "YYYY-MM-DD", or "YYYY-MM" when only month/year is known. */
  dateOfBirth: string;
  monthOnly: boolean;
  branchId: string;
  startsOn: string;
  preferredName: string;
}

export interface GuardianForm {
  fullName: string;
  phone: string;
  relationType: RelationType | "";
  /** FR-012: optional flags, asked in step 2 so the intake flow (verify → consent) can follow in the UI. */
  hasConsentAuthority?: boolean;
  mayBeContacted?: boolean;
}

const need = (field: string) => format(t.required, { field: field.toLowerCase() });

/** FR-001: exactly 4 required fields; date of birth not in the future. */
export function validateChild(c: ChildForm, now: Date): Record<string, string> {
  const e: Record<string, string> = {};
  if (!c.fullName.trim()) e.fullName = need(t.fullName);
  if (!c.dateOfBirth) e.dateOfBirth = need(t.dateOfBirth);
  else {
    const dob = c.monthOnly ? `${c.dateOfBirth.slice(0, 7)}-01` : c.dateOfBirth;
    if (dob > now.toISOString().slice(0, 10)) e.dateOfBirth = t.futureDate;
  }
  if (!c.branchId) e.branchId = need(t.branch);
  if (!c.startsOn) e.startsOn = need(t.startsOn);
  return e;
}

/** FR-082: the guardian step may be skipped; when anything is entered, all 3 fields are required. */
export function validateGuardian(g: GuardianForm): Record<string, string> {
  const e: Record<string, string> = {};
  const touched = Boolean(g.fullName.trim() || g.phone.trim() || g.relationType);
  if (!touched) return e;
  if (!g.fullName.trim()) e.guardianName = need(t.guardianName);
  const phone = g.phone.replace(/[\s.-]/g, "");
  if (!phone) e.guardianPhone = need(t.guardianPhone);
  else if (!/^0\d{9}$/.test(phone)) e.guardianPhone = t.phoneInvalid;
  if (!g.relationType) e.relationType = need(t.relationType);
  return e;
}
