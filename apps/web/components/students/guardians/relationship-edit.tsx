"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Alert } from "@/components/ui/feedback";
import { CheckboxField, SelectField } from "@/components/ui/field";
import { toApiError } from "@/lib/forms";
import type { GuardianRelationship, RelationType } from "@/lib/students/types";
import { vi } from "@/messages/vi";
import { viAccess } from "@/messages/vi-access";
import { useStudentData } from "@/lib/students/use-student-data";

const rt = viAccess.relationship;
const RELATIONS: RelationType[] = [
  "mother",
  "father",
  "grandparent",
  "sibling",
  "legal_guardian",
  "other_caregiver",
];

export interface RelationshipForm {
  relationType: RelationType;
  hasConsentAuthority: boolean;
  mayBeContacted: boolean;
  isPrimaryContact: boolean;
}

/**
 * Only the changed fields + the read model's `version` (PATCH /guardian-relationships/{rid}, FR-012, FR-028).
 * `null` when nothing changed. A primary contact cannot be "un-set" here: choose another person as primary instead.
 */
export function relationshipPatch(
  r: Pick<
    GuardianRelationship,
    "relationType" | "hasConsentAuthority" | "mayBeContacted" | "isPrimaryContact" | "version"
  >,
  f: RelationshipForm,
): (Partial<RelationshipForm> & { version: number }) | null {
  const out: Partial<RelationshipForm> = {};
  if (f.relationType !== r.relationType) out.relationType = f.relationType;
  if (f.hasConsentAuthority !== r.hasConsentAuthority) out.hasConsentAuthority = f.hasConsentAuthority;
  if (f.mayBeContacted !== r.mayBeContacted) out.mayBeContacted = f.mayBeContacted;
  if (f.isPrimaryContact && !r.isPrimaryContact) out.isPrimaryContact = true;
  return Object.keys(out).length ? { ...out, version: r.version } : null;
}

/** Changing the relation type or the consent authority of a verified relationship voids the verification. */
export const voidsVerification = (r: Pick<GuardianRelationship, "verificationStatus">, p: object | null) =>
  r.verificationStatus === "verified" && !!p && ("relationType" in p || "hasConsentAuthority" in p);

/**
 * "Sửa quan hệ" on a guardian card (Lane H): relation type, consent authority and contact flags, sent with optimistic
 * locking. Goes through the StudentDataSource port (T197) so the synthetic prototype behaves the same; the server
 * re-checks `guardian.manage`, the branch scope and the version.
 */
export function RelationshipEdit({
  relationship: r,
  onSaved,
}: {
  relationship: GuardianRelationship;
  onSaved: (notice: string) => void;
}) {
  const data = useStudentData();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<RelationshipForm>(() => fromRelationship(r));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const patch = relationshipPatch(r, form);

  async function save() {
    if (!patch) return setError(rt.noChange);
    setBusy(true);
    setError(null);
    try {
      const res = await data.updateRelationship(r.id, patch);
      setOpen(false);
      onSaved(
        r.verificationStatus === "verified" && res.verificationStatus === "unverified"
          ? rt.savedUnverified
          : rt.saved,
      );
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        variant="ghost"
        onClick={() => {
          setForm(fromRelationship(r));
          setError(null);
          setOpen(true);
        }}
      >
        <Pencil className="size-4" aria-hidden />
        {rt.edit}
      </Button>
      {open ? (
        <ConfirmDialog
          open
          onOpenChange={(o) => (o ? undefined : setOpen(false))}
          title={rt.editTitle}
          description={`${r.guardian.fullName} · ${rt.editBody}`}
          confirmLabel={rt.save}
          busy={busy}
          error={error}
          onConfirm={() => void save()}
        >
          <SelectField
            label={vi.students.create.relationType}
            value={form.relationType}
            onChange={(e) => setForm({ ...form, relationType: e.target.value as RelationType })}
            options={RELATIONS.map((x) => ({ value: x, label: vi.students.relation[x] }))}
          />
          <CheckboxField
            label={vi.students.create.consentAuthority}
            hint={vi.students.create.consentAuthorityHint}
            checked={form.hasConsentAuthority}
            onChange={(e) => setForm({ ...form, hasConsentAuthority: e.target.checked })}
          />
          <CheckboxField
            label={vi.students.create.mayBeContacted}
            checked={form.mayBeContacted}
            onChange={(e) => setForm({ ...form, mayBeContacted: e.target.checked })}
          />
          {r.status === "active" ? (
            <CheckboxField
              label={rt.primaryContact}
              checked={form.isPrimaryContact}
              disabled={r.isPrimaryContact}
              onChange={(e) => setForm({ ...form, isPrimaryContact: e.target.checked })}
            />
          ) : null}
          {voidsVerification(r, patch) ? <Alert tone="warning">{rt.reverifyWarning}</Alert> : null}
        </ConfirmDialog>
      ) : null}
    </>
  );
}

function fromRelationship(r: GuardianRelationship): RelationshipForm {
  return {
    relationType: r.relationType,
    hasConsentAuthority: r.hasConsentAuthority,
    mayBeContacted: r.mayBeContacted,
    isPrimaryContact: r.isPrimaryContact,
  };
}
