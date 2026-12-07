"use client";

import type {
  CreateExternalAssessmentRequest,
  ExternalRecordType,
  ExternalSpecialty,
  FacilityType,
  ProvidedBy,
} from "@sea/contracts";
import { RefreshCw, Upload } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { CheckboxField, SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { toApiError } from "@/lib/forms";
import { vi } from "@/messages/vi";
import { type DocumentRow, recordsApi } from "./api";

const t = vi.students.records.external;
const c = t.create;
type RecordType = z.infer<typeof ExternalRecordType>;
type Specialty = z.infer<typeof ExternalSpecialty>;
type Facility = z.infer<typeof FacilityType>;
type Provider = z.infer<typeof ProvidedBy>;
type Request = z.input<typeof CreateExternalAssessmentRequest>;

const RECORD_TYPES: RecordType[] = ["diagnosis", "developmental_assessment", "specialty_assessment", "other"];
const SPECIALTIES = Object.keys(c.specialties) as Specialty[];
const FACILITIES = Object.keys(c.facilityTypes) as Facility[];
const PROVIDERS = Object.keys(c.providedByOptions) as Provider[];
const today = () => new Date().toISOString().slice(0, 10);

export interface ExternalForm {
  recordType: RecordType | "";
  specialty: Specialty | "";
  facilityName: string;
  facilityType: Facility | "";
  examinedOn: string;
  providedBy: Provider | "";
  verbatimResult: string;
  isPartialTranscription: boolean;
  recommendationsOriginal: string;
  documentIds: string[];
}

export const emptyExternalForm = (): ExternalForm => ({
  recordType: "",
  specialty: "",
  facilityName: "",
  facilityType: "",
  examinedOn: "",
  providedBy: "",
  verbatimResult: "",
  isPartialTranscription: false,
  recommendationsOriginal: "",
  documentIds: [],
});

/** Step 1 (record metadata) — mirrors the server rules (FR-031, checkTypeRules) so the person sees them early. */
export function validateExternalMeta(f: ExternalForm, now: Date): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.recordType) e.recordType = c.required;
  if (f.recordType === "specialty_assessment" && !f.specialty) e.specialty = c.specialtyRequired;
  if (!f.facilityName.trim()) e.facilityName = c.required;
  if (!f.facilityType) e.facilityType = c.required;
  if (!f.examinedOn) e.examinedOn = c.required;
  else if (f.examinedOn > now.toISOString().slice(0, 10)) e.examinedOn = c.futureDate;
  if (!f.providedBy) e.providedBy = c.required;
  else if (f.recordType === "diagnosis" && f.providedBy !== "guardian")
    e.providedBy = c.diagnosisFromGuardian;
  return e;
}

/** Step 2: the verbatim text is required; the system never writes or infers it (FR-032). */
export function validateExternalContent(f: ExternalForm): Record<string, string> {
  return f.verbatimResult.trim() ? {} : { verbatimResult: c.required };
}

/** Request body (only clean documents can be chosen; the server re-checks child, type and state). */
export function externalRequest(f: ExternalForm): Request {
  return {
    recordType: f.recordType as RecordType,
    ...(f.recordType === "specialty_assessment" && f.specialty ? { specialty: f.specialty } : {}),
    facilityName: f.facilityName.trim(),
    facilityType: f.facilityType as Facility,
    examinedOn: f.examinedOn,
    providedBy: f.providedBy as Provider,
    content: {
      verbatimResult: f.verbatimResult,
      isPartialTranscription: f.isPartialTranscription,
      ...(f.recommendationsOriginal.trim() ? { recommendationsOriginal: f.recommendationsOriginal } : {}),
    },
    documentIds: f.documentIds,
  };
}

/** Documents that may be attached: type "Hồ sơ khám", scanned clean (pending ones are listed, not selectable). */
export const attachable = (docs: DocumentRow[]) =>
  docs.filter((d) => d.docType === "external_assessment" && d.scanStatus !== "infected");

/**
 * "Thêm hồ sơ khám" (Lane H, T097, FR-031 → FR-033): two short screens (≤ 7 fields each). The record is created
 * "Chờ xác minh"; a second person verifies it (FR-033b). The server requires consent M2 and S3M access.
 */
