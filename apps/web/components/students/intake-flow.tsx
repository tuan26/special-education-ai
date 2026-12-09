"use client";

import { useState } from "react";
import {
  DecisionRows,
  FormVersionPicker,
  purposesOf,
  useFormVersions,
  type Purpose,
} from "@/components/students/consent/consent-section";
import { consentApi } from "@/components/students/consent/api";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Alert } from "@/components/ui/feedback";
import { CheckboxField, SelectField, TextField } from "@/components/ui/field";
import { toApiError } from "@/lib/forms";
import type { GuardianRelationship } from "@/lib/students/types";
import { viConsent as c } from "@/messages/vi-consent";

const EVIDENCE = ["birth_certificate", "guardianship_decision", "guardian_id_document", "other"] as const;
export type Evidence = (typeof EVIDENCE)[number];
type Method = keyof typeof c.method;
const today = () => new Date().toISOString().slice(0, 10);

/**
 * Intake flow (T082, FR-016a, FR-027): step 1 verifies the relationship in person (V1 — V2 shown but locked
 * "Chưa được phê duyệt" until the platform enables it), step 2 records the per-purpose consent. Both are sent in ONE
 * request and saved in one transaction: if any part fails nothing is saved. Only evidence TYPES are collected —
 * never document numbers or copies.
 */
export function IntakeFlow({
  studentId,
  relationship,
  onClose,
  onDone,
}: {
  studentId: string;
  relationship: GuardianRelationship;
  onClose: () => void;
  onDone: () => void;
}) {
  const forms = useFormVersions();
  const [step, setStep] = useState<1 | 2>(1);
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [verifyNote, setVerifyNote] = useState("");
  const [formId, setFormId] = useState("");
  const [method, setMethod] = useState<Method>("paper_signed");
  const [signedOn, setSignedOn] = useState(today());
  const [items, setItems] = useState<Partial<Record<Purpose, "granted" | "refused">>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const list = forms.state.status === "ready" ? forms.state.data : [];
  const current = list.find((f) => f.id === formId) ?? list.find((f) => !f.supersededAt) ?? list[0];

  async function confirm() {
    setError(null);
    if (step === 1) {
      if (!evidence.length) return setError(c.intake.evidenceRequired);
      return setStep(2);
    }
    const entries = Object.entries(items) as [Purpose, "granted" | "refused"][];
    if (!current) return setError(c.form.noForm);
    if (!entries.length) return setError(c.form.atLeastOne);
    setBusy(true);
    try {
      await consentApi.verifyAndConsent(studentId, {
        relationshipId: relationship.id,
        verification: {
          method: "V1_IN_PERSON_ORIGINALS",
          evidenceTypes: evidence,
          ...(verifyNote.trim() ? { note: verifyNote.trim() } : {}),
        },
        consent: {
          formVersionId: current.id,
          method,
          signedOn,
          items: entries.map(([purpose, decision]) => ({ purpose, decision })),
        },
      });
      onDone();
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => (!o ? onClose() : undefined)}
      title={c.intake.title}
      description={`${relationship.guardian.fullName} · ${step === 1 ? c.intake.stepVerify : c.intake.stepConsent}`}
      confirmLabel={step === 1 ? c.intake.next : c.intake.submit}
      busy={busy}
      error={error}
      onConfirm={() => void confirm()}
    >
      <ol className="flex gap-2" aria-label={c.intake.title}>
        {[c.intake.stepVerify, c.intake.stepConsent].map((label, i) => (
          <li
            key={label}
            aria-current={step === i + 1 ? "step" : undefined}
            className={`h-1.5 flex-1 rounded-full ${step >= i + 1 ? "bg-brand" : "bg-line"}`}
          >
            <span className="sr-only">{label}</span>
          </li>
        ))}
      </ol>

      {step === 1 ? (
        <VerifyFields evidence={evidence} onEvidence={setEvidence} note={verifyNote} onNote={setVerifyNote} />
      ) : (
        <>
          <Alert tone="info">{c.intake.oneTransaction}</Alert>
          <FormVersionPicker forms={forms.state} current={current} onChange={setFormId} />
          <SelectField
            label={c.form.method}
            value={method}
            onChange={(e) => setMethod(e.target.value as Method)}
            options={(Object.keys(c.method) as Method[]).map((m) => ({ value: m, label: c.method[m] }))}
          />
          <TextField
            label={c.form.signedOn}
            type="date"
            max={today()}
            value={signedOn}
            onChange={(e) => setSignedOn(e.target.value)}
          />
          <DecisionRows value={items} onChange={setItems} purposes={purposesOf(current)} />
          <Button variant="secondary" type="button" onClick={() => setStep(1)} disabled={busy}>
            {c.intake.back}
          </Button>
        </>
      )}
    </ConfirmDialog>
  );
}

/**
 * Step 1 of the intake flow — verify the relationship in person (V1; V2 shown locked). Shared with "Xác minh quan hệ"
 * of the Guardians tab (T197) so verification is asked in one way only. Evidence TYPES only (FR-027).
 */
export function VerifyFields({
  evidence,
  onEvidence,
  note,
  onNote,
}: {
  evidence: Evidence[];
  onEvidence: (update: (cur: Evidence[]) => Evidence[]) => void;
  note: string;
  onNote: (note: string) => void;
}) {
  return (
    <>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-semibold">{c.intake.method}</legend>
        <label className="flex min-h-12 items-center gap-3 rounded-control border border-line p-3">
          <input type="radio" name="verify-method" checked readOnly className="size-5" />
          <span>{c.intake.v1}</span>
        </label>
        <label
          className="flex min-h-12 items-center gap-3 rounded-control border border-line p-3 text-ink-muted"
          aria-disabled="true"
        >
          <input type="radio" name="verify-method" disabled className="size-5" />
          <span>
            {c.intake.v2} — <strong>{c.intake.v2Locked}</strong>
          </span>
        </label>
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-semibold">{c.intake.evidence}</legend>
        <p className="text-sm text-ink-muted">{c.intake.evidenceHint}</p>
        {EVIDENCE.map((e) => (
          <CheckboxField
            key={e}
            label={c.intake.evidenceType[e]}
            checked={evidence.includes(e)}
            onChange={(ev) =>
              onEvidence((cur) => (ev.target.checked ? [...cur, e] : cur.filter((x) => x !== e)))
            }
          />
        ))}
      </fieldset>
      <TextField
        label={c.intake.verifyNote}
        maxLength={300}
        value={note}
        onChange={(e) => onNote(e.target.value)}
      />
    </>
  );
}
