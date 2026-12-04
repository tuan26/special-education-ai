"use client";

import { AlertCircle, CheckCircle2, Download, FileUp, TriangleAlert } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { SelectField } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { toApiError } from "@/lib/forms";
import type {
  ImportBatch,
  ImportField,
  ImportPreview,
  ImportRowPreview,
  MappingSuggestion,
} from "@/lib/students/types";
import { useStudentData } from "@/lib/students/use-student-data";
import { format, vi } from "@/messages/vi";
import { PrototypeNotice } from "../prototype-notice";

const t = vi.students.import;
const MAX_BYTES = 10 * 1024 * 1024;
const FIELDS = Object.keys(t.fields) as ImportField[];

/**
 * Excel import, first steps (T136 prototype, FR-056 → FR-063a): template → upload → column mapping → preview with
 * rejected rows/fields and plain reasons. FQ-3: a field rejected for lack of consent shows only row + column + reason,
 * never the value. Confirm/result/undo come with lane D.
 */
export function ImportFlow() {
  const data = useStudentData();
  const [step, setStep] = useState(0);
  const [templateUrl, setTemplateUrl] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [batch, setBatch] = useState<ImportBatch | null>(null);
  const [suggestion, setSuggestion] = useState<MappingSuggestion | null>(null);
  const [mapping, setMapping] = useState<Record<string, ImportField | null>>({});
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const fileId = useId();

  useEffect(() => {
    data.importTemplateUrl().then(setTemplateUrl, () => setTemplateUrl(null));
  }, [data]);
  useEffect(() => {
    if (step > 0) headingRef.current?.focus();
  }, [step]);

  async function upload(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!file) return setFileError(t.chooseFile);
    if (!/\.(xlsx|csv)$/i.test(file.name)) return setFileError(t.fileType);
    if (file.size > MAX_BYTES) return setFileError(t.fileTooBig);
    setFileError(undefined);
    setBusy(true);
    try {
      const b = await data.uploadImport(file);
      const s = await data.getMappingSuggestion(b.batchId);
      setBatch(b);
      setSuggestion(s);
      setMapping(Object.fromEntries(s.columns.map((c) => [c.column, c.suggested])));
      setStep(2);
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  const mappedFields = new Set(Object.values(mapping).filter(Boolean));
  const missingRequired = suggestion?.requiredFields.filter((f) => !mappedFields.has(f)) ?? [];

  async function check(event: FormEvent) {
    event.preventDefault();
    if (!batch) return;
    if (missingRequired.length) return setError(t.mappingMissing);
    setError(null);
    setBusy(true);
    try {
      setPreview(await data.confirmMapping(batch.batchId, mapping));
      setStep(3);
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold">{t.title}</h1>
        <p className="text-sm font-medium text-ink-muted">
          {format(t.stepOf, { step: step + 1, total: t.steps.length })}: {t.steps[step]}
        </p>
        <ol className="flex gap-1.5" aria-hidden>
          {t.steps.map((label, i) => (
            <li key={label} className={cn("h-1.5 flex-1 rounded-full", i <= step ? "bg-brand" : "bg-line")} />
          ))}
        </ol>
      </div>
      <PrototypeNotice />

      {step === 0 ? (
        <section className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4 shadow-card sm:p-6">
          <h2 className="text-lg font-semibold">{t.templateTitle}</h2>
          <p className="text-ink-muted">{t.templateBody}</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            {templateUrl ? (
              <Button asChild variant="secondary">
                <a href={templateUrl} download="mau-nhap-hoc-sinh.csv">
                  <Download className="size-5" aria-hidden />
                  {t.downloadTemplate}
                </a>
              </Button>
            ) : null}
            <Button onClick={() => setStep(1)}>{t.haveFile}</Button>
          </div>
        </section>
      ) : null}

      {step === 1 ? (
        <form
          noValidate
          onSubmit={upload}
          className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4 shadow-card sm:p-6"
        >
          <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold outline-none">
            {t.uploadTitle}
          </h2>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={fileId} className="text-sm font-semibold">
              {t.fileLabel}
            </label>
            <p id={`${fileId}-hint`} className="text-sm text-ink-muted">
              {t.uploadHint}
            </p>
            <input
              id={fileId}
              type="file"
              accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              aria-describedby={`${fileId}-hint${fileError ? ` ${fileId}-error` : ""}`}
              aria-invalid={fileError ? true : undefined}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="min-h-12 w-full rounded-control border border-dashed border-line-strong bg-canvas p-3 text-base file:mr-3 file:min-h-10 file:rounded-control file:border-0 file:bg-brand file:px-4 file:font-semibold file:text-on-brand"
            />
            {fileError ? (
              <p id={`${fileId}-error`} className="text-sm font-medium text-danger">
                {fileError}
              </p>
            ) : null}
          </div>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            <Button type="button" variant="ghost" onClick={() => setStep(0)}>
              {vi.common.back}
            </Button>
            <Button type="submit" loading={busy} loadingText={t.uploading}>
              <FileUp className="size-5" aria-hidden />
              {vi.common.continue}
            </Button>
          </div>
        </form>
      ) : null}

      {step === 2 && suggestion ? (
        <form
          noValidate
          onSubmit={check}
          className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4 shadow-card sm:p-6"
        >
          <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold outline-none">
            {t.mappingTitle}
          </h2>
          <p className="text-ink-muted">{t.mappingBody}</p>
          {batch ? <p className="text-sm font-medium break-all">{batch.fileName}</p> : null}
          <ul className="flex flex-col divide-y divide-line">
            {suggestion.columns.map((col) => {
              const value = mapping[col.column] ?? "";
              const required = value && suggestion.requiredFields.includes(value);
              return (
                <li key={col.column} className="grid gap-2 py-3 sm:grid-cols-2 sm:items-end">
                  <div className="flex min-w-0 flex-col">
                    <span className="font-semibold break-words">“{col.column}”</span>
                    <span className="text-sm text-ink-muted break-words">
                      {format(t.columnSample, { sample: col.sample })}
                    </span>
                  </div>
                  <SelectField
                    label={`${vi.students.import.steps[2]}: ${col.column}${required ? ` (${vi.common.required})` : ""}`}
                    className="[&>label]:sr-only"
                    value={value}
                    onChange={(e) =>
                      setMapping({ ...mapping, [col.column]: (e.target.value || null) as ImportField | null })
                    }
                    options={[
                      { value: "", label: t.skipColumn },
                      ...FIELDS.map((f) => ({
                        value: f,
                        label: `${t.fields[f]}${suggestion.requiredFields.includes(f) ? ` (${vi.common.required})` : ""}`,
                      })),
                    ]}
                  />
                </li>
              );
            })}
          </ul>
          {missingRequired.length ? <Alert tone="warning">{t.mappingMissing}</Alert> : null}
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            <Button type="button" variant="ghost" onClick={() => setStep(1)}>
              {vi.common.back}
            </Button>
            <Button type="submit" loading={busy} loadingText={t.checking}>
              {t.checkRows}
            </Button>
          </div>
        </form>
      ) : null}

      {step === 3 && preview ? (
        <PreviewStep preview={preview} headingRef={headingRef} onBack={() => setStep(2)} />
      ) : null}
    </div>
  );
}

function PreviewStep({
  preview,
  headingRef,
  onBack,
}: {
  preview: ImportPreview;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onBack: () => void;
}) {
  const { counts } = preview;
  return (
    <section className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4 shadow-card sm:p-6">
      <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold outline-none">
        {t.previewTitle}
      </h2>
      <div className="grid grid-cols-3 gap-2 text-center">
        <Count icon={CheckCircle2} tone="text-success" value={counts.ok} label={t.rowOk} />
        <Count icon={TriangleAlert} tone="text-warning" value={counts.warning} label={t.rowWarning} />
        <Count icon={AlertCircle} tone="text-danger" value={counts.error} label={t.rowError} />
      </div>
      <p>{format(t.previewSummary, counts)}</p>
      {counts.rejectedFields ? (
        <Alert tone="warning" title={format(t.rejectedSummary, { count: counts.rejectedFields })}>
          {t.rejectedHint}
        </Alert>
      ) : null}
      <p className="text-sm text-ink-muted">{t.showing}</p>
      <ul className="flex flex-col gap-2">
        {preview.rows.map((r) => (
          <PreviewRow key={r.rowNumber} row={r} />
        ))}
      </ul>
      <Alert tone="info">{t.nextStepNote}</Alert>
      <div>
        <Button type="button" variant="ghost" onClick={onBack}>
          {vi.common.back}
        </Button>
      </div>
    </section>
  );
}

function Count({
  icon: Icon,
  tone,
  value,
  label,
}: {
  icon: typeof CheckCircle2;
  tone: string;
  value: number;
  label: string;
}) {
  return (
    <div className="flex flex-col items-center gap-1 rounded-control border border-line p-2">
      <Icon className={cn("size-5", tone)} aria-hidden />
      <span className="text-xl font-bold">{value}</span>
      <span className="text-xs text-ink-muted">{label}</span>
    </div>
  );
}

function PreviewRow({ row }: { row: ImportRowPreview }) {
  const badge =
    row.status === "ok" ? (
      <Badge tone="success">{t.rowOk}</Badge>
    ) : row.status === "warning" ? (
      <Badge tone="warning">{t.rowWarning}</Badge>
    ) : (
      <Badge tone="danger">{t.rowError}</Badge>
    );
  return (
    <li
      className={cn(
        "flex flex-col gap-1.5 rounded-control border p-3",
        row.status === "error"
          ? "border-danger/40"
          : row.status === "warning"
            ? "border-warning/40"
            : "border-line",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium break-words">
          <span className="text-ink-muted">{format(t.row, { row: row.rowNumber })} · </span>
          {row.displayName}
        </span>
        {badge}
      </div>
      {row.errors.map((e) => (
        <p key={`${e.column}-${e.reason}`} className="text-sm">
          {format(t.columnError, { column: e.column, reason: t.reasons[e.reason] })}
        </p>
      ))}
      {row.rejectedFields.map((f) => (
        <p key={`${f.column}-${f.field}`} className="text-sm">
          <span className="font-semibold">{format(t.notImported, { column: f.column })}</span>:{" "}
          {t.reasons[f.reason]}
        </p>
      ))}
    </li>
  );
}