export function ExternalCreateForm({
  studentId,
  onCancel,
  onCreated,
}: {
  studentId: string;
  onCancel: () => void;
  onCreated: () => void;
}) {
  const [step, setStep] = useState<1 | 2>(1);
  const [form, setForm] = useState<ExternalForm>(emptyExternalForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [docs, setDocs] = useState<DocumentRow[] | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof ExternalForm>(k: K, v: ExternalForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  const loadDocs = useCallback(async () => {
    try {
      setDocs(attachable(await recordsApi.listDocuments(studentId)));
    } catch (e) {
      setError(toApiError(e).message);
    }
  }, [studentId]);
  useEffect(() => {
    if (step === 2 && docs === null) void loadDocs();
  }, [step, docs, loadDocs]);

  async function upload() {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await recordsApi.uploadDocuments(studentId, "external_assessment", [file]);
      setFile(null);
      await loadDocs();
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (step === 1) {
      const e = validateExternalMeta(form, new Date());
      setErrors(e);
      if (!Object.keys(e).length) setStep(2);
      return;
    }
    const e = validateExternalContent(form);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await recordsApi.createExternal(studentId, externalRequest(form));
      onCreated();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      noValidate
      onSubmit={submit}
      aria-label={c.title}
      className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4 shadow-card"
    >
      <div className="flex flex-col gap-1">
        <h2 className="font-semibold">{c.title}</h2>
        <p className="text-sm text-ink-muted">
          {step === 1 ? c.step1 : c.step2} · {c.unverifiedNote}
        </p>
      </div>
      {step === 1 ? (
        <>
          <SelectField
            label={c.recordType}
            value={form.recordType}
            error={errors.recordType}
            onChange={(e) => set("recordType", e.target.value as RecordType | "")}
            options={[
              { value: "", label: c.choose },
              ...RECORD_TYPES.map((r) => ({ value: r, label: t.recordTypes[r] })),
            ]}
          />
          {form.recordType === "specialty_assessment" ? (
            <SelectField
              label={c.specialty}
              value={form.specialty}
              error={errors.specialty}
              onChange={(e) => set("specialty", e.target.value as Specialty | "")}
              options={[
                { value: "", label: c.choose },
                ...SPECIALTIES.map((s) => ({ value: s, label: c.specialties[s] })),
              ]}
            />
          ) : null}
          <TextField
            label={t.facility}
            value={form.facilityName}
            maxLength={200}
            error={errors.facilityName}
            onChange={(e) => set("facilityName", e.target.value)}
          />
          <SelectField
            label={c.facilityType}
            value={form.facilityType}
            error={errors.facilityType}
            onChange={(e) => set("facilityType", e.target.value as Facility | "")}
            options={[
              { value: "", label: c.choose },
              ...FACILITIES.map((f) => ({ value: f, label: c.facilityTypes[f] })),
            ]}
          />
          <TextField
            label={t.examinedOn}
            type="date"
            max={today()}
            value={form.examinedOn}
            error={errors.examinedOn}
            onChange={(e) => set("examinedOn", e.target.value)}
          />
          <SelectField
            label={c.providedBy}
            value={form.providedBy}
            error={errors.providedBy}
            onChange={(e) => set("providedBy", e.target.value as Provider | "")}
            options={[
              { value: "", label: c.choose },
              ...PROVIDERS.map((p) => ({ value: p, label: c.providedByOptions[p] })),
            ]}
          />
        </>
      ) : (
        <>
          <TextAreaField
            label={t.verbatim}
            hint={c.verbatimHint}
            value={form.verbatimResult}
            maxLength={20000}
            rows={6}
            error={errors.verbatimResult}
            onChange={(e) => set("verbatimResult", e.target.value)}
          />
          <CheckboxField
            label={c.partial}
            checked={form.isPartialTranscription}
            onChange={(e) => set("isPartialTranscription", e.target.checked)}
          />
          <TextAreaField
            label={`${t.recommendations} (${vi.common.optional})`}
            hint={c.recommendationsHint}
            value={form.recommendationsOriginal}
            maxLength={8000}
            rows={3}
            onChange={(e) => set("recommendationsOriginal", e.target.value)}
          />
          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-semibold">{c.documents}</legend>
            <p className="text-sm text-ink-muted">{c.documentsHint}</p>
            {docs === null ? null : docs.length === 0 ? (
              <p className="text-sm text-ink-muted">{c.noDocuments}</p>
            ) : (
              docs.map((d) =>
                d.scanStatus === "clean" ? (
                  <CheckboxField
                    key={d.id}
                    label={d.displayName}
                    checked={form.documentIds.includes(d.id)}
                    onChange={(e) =>
                      set(
                        "documentIds",
                        e.target.checked
                          ? [...form.documentIds, d.id]
                          : form.documentIds.filter((x) => x !== d.id),
                      )
                    }
                  />
                ) : (
                  <p key={d.id} className="text-sm text-ink-muted">
                    {d.displayName} — {vi.students.records.documents.scan[d.scanStatus]}
                  </p>
                ),
              )
            )}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <label className="flex flex-1 flex-col gap-1.5 text-sm font-semibold">
                {vi.students.records.documents.file}
                <input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/heic"
                  className="min-h-12 text-base font-normal"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </label>
              <Button
                type="button"
                variant="secondary"
                onClick={() => void upload()}
                disabled={!file || busy}
              >
                <Upload aria-hidden className="size-4" /> {vi.students.records.documents.upload}
              </Button>
              <Button type="button" variant="ghost" onClick={() => void loadDocs()} disabled={busy}>
                <RefreshCw aria-hidden className="size-4" /> {c.refresh}
              </Button>
            </div>
          </fieldset>
        </>
      )}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="ghost"
          onClick={step === 1 ? onCancel : () => setStep(1)}
          disabled={busy}
        >
          {step === 1 ? vi.common.cancel : vi.common.back}
        </Button>
        <Button type="submit" loading={busy && step === 2}>
          {step === 1 ? vi.common.continue : c.submit}
        </Button>
      </div>
    </form>
  );
}
