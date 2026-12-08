"use client";

import { CheckboxField, SelectField, TextField } from "@/components/ui/field";
import type { RelationType } from "@/lib/students/types";
import { vi } from "@/messages/vi";
import type { GuardianForm } from "./validation";

const t = vi.students.create;
export const RELATIONS: RelationType[] = [
  "mother",
  "father",
  "grandparent",
  "sibling",
  "legal_guardian",
  "other_caregiver",
];

/**
 * Guardian fields of the create wizard (step 2, FR-010, FR-012), shared with "Thêm người giám hộ" of the Guardians tab
 * (T197) so both screens ask the same questions the same way. `identity={false}` hides name + phone (an existing
 * guardian picked from the search).
 */
export function GuardianFields({
  value,
  onChange,
  errors,
  onBlur,
  identity = true,
}: {
  value: GuardianForm;
  onChange: (next: GuardianForm) => void;
  errors: Record<string, string>;
  onBlur?: () => void;
  identity?: boolean;
}) {
  return (
    <>
      {identity ? (
        <>
          <TextField
            label={t.guardianName}
            value={value.fullName}
            onChange={(e) => onChange({ ...value, fullName: e.target.value })}
            onBlur={onBlur}
            autoComplete="off"
            error={errors.guardianName}
          />
          <TextField
            label={t.guardianPhone}
            type="tel"
            inputMode="tel"
            value={value.phone}
            onChange={(e) => onChange({ ...value, phone: e.target.value })}
            onBlur={onBlur}
            autoComplete="off"
            error={errors.guardianPhone}
          />
        </>
      ) : null}
      <SelectField
        label={t.relationType}
        value={value.relationType}
        onChange={(e) => onChange({ ...value, relationType: e.target.value as RelationType | "" })}
        error={errors.relationType}
        options={[
          { value: "", label: t.chooseRelation },
          ...RELATIONS.map((r) => ({ value: r, label: vi.students.relation[r] })),
        ]}
      />
      <CheckboxField
        label={t.consentAuthority}
        hint={t.consentAuthorityHint}
        checked={value.hasConsentAuthority ?? false}
        onChange={(e) => onChange({ ...value, hasConsentAuthority: e.target.checked })}
      />
      <CheckboxField
        label={t.mayBeContacted}
        checked={value.mayBeContacted ?? true}
        onChange={(e) => onChange({ ...value, mayBeContacted: e.target.checked })}
      />
    </>
  );
}
