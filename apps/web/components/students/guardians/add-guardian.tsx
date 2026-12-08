"use client";

import { useState } from "react";
import { Search, UserPlus } from "lucide-react";
import { GuardianFields } from "@/components/students/create-wizard/guardian-fields";
import { validateGuardian, type GuardianForm } from "@/components/students/create-wizard/validation";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Alert } from "@/components/ui/feedback";
import { CheckboxField, TextField } from "@/components/ui/field";
import { toApiError } from "@/lib/forms";
import type { AddGuardianInput, GuardianLookupResult, RelationType } from "@/lib/students/types";
import { useStudentData } from "@/lib/students/use-student-data";
import { format } from "@/messages/vi";
import { viGuardians as t } from "@/messages/vi-guardians";

type Found = GuardianLookupResult["inScope"][number];
const EMPTY: GuardianForm = { fullName: "", phone: "", relationType: "", hasConsentAuthority: false };

/** What the search box means: an email, a phone (≥ 8 digits) or a name (≥ 2 characters); `null` = too short. */
export function lookupQuery(text: string): { phone?: string; email?: string; name?: string } | null {
  const v = text.trim();
  if (v.includes("@")) return v.length >= 3 ? { email: v } : null;
  const digits = v.replace(/[\s.\-()+]/g, "");
  if (/^\d+$/.test(digits)) return digits.length >= 8 ? { phone: v } : null;
  return v.length >= 2 ? { name: v } : null;
}

/** Body of POST /students/{id}/guardians: the picked guardian XOR the new person (FR-010, FR-012). */
export function addGuardianRequest(
  picked: Found | null,
  form: GuardianForm,
  isPrimaryContact: boolean,
): AddGuardianInput {
  const flags = {
    relationType: form.relationType as RelationType,
    hasConsentAuthority: form.hasConsentAuthority ?? false,
    mayBeContacted: form.mayBeContacted ?? true,
    isPrimaryContact,
  };
  return picked
    ? { guardianId: picked.id, ...flags }
    : { guardian: { fullName: form.fullName.trim(), phone: form.phone.trim() }, ...flags };
}

/**
 * "Thêm người giám hộ" (T197, FR-010 → FR-012): search people already visible to the caller (outside the scope only
 * "đã có trong tổ chức", FR-011), pick one or enter a new person with the create wizard's guardian fields, then link
 * them to the child with relation type, consent authority and contact flags. The new relationship is unverified and
 * grants nothing until verified.
 */
export function AddGuardian({
  studentId,
  onAdded,
}: {
  studentId: string;
  onAdded: (notice: string) => void;
}) {
  const data = useStudentData();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<GuardianLookupResult | null>(null);
  const [searching, setSearching] = useState(false);
  const [picked, setPicked] = useState<Found | null>(null);
  const [form, setForm] = useState<GuardianForm>(EMPTY);
  const [primary, setPrimary] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function start() {
    setQuery("");
    setResult(null);
    setPicked(null);
    setForm(EMPTY);
    setPrimary(false);
    setErrors({});
    setError(null);
    setOpen(true);
  }

  async function search() {
    const q = lookupQuery(query);
    setError(null);
    if (!q) return setError(t.searchShort);
    setSearching(true);
    try {
      const r = await data.lookupGuardians(q);
      setResult(r);
      // Nothing found: prefill the new-person form with what was typed.
      if (!r.inScope.length && !r.existsOutOfScope)
        setForm((f) => ({ ...f, ...(q.phone ? { phone: q.phone } : q.name ? { fullName: q.name } : {}) }));
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setSearching(false);
    }
  }

  async function save() {
    setError(null);
    if (!picked && !form.fullName.trim() && !form.phone.trim()) return setError(t.needPerson);
    // A picked guardian already has a name and phone: only the relation fields are checked.
    const e = validateGuardian(picked ? { ...form, fullName: picked.fullName, phone: "0900000000" } : form);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const rel = await data.addGuardian(studentId, addGuardianRequest(picked, form, primary));
      setOpen(false);
      onAdded(format(t.added, { name: rel.guardian.fullName }));
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="secondary" onClick={start}>
        <UserPlus className="size-4" aria-hidden />
        {t.add}
      </Button>
      {open ? (
        <ConfirmDialog
          open
          onOpenChange={(o) => (o ? undefined : setOpen(false))}
          title={t.addTitle}
          description={t.addBody}
          confirmLabel={t.save}
          busy={busy}
          error={error}
          onConfirm={() => void save()}
        >
          {picked ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line p-3">
              <span className="font-semibold">{format(t.picked, { name: picked.fullName })}</span>
              <Button variant="ghost" type="button" onClick={() => setPicked(null)}>
                {t.changePerson}
              </Button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-end gap-2">
                <TextField
                  className="min-w-48 flex-1"
                  label={t.searchLabel}
                  hint={t.searchHint}
                  value={query}
                  autoComplete="off"
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void search();
                    }
                  }}
                />
                <Button variant="secondary" type="button" onClick={() => void search()} disabled={searching}>
                  <Search className="size-4" aria-hidden />
                  {searching ? t.searching : t.search}
                </Button>
              </div>
              {result ? (
                result.inScope.length ? (
                  <div className="flex flex-col gap-2">
                    <span className="text-sm font-semibold">{t.results}</span>
                    <ul className="flex flex-col gap-2">
                      {result.inScope.map((g) => (
                        <li key={g.id}>
                          <Button
                            variant="ghost"
                            type="button"
                            className="w-full justify-start"
                            onClick={() => setPicked(g)}
                            aria-label={format(t.pickExisting, { name: g.fullName })}
                          >
                            {g.fullName} · {g.phone.replace(/^\+84/, "0")}
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : result.existsOutOfScope ? (
                  <Alert tone="info">{t.existsOutOfScope}</Alert>
                ) : (
                  <p className="text-sm text-ink-muted" role="status">
                    {t.noResult}
                  </p>
                )
              ) : null}
              <h3 className="text-sm font-semibold">{t.newPerson}</h3>
            </>
          )}
          <GuardianFields value={form} onChange={setForm} errors={errors} identity={!picked} />
          <CheckboxField
            label={t.primaryContact}
            checked={primary}
            onChange={(e) => setPrimary(e.target.checked)}
          />
          <Alert tone="info">{t.unverifiedNote}</Alert>
        </ConfirmDialog>
      ) : null}
    </>
  );
}
